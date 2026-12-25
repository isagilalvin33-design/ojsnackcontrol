-- Goods Received Notes replace item-by-item stock receiving.

ALTER TABLE public.stock_movements
  ADD COLUMN IF NOT EXISTS grn_id UUID,
  ADD COLUMN IF NOT EXISTS grn_item_id UUID,
  ADD COLUMN IF NOT EXISTS effective_date DATE;

CREATE TABLE IF NOT EXISTS public.goods_received_notes (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  grn_number TEXT UNIQUE NOT NULL,
  branch_id UUID NOT NULL REFERENCES public.branches(id),
  supplier_name TEXT NOT NULL,
  supplier_contact TEXT,
  supplier_invoice_number TEXT,
  delivery_reference TEXT,
  effective_date DATE NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  recorded_by UUID NOT NULL REFERENCES public.profiles(id),
  authorized_by UUID REFERENCES public.profiles(id),
  payment_status TEXT NOT NULL CHECK (payment_status IN ('paid','partially_paid','unpaid')),
  payment_method TEXT NOT NULL CHECK (payment_method IN ('cash','mtn_momo','airtel_money','bank_transfer','card','credit')),
  total_purchase_value NUMERIC(14,2) NOT NULL DEFAULT 0 CHECK (total_purchase_value >= 0),
  amount_paid NUMERIC(14,2) NOT NULL DEFAULT 0 CHECK (amount_paid >= 0),
  outstanding_balance NUMERIC(14,2) NOT NULL DEFAULT 0 CHECK (outstanding_balance >= 0),
  total_quantity_ordered INT NOT NULL DEFAULT 0,
  total_quantity_received INT NOT NULL DEFAULT 0,
  notes TEXT,
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','posted','cancelled')),
  posted_at TIMESTAMPTZ,
  cancelled_at TIMESTAMPTZ,
  cancellation_reason TEXT,
  idempotency_key TEXT UNIQUE
);

CREATE TABLE IF NOT EXISTS public.goods_received_note_items (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  grn_id UUID NOT NULL REFERENCES public.goods_received_notes(id) ON DELETE CASCADE,
  product_id UUID NOT NULL REFERENCES public.products(id),
  quantity_ordered INT,
  quantity_received INT NOT NULL CHECK (quantity_received > 0),
  unit_purchase_cost NUMERIC(14,2) NOT NULL CHECK (unit_purchase_cost >= 0),
  total_purchase_cost NUMERIC(14,2) NOT NULL CHECK (total_purchase_cost >= 0),
  unit TEXT NOT NULL,
  remarks TEXT,
  UNIQUE(grn_id, product_id)
);

ALTER TABLE public.stock_movements
  DROP CONSTRAINT IF EXISTS fk_stock_movements_grn,
  DROP CONSTRAINT IF EXISTS fk_stock_movements_grn_item;
ALTER TABLE public.stock_movements
  ADD CONSTRAINT fk_stock_movements_grn FOREIGN KEY (grn_id) REFERENCES public.goods_received_notes(id),
  ADD CONSTRAINT fk_stock_movements_grn_item FOREIGN KEY (grn_item_id) REFERENCES public.goods_received_note_items(id);

CREATE TABLE IF NOT EXISTS public.grn_sequences (
  year INTEGER PRIMARY KEY,
  last_number INTEGER NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS idx_grn_effective_date ON public.goods_received_notes(effective_date);
CREATE INDEX IF NOT EXISTS idx_grn_branch_status ON public.goods_received_notes(branch_id,status);
CREATE INDEX IF NOT EXISTS idx_grn_supplier ON public.goods_received_notes(supplier_name);
CREATE INDEX IF NOT EXISTS idx_grn_items_product ON public.goods_received_note_items(product_id);

CREATE OR REPLACE FUNCTION public.generate_grn_number()
RETURNS TEXT LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE v_year INTEGER:=EXTRACT(YEAR FROM CURRENT_DATE)::INTEGER; v_number INTEGER;
BEGIN
  INSERT INTO public.grn_sequences(year,last_number) VALUES(v_year,1)
  ON CONFLICT(year) DO UPDATE SET last_number=public.grn_sequences.last_number+1
  RETURNING last_number INTO v_number;
  RETURN 'GRN-'||v_year||'-'||lpad(v_number::TEXT,6,'0');
END $$;

CREATE OR REPLACE FUNCTION public.save_goods_received_note(
  p_header JSONB,
  p_items JSONB,
  p_grn_id UUID DEFAULT NULL,
  p_idempotency_key TEXT DEFAULT NULL
) RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
  v_role TEXT:=public.current_profile_role();
  v_user UUID:=auth.uid();
  v_grn UUID:=p_grn_id;
  v_number TEXT;
  v_branch UUID:=(p_header->>'branch_id')::UUID;
  v_effective DATE:=(p_header->>'effective_date')::DATE;
  v_status TEXT:='draft';
  v_item JSONB;
  v_product UUID;
  v_quantity_ordered INTEGER;
  v_quantity_received INTEGER;
  v_unit_cost NUMERIC;
  v_total NUMERIC:=0;
  v_quantity_total INTEGER:=0;
  v_quantity_ordered_total INTEGER:=0;
  v_amount_paid NUMERIC:=COALESCE((p_header->>'amount_paid')::NUMERIC,0);
  v_purchase_value NUMERIC;
  v_payment_status TEXT:=COALESCE(p_header->>'payment_status','unpaid');
BEGIN
  IF v_role NOT IN ('owner','admin') OR v_user IS NULL THEN
    RAISE EXCEPTION 'Only Owner or Admin users may create Goods Received Notes';
  END IF;
  IF NOT public.can_access_branch(v_branch) THEN RAISE EXCEPTION 'Unauthorized branch'; END IF;
  IF v_effective IS NULL OR v_effective>CURRENT_DATE THEN RAISE EXCEPTION 'Future receipt dates are not allowed'; END IF;
  IF nullif(trim(p_header->>'supplier_name'),'') IS NULL THEN RAISE EXCEPTION 'Supplier name is required'; END IF;
  IF jsonb_typeof(p_items)<> 'array' OR jsonb_array_length(p_items)=0 THEN RAISE EXCEPTION 'Add at least one product'; END IF;

  IF v_grn IS NOT NULL THEN
    SELECT status,grn_number INTO v_status,v_number FROM public.goods_received_notes WHERE id=v_grn FOR UPDATE;
    IF v_status IS DISTINCT FROM 'draft' THEN RAISE EXCEPTION 'Only draft GRNs can be edited'; END IF;
  ELSE
    IF p_idempotency_key IS NOT NULL THEN
      SELECT id,grn_number INTO v_grn,v_number FROM public.goods_received_notes WHERE idempotency_key=p_idempotency_key;
      IF FOUND THEN RETURN jsonb_build_object('success',true,'grn_id',v_grn,'grn_number',v_number,'duplicate',true); END IF;
    END IF;
    v_number:=public.generate_grn_number();
  END IF;

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items) LOOP
    v_product:=(v_item->>'product_id')::UUID;
    v_quantity_received:=COALESCE((v_item->>'quantity_received')::INTEGER,0);
    v_quantity_ordered:=NULLIF(v_item->>'quantity_ordered','')::INTEGER;
    v_unit_cost:=COALESCE((v_item->>'unit_purchase_cost')::NUMERIC,0);
    IF v_product IS NULL OR v_quantity_received<=0 OR v_unit_cost<0 THEN RAISE EXCEPTION 'Invalid GRN product line'; END IF;
    IF NOT EXISTS (SELECT 1 FROM public.products WHERE id=v_product AND is_active) THEN RAISE EXCEPTION 'Product is inactive or missing'; END IF;
    v_total:=v_total+(v_quantity_received*v_unit_cost);
    v_quantity_total:=v_quantity_total+v_quantity_received;
    v_quantity_ordered_total:=v_quantity_ordered_total+COALESCE(v_quantity_ordered,0);
  END LOOP;

  v_purchase_value:=v_total;
  IF v_payment_status='paid' THEN v_amount_paid:=v_purchase_value; END IF;
  IF v_payment_status='unpaid' THEN v_amount_paid:=0; END IF;

  IF v_grn IS NULL THEN
    INSERT INTO public.goods_received_notes(
      grn_number,branch_id,supplier_name,supplier_contact,supplier_invoice_number,delivery_reference,
      effective_date,recorded_by,payment_status,payment_method,total_purchase_value,amount_paid,outstanding_balance,
      total_quantity_ordered,total_quantity_received,notes,status,idempotency_key
    ) VALUES(
      v_number,v_branch,nullif(trim(p_header->>'supplier_name'),''),nullif(trim(p_header->>'supplier_contact'),''),
      nullif(trim(p_header->>'supplier_invoice_number'),''),nullif(trim(p_header->>'delivery_reference'),''),
      v_effective,v_user,v_payment_status,p_header->>'payment_method',v_purchase_value,v_amount_paid,
      GREATEST(v_purchase_value-v_amount_paid,0),v_quantity_ordered_total,v_quantity_total,nullif(trim(p_header->>'notes'),''),
      'draft',p_idempotency_key
    ) RETURNING id INTO v_grn;
  ELSE
    UPDATE public.goods_received_notes SET
      branch_id=v_branch,supplier_name=nullif(trim(p_header->>'supplier_name'),''),
      supplier_contact=nullif(trim(p_header->>'supplier_contact'),''),supplier_invoice_number=nullif(trim(p_header->>'supplier_invoice_number'),''),
      delivery_reference=nullif(trim(p_header->>'delivery_reference'),''),effective_date=v_effective,
      payment_status=v_payment_status,payment_method=p_header->>'payment_method',
      total_purchase_value=v_purchase_value,amount_paid=v_amount_paid,
      outstanding_balance=GREATEST(v_purchase_value-v_amount_paid,0),
      total_quantity_ordered=v_quantity_ordered_total,total_quantity_received=v_quantity_total,
      notes=nullif(trim(p_header->>'notes'),''),updated_at=now()
    WHERE id=v_grn;
  END IF;

  DELETE FROM public.goods_received_note_items WHERE grn_id=v_grn;
  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items) LOOP
    v_product:=(v_item->>'product_id')::UUID;
    v_quantity_received:=COALESCE((v_item->>'quantity_received')::INTEGER,0);
    v_quantity_ordered:=NULLIF(v_item->>'quantity_ordered','')::INTEGER;
    v_unit_cost:=COALESCE((v_item->>'unit_purchase_cost')::NUMERIC,0);
    INSERT INTO public.goods_received_note_items(
      grn_id,product_id,quantity_ordered,quantity_received,unit_purchase_cost,total_purchase_cost,unit,remarks
    ) SELECT v_grn,v_product,v_quantity_ordered,v_quantity_received,v_unit_cost,v_quantity_received*v_unit_cost,
      p.unit,nullif(trim(v_item->>'remarks'),'')
    FROM public.products p WHERE p.id=v_product
    ON CONFLICT(grn_id,product_id) DO UPDATE SET
      quantity_ordered=COALESCE(goods_received_note_items.quantity_ordered,0)+COALESCE(EXCLUDED.quantity_ordered,0),
      quantity_received=goods_received_note_items.quantity_received+EXCLUDED.quantity_received,
      unit_purchase_cost=EXCLUDED.unit_purchase_cost,
      total_purchase_cost=(goods_received_note_items.quantity_received+EXCLUDED.quantity_received)*EXCLUDED.unit_purchase_cost,
      remarks=CASE WHEN goods_received_note_items.remarks IS NULL THEN EXCLUDED.remarks
                   WHEN EXCLUDED.remarks IS NULL THEN goods_received_note_items.remarks
                   ELSE goods_received_note_items.remarks||'; '||EXCLUDED.remarks END;
  END LOOP;

  INSERT INTO public.audit_logs(action,category,details,performed_by,branch_id,branch_name)
  SELECT CASE WHEN p_grn_id IS NULL THEN 'GRN_DRAFT_CREATED' ELSE 'GRN_DRAFT_UPDATED' END,
         'inventory','Goods Received Note '||v_number||' saved as draft',v_user,v_branch,b.name
  FROM public.branches b WHERE b.id=v_branch;

  RETURN jsonb_build_object('success',true,'grn_id',v_grn,'grn_number',v_number,'status','draft');
END $$;

CREATE OR REPLACE FUNCTION public.post_goods_received_note(p_grn_id UUID,p_idempotency_key TEXT DEFAULT NULL)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
  v_role TEXT:=public.current_profile_role();
  v_user UUID:=auth.uid();
  v_grn RECORD;
  v_item RECORD;
  v_previous INT;
  v_new INT;
  v_movement UUID;
  v_entry UUID;
  v_journal_number TEXT;
  v_credit_code TEXT;
BEGIN
  IF v_role NOT IN ('owner','admin') OR v_user IS NULL THEN RAISE EXCEPTION 'Only Owner or Admin users may post GRNs'; END IF;
  SELECT * INTO v_grn FROM public.goods_received_notes WHERE id=p_grn_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'GRN not found'; END IF;
  IF NOT public.can_access_branch(v_grn.branch_id) THEN RAISE EXCEPTION 'Unauthorized branch'; END IF;
  IF v_grn.status='posted' THEN
    RETURN jsonb_build_object('success',true,'grn_id',v_grn.id,'grn_number',v_grn.grn_number,'duplicate',true);
  END IF;
  IF v_grn.status<> 'draft' THEN RAISE EXCEPTION 'Only draft GRNs can be posted'; END IF;
  IF v_grn.effective_date>CURRENT_DATE THEN RAISE EXCEPTION 'Future receipt dates are not allowed'; END IF;

  IF EXISTS (
    SELECT 1 FROM public.accounting_periods
    WHERE status='closed' AND v_grn.effective_date BETWEEN period_start AND period_end
  ) THEN RAISE EXCEPTION 'The GRN effective date falls in a closed accounting period'; END IF;

  UPDATE public.goods_received_notes
  SET status='posted',posted_at=now(),authorized_by=v_user,updated_at=now()
  WHERE id=v_grn.id;

  FOR v_item IN
    SELECT i.*,p.buying_price FROM public.goods_received_note_items i
    JOIN public.products p ON p.id=i.product_id
    WHERE i.grn_id=v_grn.id
  LOOP
    INSERT INTO public.branch_inventory(branch_id,product_id,current_stock)
    VALUES(v_grn.branch_id,v_item.product_id,0)
    ON CONFLICT(branch_id,product_id) DO NOTHING;

    SELECT current_stock INTO v_previous FROM public.branch_inventory
    WHERE branch_id=v_grn.branch_id AND product_id=v_item.product_id FOR UPDATE;
    v_new:=v_previous+v_item.quantity_received;
    UPDATE public.branch_inventory SET current_stock=v_new,updated_at=now()
    WHERE branch_id=v_grn.branch_id AND product_id=v_item.product_id;

    INSERT INTO public.stock_movements(
      branch_id,product_id,movement_type,quantity_change,previous_stock,new_stock,recorded_by,
      notes,supplier,effective_date,grn_id,grn_item_id,unit_purchase_cost,total_purchase_cost,
      supplier_invoice_number,payment_method,payment_status,outstanding_amount
    ) VALUES(
      v_grn.branch_id,v_item.product_id,'restock',v_item.quantity_received,v_previous,v_new,v_user,
      'Posted Goods Received Note '||v_grn.grn_number,v_grn.supplier_name,v_grn.effective_date,
      v_grn.id,v_item.id,v_item.unit_purchase_cost,v_item.total_purchase_cost,
      v_grn.supplier_invoice_number,v_grn.payment_method,v_grn.payment_status,v_grn.outstanding_balance
    ) RETURNING id INTO v_movement;

    UPDATE public.goods_received_note_items SET remarks=COALESCE(remarks,'')
    WHERE id=v_item.id;
    UPDATE public.products SET buying_price=v_item.unit_purchase_cost WHERE id=v_item.product_id;
  END LOOP;

  v_journal_number:='JRN-'||replace(v_grn.grn_number,'-','');
  IF NOT EXISTS (SELECT 1 FROM public.journal_entries WHERE source_type='grn' AND source_id=v_grn.id) THEN
    INSERT INTO public.journal_entries(
      journal_number,transaction_reference,effective_date,source_type,source_id,branch_id,
      description,recorded_by,status
    ) VALUES(
      v_journal_number,v_grn.grn_number,v_grn.effective_date,'grn',v_grn.id,v_grn.branch_id,
      'Goods received under '||v_grn.grn_number,v_user,'posted'
    ) RETURNING id INTO v_entry;

    PERFORM public.add_journal_line(v_entry,'1200',v_grn.total_purchase_value,v_grn.branch_id,'Inventory received');
    IF v_grn.payment_status='unpaid' THEN
      PERFORM public.add_journal_line_side(v_entry,'2010',v_grn.total_purchase_value,v_grn.branch_id,'Supplier payable','credit');
    ELSE
      v_credit_code:=CASE v_grn.payment_method
        WHEN 'mtn_momo' THEN '1010'
        WHEN 'airtel_money' THEN '1020'
        WHEN 'bank_transfer' THEN '1030'
        WHEN 'card' THEN '1030'
        ELSE '1000' END;
      PERFORM public.add_journal_line_side(v_entry,v_credit_code,GREATEST(v_grn.amount_paid,0),v_grn.branch_id,'Purchase payment','credit');
      IF v_grn.outstanding_balance>0 THEN
        PERFORM public.add_journal_line_side(v_entry,'2010',v_grn.outstanding_balance,v_grn.branch_id,'Outstanding supplier payable','credit');
      END IF;
    END IF;
  END IF;

  INSERT INTO public.audit_logs(action,category,details,performed_by,branch_id,branch_name)
  SELECT 'GRN_POSTED','inventory','Posted '||v_grn.grn_number||' with '||v_grn.total_quantity_received||' units',v_user,v_grn.branch_id,b.name
  FROM public.branches b WHERE b.id=v_grn.branch_id;

  RETURN jsonb_build_object('success',true,'grn_id',v_grn.id,'grn_number',v_grn.grn_number,'status','posted');
END $$;

CREATE OR REPLACE FUNCTION public.cancel_goods_received_note(p_grn_id UUID,p_reason TEXT)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE v_role TEXT:=public.current_profile_role(); v_user UUID:=auth.uid(); v_grn RECORD;
  v_movement RECORD; v_entry UUID;
BEGIN
  IF v_role<>'owner' OR v_user IS NULL THEN RAISE EXCEPTION 'Only the Owner may cancel a posted GRN'; END IF;
  IF p_reason IS NULL OR length(trim(p_reason))=0 THEN RAISE EXCEPTION 'A cancellation reason is required'; END IF;
  SELECT * INTO v_grn FROM public.goods_received_notes WHERE id=p_grn_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'GRN not found'; END IF;
  IF v_grn.status='cancelled' THEN RETURN jsonb_build_object('success',true,'duplicate',true); END IF;
  IF v_grn.status<> 'posted' THEN RAISE EXCEPTION 'Only posted GRNs can be cancelled'; END IF;

  FOR v_movement IN
    SELECT sm.* FROM public.stock_movements sm
    WHERE sm.grn_id=v_grn.id
  LOOP
    IF (SELECT current_stock FROM public.branch_inventory
        WHERE branch_id=v_grn.branch_id AND product_id=v_movement.product_id) < v_movement.quantity_change THEN
      RAISE EXCEPTION 'Cannot reverse GRN: stock for a received product is no longer sufficient';
    END IF;
  END LOOP;

  FOR v_movement IN SELECT * FROM public.stock_movements WHERE grn_id=v_grn.id LOOP
    UPDATE public.branch_inventory SET current_stock=current_stock-v_movement.quantity_change,updated_at=now()
    WHERE branch_id=v_movement.branch_id AND product_id=v_movement.product_id;
    INSERT INTO public.stock_movements(
      branch_id,product_id,movement_type,quantity_change,previous_stock,new_stock,recorded_by,
      notes,supplier,effective_date,grn_id
    ) VALUES(
      v_movement.branch_id,v_movement.product_id,'adjustment',-v_movement.quantity_change,
      v_movement.new_stock,(SELECT current_stock FROM public.branch_inventory WHERE branch_id=v_movement.branch_id AND product_id=v_movement.product_id),
      v_user,'GRN cancellation reversal: '||trim(p_reason),v_grn.supplier_name,CURRENT_DATE,v_grn.id
    );
  END LOOP;

  UPDATE public.goods_received_notes
  SET status='cancelled',cancelled_at=now(),cancellation_reason=trim(p_reason),updated_at=now()
  WHERE id=v_grn.id;

  UPDATE public.journal_entries SET status='reversed'
  WHERE source_type='grn' AND source_id=v_grn.id;

  INSERT INTO public.journal_entries(
    journal_number,transaction_reference,effective_date,source_type,source_id,branch_id,
    description,recorded_by,status
  ) VALUES(
    'JRN-'||replace(v_grn.grn_number,'-','')||'-REV',v_grn.grn_number,CURRENT_DATE,'grn_cancellation',
    v_grn.id,v_grn.branch_id,'Cancellation reversal for '||v_grn.grn_number,v_user,'posted'
  ) RETURNING id INTO v_entry;
  PERFORM public.add_journal_line_side(v_entry,'1200',v_grn.total_purchase_value,v_grn.branch_id,'Reverse inventory receipt','credit');
  IF v_grn.payment_status='unpaid' THEN
    PERFORM public.add_journal_line_side(v_entry,'2010',v_grn.total_purchase_value,v_grn.branch_id,'Reverse supplier payable','debit');
  ELSE
    IF v_grn.amount_paid>0 THEN
      PERFORM public.add_journal_line(v_entry,CASE v_grn.payment_method WHEN 'mtn_momo' THEN '1010' WHEN 'airtel_money' THEN '1020' WHEN 'bank_transfer' THEN '1030' WHEN 'card' THEN '1030' ELSE '1000' END,v_grn.amount_paid,v_grn.branch_id,'Reverse purchase payment');
    END IF;
    IF v_grn.outstanding_balance>0 THEN
      PERFORM public.add_journal_line_side(v_entry,'2010',v_grn.outstanding_balance,v_grn.branch_id,'Reverse outstanding payable','debit');
    END IF;
  END IF;

  INSERT INTO public.audit_logs(action,category,details,performed_by,branch_id,branch_name)
  SELECT 'GRN_CANCELLED','inventory','Cancelled '||v_grn.grn_number||'. Reason: '||trim(p_reason),v_user,v_grn.branch_id,b.name
  FROM public.branches b WHERE b.id=v_grn.branch_id;

  RETURN jsonb_build_object('success',true,'grn_id',v_grn.id,'status','cancelled');
END $$;

CREATE OR REPLACE FUNCTION public.delete_draft_goods_received_note(p_grn_id UUID)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE v_role TEXT:=public.current_profile_role(); v_status TEXT;
BEGIN
  IF v_role NOT IN ('owner','admin') THEN RAISE EXCEPTION 'Only Owner or Admin users may delete draft GRNs'; END IF;
  SELECT status INTO v_status FROM public.goods_received_notes WHERE id=p_grn_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'GRN not found'; END IF;
  IF v_status<> 'draft' THEN RAISE EXCEPTION 'Only draft GRNs can be deleted'; END IF;
  DELETE FROM public.goods_received_notes WHERE id=p_grn_id;
  RETURN jsonb_build_object('success',true,'deleted',true);
END $$;

ALTER TABLE public.goods_received_notes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.goods_received_note_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.grn_sequences ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS grn_owner_admin ON public.goods_received_notes;
CREATE POLICY grn_owner_admin ON public.goods_received_notes FOR ALL TO authenticated USING (
  public.current_profile_role()='owner' OR (public.current_profile_role()='admin' AND public.can_access_branch(branch_id))
) WITH CHECK (
  public.current_profile_role()='owner' OR (public.current_profile_role()='admin' AND public.can_access_branch(branch_id))
);

DROP POLICY IF EXISTS grn_items_owner_admin ON public.goods_received_note_items;
CREATE POLICY grn_items_owner_admin ON public.goods_received_note_items FOR ALL TO authenticated USING (
  EXISTS (SELECT 1 FROM public.goods_received_notes g WHERE g.id=grn_id AND
    (public.current_profile_role()='owner' OR (public.current_profile_role()='admin' AND public.can_access_branch(g.branch_id))))
) WITH CHECK (
  EXISTS (SELECT 1 FROM public.goods_received_notes g WHERE g.id=grn_id AND
    (public.current_profile_role()='owner' OR (public.current_profile_role()='admin' AND public.can_access_branch(g.branch_id))))
);

REVOKE ALL ON FUNCTION public.save_goods_received_note(JSONB,JSONB,UUID,TEXT) FROM PUBLIC,anon;
REVOKE ALL ON FUNCTION public.post_goods_received_note(UUID,TEXT) FROM PUBLIC,anon;
REVOKE ALL ON FUNCTION public.cancel_goods_received_note(UUID,TEXT) FROM PUBLIC,anon;
REVOKE ALL ON FUNCTION public.delete_draft_goods_received_note(UUID) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.save_goods_received_note(JSONB,JSONB,UUID,TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.post_goods_received_note(UUID,TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.cancel_goods_received_note(UUID,TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.delete_draft_goods_received_note(UUID) TO authenticated;

-- Direct item-level stock receiving endpoints are disabled; use GRN RPCs.
CREATE OR REPLACE FUNCTION public.receive_stock(
  p_branch_id UUID,p_product_id UUID,p_quantity INT,p_recorded_by UUID,p_notes TEXT,p_supplier TEXT
) RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
  RAISE EXCEPTION 'Item-level stock receiving is disabled. Create and post a Goods Received Note.';
END $$;

CREATE OR REPLACE FUNCTION public.receive_stock(
  p_branch_id UUID,p_product_id UUID,p_quantity INT,p_recorded_by UUID,p_notes TEXT,p_supplier TEXT,
  p_effective_date DATE,p_unit_purchase_cost NUMERIC,p_supplier_invoice_number TEXT,p_payment_method TEXT,
  p_payment_status TEXT,p_outstanding_amount NUMERIC,p_idempotency_key TEXT DEFAULT NULL
) RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
  RAISE EXCEPTION 'Item-level stock receiving is disabled. Create and post a Goods Received Note.';
END $$;

REVOKE ALL ON FUNCTION public.receive_stock(UUID,UUID,INT,UUID,TEXT,TEXT) FROM PUBLIC,anon;
REVOKE ALL ON FUNCTION public.receive_stock(UUID,UUID,INT,UUID,TEXT,TEXT,DATE,NUMERIC,TEXT,TEXT,TEXT,NUMERIC,TEXT) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.receive_stock(UUID,UUID,INT,UUID,TEXT,TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.receive_stock(UUID,UUID,INT,UUID,TEXT,TEXT,DATE,NUMERIC,TEXT,TEXT,TEXT,NUMERIC,TEXT) TO authenticated;

GRANT SELECT ON public.goods_received_notes,public.goods_received_note_items TO authenticated;

NOTIFY pgrst,'reload schema';
