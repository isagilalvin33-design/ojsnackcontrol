-- Accounting and backdated stock receiving upgrade

ALTER TABLE public.stock_movements
  ADD COLUMN IF NOT EXISTS effective_date DATE,
  ADD COLUMN IF NOT EXISTS supplier_invoice_number TEXT,
  ADD COLUMN IF NOT EXISTS unit_purchase_cost NUMERIC(14,2),
  ADD COLUMN IF NOT EXISTS total_purchase_cost NUMERIC(14,2),
  ADD COLUMN IF NOT EXISTS payment_method TEXT,
  ADD COLUMN IF NOT EXISTS payment_status TEXT,
  ADD COLUMN IF NOT EXISTS outstanding_amount NUMERIC(14,2);

UPDATE public.stock_movements
SET effective_date = created_at::date
WHERE effective_date IS NULL;

ALTER TABLE public.stock_movements
  ALTER COLUMN effective_date SET DEFAULT CURRENT_DATE,
  ALTER COLUMN effective_date SET NOT NULL;

CREATE TABLE IF NOT EXISTS public.suppliers (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  name TEXT UNIQUE NOT NULL,
  phone TEXT,
  email TEXT,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.chart_of_accounts (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  code TEXT UNIQUE NOT NULL,
  name TEXT UNIQUE NOT NULL,
  account_category TEXT NOT NULL CHECK (account_category IN ('asset','liability','equity','income','cost_of_sales','operating_expense')),
  parent_id UUID REFERENCES public.chart_of_accounts(id),
  description TEXT,
  opening_balance NUMERIC(14,2) NOT NULL DEFAULT 0,
  normal_balance TEXT NOT NULL CHECK (normal_balance IN ('debit','credit')),
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.accounting_periods (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  period_start DATE NOT NULL,
  period_end DATE NOT NULL,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','closed')),
  closed_by UUID REFERENCES public.profiles(id),
  closed_at TIMESTAMPTZ,
  reopened_by UUID REFERENCES public.profiles(id),
  reopened_at TIMESTAMPTZ,
  UNIQUE(period_start, period_end)
);

CREATE TABLE IF NOT EXISTS public.journal_entries (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  journal_number TEXT UNIQUE NOT NULL,
  transaction_reference TEXT NOT NULL,
  effective_date DATE NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  source_type TEXT NOT NULL,
  source_id UUID,
  branch_id UUID REFERENCES public.branches(id),
  description TEXT NOT NULL,
  recorded_by UUID REFERENCES public.profiles(id),
  status TEXT NOT NULL DEFAULT 'posted' CHECK (status IN ('posted','reversed')),
  reversed_by_entry_id UUID REFERENCES public.journal_entries(id),
  UNIQUE(source_type, source_id)
);

CREATE TABLE IF NOT EXISTS public.journal_entry_lines (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  journal_entry_id UUID NOT NULL REFERENCES public.journal_entries(id) ON DELETE CASCADE,
  account_id UUID NOT NULL REFERENCES public.chart_of_accounts(id),
  branch_id UUID REFERENCES public.branches(id),
  description TEXT,
  debit NUMERIC(14,2) NOT NULL DEFAULT 0 CHECK (debit >= 0),
  credit NUMERIC(14,2) NOT NULL DEFAULT 0 CHECK (credit >= 0),
  CHECK ((debit > 0 AND credit = 0) OR (credit > 0 AND debit = 0))
);

CREATE INDEX IF NOT EXISTS idx_journal_entries_date ON public.journal_entries(effective_date, created_at);
CREATE INDEX IF NOT EXISTS idx_journal_lines_account ON public.journal_entry_lines(account_id);
CREATE INDEX IF NOT EXISTS idx_journal_lines_branch ON public.journal_entry_lines(branch_id);

CREATE TABLE IF NOT EXISTS public.stock_receipts (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  reference_number TEXT UNIQUE NOT NULL,
  branch_id UUID NOT NULL REFERENCES public.branches(id),
  product_id UUID NOT NULL REFERENCES public.products(id),
  supplier_id UUID REFERENCES public.suppliers(id),
  supplier_name TEXT,
  supplier_invoice_number TEXT,
  quantity INT NOT NULL CHECK (quantity > 0),
  unit_purchase_cost NUMERIC(14,2) NOT NULL CHECK (unit_purchase_cost >= 0),
  total_purchase_cost NUMERIC(14,2) NOT NULL CHECK (total_purchase_cost >= 0),
  payment_method TEXT NOT NULL CHECK (payment_method IN ('cash','mtn_momo','airtel_money','card','credit')),
  payment_status TEXT NOT NULL CHECK (payment_status IN ('paid','partially_paid','unpaid')),
  outstanding_amount NUMERIC(14,2) NOT NULL DEFAULT 0 CHECK (outstanding_amount >= 0),
  effective_date DATE NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  recorded_by UUID NOT NULL REFERENCES public.profiles(id),
  notes TEXT,
  movement_id UUID REFERENCES public.stock_movements(id)
);

INSERT INTO public.chart_of_accounts (code,name,account_category,normal_balance,description) VALUES
('1000','Cash on Hand','asset','debit','Cash held at branches'),
('1010','MTN Mobile Money','asset','debit','MTN MoMo settlement account'),
('1020','Airtel Money','asset','debit','Airtel Money settlement account'),
('1030','Bank Accounts','asset','debit','Bank deposits'),
('1200','Inventory / Stock','asset','debit','Stock on hand at purchase cost'),
('1300','Accounts Receivable','asset','debit','Customer receivables'),
('1400','Other Current Assets','asset','debit','Other current assets'),
('1500','Fixed Assets','asset','debit','Long-term assets'),
('2000','Accounts Payable','liability','credit','General payables'),
('2010','Supplier Payables','liability','credit','Amounts owed to suppliers'),
('2100','Loans Payable','liability','credit','Loan liabilities'),
('2200','Other Liabilities','liability','credit','Other liabilities'),
('3000','Owner''s Capital','equity','credit','Owner contributed capital'),
('3010','Owner''s Drawings','equity','debit','Owner withdrawals'),
('3100','Retained Earnings','equity','credit','Accumulated retained earnings'),
('3200','Current Year Earnings','equity','credit','Current period retained result'),
('4000','Snack Sales Revenue','income','credit','Revenue from snack sales'),
('4100','Other Business Income','income','credit','Other business income'),
('4200','Other Operating Income','income','credit','Other operating income'),
('5000','Cost of Goods Sold','cost_of_sales','debit','Cost of inventory sold'),
('5010','Stock Purchase Adjustments','cost_of_sales','debit','Purchase price adjustments'),
('5020','Inventory Losses and Write-offs','cost_of_sales','debit','Inventory losses'),
('6000','Rent','operating_expense','debit','Branch and central rent'),
('6010','Electricity and Utilities','operating_expense','debit','Utilities'),
('6020','Transport','operating_expense','debit','Transport and deliveries'),
('6030','Packaging','operating_expense','debit','Packaging materials'),
('6040','Staff Meals','operating_expense','debit','Staff meal costs'),
('6050','Salaries and Wages','operating_expense','debit','Staff payroll'),
('6060','Gas and Cooking Expenses','operating_expense','debit','Cooking gas and fuel'),
('6070','Licences and Permits','operating_expense','debit','Licences and permits'),
('6080','Maintenance','operating_expense','debit','Maintenance and repairs'),
('6090','Other Expenses','operating_expense','debit','Other operating expenses')
ON CONFLICT (code) DO UPDATE SET name=EXCLUDED.name, account_category=EXCLUDED.account_category,
 normal_balance=EXCLUDED.normal_balance, description=EXCLUDED.description;

CREATE OR REPLACE FUNCTION public.get_account(code_in TEXT)
RETURNS UUID LANGUAGE SQL STABLE AS $$
  SELECT id FROM public.chart_of_accounts WHERE code=code_in LIMIT 1
$$;

CREATE OR REPLACE FUNCTION public.add_journal_line(p_entry UUID,p_code TEXT,p_amount NUMERIC,p_branch UUID,p_description TEXT DEFAULT NULL)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE v_account UUID; v_category TEXT; v_normal TEXT;
BEGIN
  SELECT id,account_category,normal_balance INTO v_account,v_category,v_normal
  FROM public.chart_of_accounts WHERE code=p_code;
  IF v_account IS NULL THEN RAISE EXCEPTION 'Missing chart of accounts code %',p_code; END IF;
  IF p_amount=0 THEN RETURN; END IF;
  IF v_normal='debit' THEN
    INSERT INTO public.journal_entry_lines(journal_entry_id,account_id,branch_id,description,debit,credit)
    VALUES(p_entry,v_account,p_branch,p_description,p_amount,0);
  ELSE
    INSERT INTO public.journal_entry_lines(journal_entry_id,account_id,branch_id,description,debit,credit)
    VALUES(p_entry,v_account,p_branch,p_description,0,p_amount);
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.add_journal_line_side(p_entry UUID,p_code TEXT,p_amount NUMERIC,p_branch UUID,p_description TEXT,p_side TEXT)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE v_account UUID;
BEGIN
  SELECT id INTO v_account FROM public.chart_of_accounts WHERE code=p_code;
  IF v_account IS NULL THEN RAISE EXCEPTION 'Missing chart of accounts code %',p_code; END IF;
  IF p_amount=0 THEN RETURN; END IF;
  IF p_side='credit' THEN
    INSERT INTO public.journal_entry_lines(journal_entry_id,account_id,branch_id,description,debit,credit)
    VALUES(p_entry,v_account,p_branch,p_description,0,p_amount);
  ELSE
    INSERT INTO public.journal_entry_lines(journal_entry_id,account_id,branch_id,description,debit,credit)
    VALUES(p_entry,v_account,p_branch,p_description,p_amount,0);
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.check_journal_balance()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
DECLARE v_debits NUMERIC; v_credits NUMERIC;
BEGIN
  SELECT COALESCE(sum(debit),0),COALESCE(sum(credit),0)
  INTO v_debits,v_credits
  FROM public.journal_entry_lines WHERE journal_entry_id=NEW.journal_entry_id;
  IF v_debits <> v_credits THEN
    RAISE EXCEPTION 'Journal entry is not balanced: debits %, credits %',v_debits,v_credits;
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS trg_check_journal_balance ON public.journal_entry_lines;
CREATE CONSTRAINT TRIGGER trg_check_journal_balance
AFTER INSERT OR UPDATE ON public.journal_entry_lines
DEFERRABLE INITIALLY DEFERRED
FOR EACH ROW EXECUTE FUNCTION public.check_journal_balance();

CREATE OR REPLACE FUNCTION public.post_sale_journal()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE v_entry UUID; v_payment_code TEXT; v_ref TEXT;
BEGIN
  IF EXISTS (SELECT 1 FROM public.journal_entries WHERE source_type='sale' AND source_id=NEW.id) THEN
    RETURN NEW;
  END IF;
  v_ref := 'JRN-'||replace(NEW.id::text,'-','')||'-'||extract(epoch from clock_timestamp())::bigint;
  INSERT INTO public.journal_entries(journal_number,transaction_reference,effective_date,source_type,source_id,branch_id,description,recorded_by)
  VALUES(v_ref,NEW.receipt_number,(NEW.created_at AT TIME ZONE 'Africa/Kampala')::date,'sale',NEW.id,NEW.branch_id,'Sale '||NEW.receipt_number,NEW.seller_id)
  RETURNING id INTO v_entry;
  v_payment_code := CASE NEW.payment_method
    WHEN 'cash' THEN '1000'
    WHEN 'mtn_momo' THEN '1010'
    WHEN 'airtel_money' THEN '1020'
    WHEN 'card' THEN '1030'
    ELSE '1300' END;
  PERFORM public.add_journal_line(v_entry,v_payment_code,NEW.total_amount,NEW.branch_id,'Sale receipt');
  PERFORM public.add_journal_line(v_entry,'4000',NEW.total_amount,NEW.branch_id,'Snack sales revenue');
  IF NEW.total_cost > 0 THEN
    PERFORM public.add_journal_line(v_entry,'5000',NEW.total_cost,NEW.branch_id,'Cost of goods sold');
    PERFORM public.add_journal_line_side(v_entry,'1200',NEW.total_cost,NEW.branch_id,'Inventory relieved','credit');
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS trg_post_sale_journal ON public.sales;
CREATE TRIGGER trg_post_sale_journal AFTER INSERT ON public.sales
FOR EACH ROW EXECUTE FUNCTION public.post_sale_journal();

CREATE OR REPLACE FUNCTION public.post_expense_journal()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE v_entry UUID; v_code TEXT;
BEGIN
  IF EXISTS (SELECT 1 FROM public.journal_entries WHERE source_type='expense' AND source_id=NEW.id) THEN RETURN NEW; END IF;
  v_code := CASE NEW.category
    WHEN 'rent' THEN '6000'
    WHEN 'utilities' THEN '6010'
    WHEN 'transport' THEN '6020'
    WHEN 'packaging' THEN '6030'
    WHEN 'staff_meals' THEN '6040'
    WHEN 'gas_cooking' THEN '6060'
    WHEN 'licensing' THEN '6070'
    WHEN 'maintenance' THEN '6080'
    ELSE '6090' END;
  INSERT INTO public.journal_entries(journal_number,transaction_reference,effective_date,source_type,source_id,branch_id,description,recorded_by)
  VALUES('JRN-'||replace(NEW.id::text,'-',''),COALESCE(NEW.receipt_number,NEW.id::text),NEW.date,'expense',NEW.id,NEW.branch_id,NEW.description,NEW.recorded_by)
  RETURNING id INTO v_entry;
  PERFORM public.add_journal_line(v_entry,v_code,NEW.amount,NEW.branch_id,NEW.description);
  PERFORM public.add_journal_line_side(v_entry,'1000',NEW.amount,NEW.branch_id,'Cash paid for expense','credit');
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS trg_post_expense_journal ON public.expenses;
CREATE TRIGGER trg_post_expense_journal AFTER INSERT ON public.expenses
FOR EACH ROW EXECUTE FUNCTION public.post_expense_journal();

CREATE OR REPLACE FUNCTION public.post_stock_receipt_journal()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE v_entry UUID; v_credit_code TEXT;
BEGIN
  IF EXISTS (SELECT 1 FROM public.journal_entries WHERE source_type='stock_receipt' AND source_id=NEW.id) THEN RETURN NEW; END IF;
  INSERT INTO public.journal_entries(journal_number,transaction_reference,effective_date,source_type,source_id,branch_id,description,recorded_by)
  VALUES('JRN-'||replace(NEW.id::text,'-',''),NEW.reference_number,NEW.effective_date,'stock_receipt',NEW.id,NEW.branch_id,
         'Stock received '||NEW.quantity::text||' units',NEW.recorded_by)
  RETURNING id INTO v_entry;
  PERFORM public.add_journal_line(v_entry,'1200',NEW.total_purchase_cost,NEW.branch_id,'Inventory purchase');
  IF NEW.payment_status='unpaid' THEN
    PERFORM public.add_journal_line_side(v_entry,'2010',NEW.total_purchase_cost,NEW.branch_id,'Supplier payable','credit');
  ELSE
    v_credit_code := CASE NEW.payment_method
      WHEN 'mtn_momo' THEN '1010'
      WHEN 'airtel_money' THEN '1020'
      WHEN 'card' THEN '1030'
      ELSE '1000' END;
    PERFORM public.add_journal_line_side(v_entry,v_credit_code,
      NEW.total_purchase_cost-NEW.outstanding_amount,NEW.branch_id,'Stock purchase payment','credit');
    IF NEW.outstanding_amount>0 THEN
      PERFORM public.add_journal_line_side(v_entry,'2010',NEW.outstanding_amount,NEW.branch_id,'Outstanding supplier payable','credit');
    END IF;
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS trg_post_stock_receipt_journal ON public.stock_receipts;
CREATE TRIGGER trg_post_stock_receipt_journal AFTER INSERT ON public.stock_receipts
FOR EACH ROW EXECUTE FUNCTION public.post_stock_receipt_journal();

-- Preserve existing sales and expenses as immutable source journals.
DO $$
DECLARE r RECORD; v_entry UUID; v_payment_code TEXT; v_expense_code TEXT;
BEGIN
  FOR r IN SELECT * FROM public.sales LOOP
    IF NOT EXISTS (SELECT 1 FROM public.journal_entries WHERE source_type='sale' AND source_id=r.id) THEN
      INSERT INTO public.journal_entries(journal_number,transaction_reference,effective_date,source_type,source_id,branch_id,description,recorded_by)
      VALUES('JRN-HIST-'||replace(r.id::text,'-',''),r.receipt_number,(r.created_at AT TIME ZONE 'Africa/Kampala')::date,'sale',r.id,r.branch_id,'Historical sale '||r.receipt_number,r.seller_id)
      RETURNING id INTO v_entry;
      v_payment_code:=CASE r.payment_method WHEN 'cash' THEN '1000' WHEN 'mtn_momo' THEN '1010' WHEN 'airtel_money' THEN '1020' WHEN 'card' THEN '1030' ELSE '1300' END;
      PERFORM public.add_journal_line(v_entry,v_payment_code,r.total_amount,r.branch_id,'Historical sale receipt');
      PERFORM public.add_journal_line(v_entry,'4000',r.total_amount,r.branch_id,'Historical snack sales revenue');
      IF r.total_cost>0 THEN
        PERFORM public.add_journal_line(v_entry,'5000',r.total_cost,r.branch_id,'Historical cost of goods sold');
        PERFORM public.add_journal_line_side(v_entry,'1200',r.total_cost,r.branch_id,'Historical inventory relieved','credit');
      END IF;
    END IF;
  END LOOP;
  FOR r IN SELECT * FROM public.expenses LOOP
    IF NOT EXISTS (SELECT 1 FROM public.journal_entries WHERE source_type='expense' AND source_id=r.id) THEN
      INSERT INTO public.journal_entries(journal_number,transaction_reference,effective_date,source_type,source_id,branch_id,description,recorded_by)
      VALUES('JRN-HIST-'||replace(r.id::text,'-',''),COALESCE(r.receipt_number,r.id::text),r.date,'expense',r.id,r.branch_id,r.description,r.recorded_by)
      RETURNING id INTO v_entry;
      v_expense_code:=CASE r.category WHEN 'rent' THEN '6000' WHEN 'utilities' THEN '6010' WHEN 'transport' THEN '6020' WHEN 'packaging' THEN '6030' WHEN 'staff_meals' THEN '6040' WHEN 'gas_cooking' THEN '6060' WHEN 'licensing' THEN '6070' WHEN 'maintenance' THEN '6080' ELSE '6090' END;
      PERFORM public.add_journal_line(v_entry,v_expense_code,r.amount,r.branch_id,r.description);
      PERFORM public.add_journal_line_side(v_entry,'1000',r.amount,r.branch_id,'Historical expense payment','credit');
    END IF;
  END LOOP;
END $$;

-- Run the deferred balance checks now; ALTER TABLE below fails while they are pending.
SET CONSTRAINTS ALL IMMEDIATE;
SET CONSTRAINTS ALL DEFERRED;

CREATE OR REPLACE FUNCTION public.receive_stock(
  p_branch_id UUID,p_product_id UUID,p_quantity INT,p_recorded_by UUID,p_notes TEXT,p_supplier TEXT
) RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
  RETURN public.receive_stock(p_branch_id,p_product_id,p_quantity,p_recorded_by,p_notes,p_supplier,CURRENT_DATE,
    NULL::NUMERIC,NULL::TEXT,'cash','paid',0::NUMERIC,NULL::TEXT);
END $$;

CREATE OR REPLACE FUNCTION public.receive_stock(
  p_branch_id UUID,p_product_id UUID,p_quantity INT,p_recorded_by UUID,p_notes TEXT,p_supplier TEXT,
  p_effective_date DATE,p_unit_purchase_cost NUMERIC,p_supplier_invoice_number TEXT,p_payment_method TEXT,
  p_payment_status TEXT,p_outstanding_amount NUMERIC,p_idempotency_key TEXT DEFAULT NULL
) RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE v_role TEXT; v_previous INT; v_new INT; v_movement UUID; v_receipt UUID;
  v_reference TEXT; v_total NUMERIC; v_cost NUMERIC;
BEGIN
  v_role:=public.current_profile_role();
  IF v_role NOT IN ('owner','admin') OR p_recorded_by IS DISTINCT FROM (SELECT auth.uid())
     OR NOT public.can_access_branch(p_branch_id) THEN
    RAISE EXCEPTION 'Only Owner or Admin users may receive stock';
  END IF;
  IF p_effective_date IS NULL OR p_effective_date>CURRENT_DATE THEN
    RAISE EXCEPTION 'Effective receipt date must be today or a previous date';
  END IF;
  IF p_quantity IS NULL OR p_quantity<=0 THEN RAISE EXCEPTION 'Quantity must be greater than zero'; END IF;
  v_cost:=COALESCE(p_unit_purchase_cost,(SELECT buying_price FROM public.products WHERE id=p_product_id));
  IF v_cost IS NULL OR v_cost<0 THEN RAISE EXCEPTION 'A valid unit purchase cost is required'; END IF;
  v_total:=v_cost*p_quantity;
  IF p_payment_status NOT IN ('paid','partially_paid','unpaid') THEN RAISE EXCEPTION 'Invalid payment status'; END IF;
  IF p_payment_method NOT IN ('cash','mtn_momo','airtel_money','card','credit') THEN RAISE EXCEPTION 'Invalid payment method'; END IF;

  IF p_idempotency_key IS NOT NULL THEN
    SELECT id INTO v_receipt FROM public.stock_receipts WHERE reference_number=p_idempotency_key;
    IF FOUND THEN
      SELECT new_stock INTO v_new FROM public.stock_movements WHERE id=(SELECT movement_id FROM public.stock_receipts WHERE id=v_receipt);
      RETURN jsonb_build_object('success',true,'new_stock',v_new,'movement_id',(SELECT movement_id FROM public.stock_receipts WHERE id=v_receipt),'duplicate',true);
    END IF;
  END IF;

  INSERT INTO public.branch_inventory(branch_id,product_id,current_stock) VALUES(p_branch_id,p_product_id,0)
  ON CONFLICT(branch_id,product_id) DO NOTHING;
  SELECT current_stock INTO v_previous FROM public.branch_inventory WHERE branch_id=p_branch_id AND product_id=p_product_id FOR UPDATE;
  v_new:=v_previous+p_quantity;
  UPDATE public.branch_inventory SET current_stock=v_new,updated_at=now() WHERE branch_id=p_branch_id AND product_id=p_product_id;
  INSERT INTO public.stock_movements(branch_id,product_id,movement_type,quantity_change,previous_stock,new_stock,recorded_by,notes,supplier,effective_date,
    supplier_invoice_number,unit_purchase_cost,total_purchase_cost,payment_method,payment_status,outstanding_amount)
  VALUES(p_branch_id,p_product_id,'restock',p_quantity,v_previous,v_new,p_recorded_by,p_notes,p_supplier,p_effective_date,
    p_supplier_invoice_number,v_cost,v_total,p_payment_method,p_payment_status,COALESCE(p_outstanding_amount,0))
  RETURNING id INTO v_movement;

  v_reference:=COALESCE(p_idempotency_key,'SR-'||to_char(clock_timestamp(),'YYYYMMDD-HH24MISS')||'-'||substr(replace(uuid_generate_v4()::text,'-',''),1,8));
  IF p_supplier IS NOT NULL AND length(trim(p_supplier))>0 THEN
    INSERT INTO public.suppliers(name) VALUES(trim(p_supplier)) ON CONFLICT(name) DO NOTHING;
  END IF;
  INSERT INTO public.stock_receipts(reference_number,branch_id,product_id,supplier_id,supplier_name,supplier_invoice_number,quantity,
    unit_purchase_cost,total_purchase_cost,payment_method,payment_status,outstanding_amount,effective_date,recorded_by,notes,movement_id)
  SELECT v_reference,p_branch_id,p_product_id,s.id,p_supplier,p_supplier_invoice_number,p_quantity,v_cost,v_total,p_payment_method,p_payment_status,
    COALESCE(p_outstanding_amount,0),p_effective_date,p_recorded_by,p_notes,v_movement
  FROM public.suppliers s WHERE s.name=p_supplier
  ON CONFLICT(reference_number) DO NOTHING
  RETURNING id INTO v_receipt;
  INSERT INTO public.audit_logs(action,category,details,performed_by,branch_id,branch_name)
  SELECT 'STOCK_RECEIVED','inventory','Received '||p_quantity||' units effective '||p_effective_date||'; entry recorded '||now(),
         p_recorded_by,p_branch_id,b.name FROM public.branches b WHERE b.id=p_branch_id;
  RETURN jsonb_build_object('success',true,'previous_stock',v_previous,'new_stock',v_new,'movement_id',v_movement,'receipt_id',v_receipt);
END $$;

REVOKE ALL ON FUNCTION public.receive_stock(UUID,UUID,INT,UUID,TEXT,TEXT) FROM PUBLIC,anon;
REVOKE ALL ON FUNCTION public.receive_stock(UUID,UUID,INT,UUID,TEXT,TEXT,DATE,NUMERIC,TEXT,TEXT,TEXT,NUMERIC,TEXT) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.receive_stock(UUID,UUID,INT,UUID,TEXT,TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.receive_stock(UUID,UUID,INT,UUID,TEXT,TEXT,DATE,NUMERIC,TEXT,TEXT,TEXT,NUMERIC,TEXT) TO authenticated;

-- Owners and admins may only create products and initial stock; seller initial-stock access is removed.
CREATE OR REPLACE FUNCTION public.create_product_for_branches(
 p_name TEXT,p_category_id UUID,p_sku TEXT,p_barcode TEXT,p_buying_price NUMERIC,p_selling_price NUMERIC,
 p_min_stock_level INT,p_unit TEXT,p_image_url TEXT,p_is_active BOOLEAN,p_branch_ids UUID[],p_initial_stock INT DEFAULT 0,
 p_supplier TEXT DEFAULT NULL,p_notes TEXT DEFAULT NULL
) RETURNS UUID LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE v_user UUID:=auth.uid(); v_role TEXT:=public.current_profile_role(); v_product UUID; v_branch UUID;
BEGIN
  IF v_role NOT IN ('owner','admin') THEN RAISE EXCEPTION 'Only Owner or Admin users may create products or initial stock'; END IF;
  IF p_initial_stock IS NULL OR p_initial_stock<>0 THEN RAISE EXCEPTION 'Create products with zero initial stock; receive stock using the stock intake workflow'; END IF;
  IF p_name IS NULL OR p_sku IS NULL OR p_category_id IS NULL THEN RAISE EXCEPTION 'Required product details are missing'; END IF;
  INSERT INTO public.products(name,category_id,sku,barcode,buying_price,selling_price,min_stock_level,unit,image_url,is_active)
  VALUES(trim(p_name),p_category_id,upper(trim(p_sku)),nullif(trim(COALESCE(p_barcode,'')),''),
         p_buying_price,p_selling_price,p_min_stock_level,trim(p_unit),nullif(trim(COALESCE(p_image_url,'')),''),p_is_active)
  RETURNING id INTO v_product;
  FOREACH v_branch IN ARRAY COALESCE(p_branch_ids,ARRAY[]::UUID[]) LOOP
    IF NOT public.can_access_branch(v_branch) THEN RAISE EXCEPTION 'Unauthorized branch'; END IF;
    INSERT INTO public.branch_inventory(branch_id,product_id,current_stock) VALUES(v_branch,v_product,0)
    ON CONFLICT(branch_id,product_id) DO NOTHING;
  END LOOP;
  RETURN v_product;
END $$;

REVOKE ALL ON FUNCTION public.create_product_for_branches(TEXT,UUID,TEXT,TEXT,NUMERIC,NUMERIC,INT,TEXT,TEXT,BOOLEAN,UUID[],INT,TEXT,TEXT) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.create_product_for_branches(TEXT,UUID,TEXT,TEXT,NUMERIC,NUMERIC,INT,TEXT,TEXT,BOOLEAN,UUID[],INT,TEXT,TEXT) TO authenticated;

-- RLS for accounting records
ALTER TABLE public.chart_of_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.accounting_periods ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.journal_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.journal_entry_lines ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.stock_receipts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.suppliers ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS coa_read ON public.chart_of_accounts;
CREATE POLICY coa_read ON public.chart_of_accounts FOR SELECT TO authenticated USING (public.current_profile_role() IN ('owner','admin','seller'));
DROP POLICY IF EXISTS coa_owner_write ON public.chart_of_accounts;
CREATE POLICY coa_owner_write ON public.chart_of_accounts FOR ALL TO authenticated USING (public.current_profile_role()='owner') WITH CHECK (public.current_profile_role()='owner');

DROP POLICY IF EXISTS periods_owner ON public.accounting_periods;
CREATE POLICY periods_owner ON public.accounting_periods FOR ALL TO authenticated USING (public.current_profile_role()='owner') WITH CHECK (public.current_profile_role()='owner');

DROP POLICY IF EXISTS journal_owner_admin_read ON public.journal_entries;
CREATE POLICY journal_owner_admin_read ON public.journal_entries FOR SELECT TO authenticated USING (
  public.current_profile_role()='owner' OR (public.current_profile_role()='admin' AND public.can_access_branch(branch_id))
);
DROP POLICY IF EXISTS journal_lines_owner_admin_read ON public.journal_entry_lines;
CREATE POLICY journal_lines_owner_admin_read ON public.journal_entry_lines FOR SELECT TO authenticated USING (
  EXISTS (SELECT 1 FROM public.journal_entries j WHERE j.id=journal_entry_id
    AND (public.current_profile_role()='owner' OR (public.current_profile_role()='admin' AND public.can_access_branch(j.branch_id))))
);

DROP POLICY IF EXISTS receipts_owner_admin ON public.stock_receipts;
CREATE POLICY receipts_owner_admin ON public.stock_receipts FOR ALL TO authenticated USING (
  public.current_profile_role()='owner' OR (public.current_profile_role()='admin' AND public.can_access_branch(branch_id))
) WITH CHECK (
  public.current_profile_role()='owner' OR (public.current_profile_role()='admin' AND public.can_access_branch(branch_id))
);
DROP POLICY IF EXISTS suppliers_owner_admin ON public.suppliers;
CREATE POLICY suppliers_owner_admin ON public.suppliers FOR ALL TO authenticated USING (public.current_profile_role() IN ('owner','admin')) WITH CHECK (public.current_profile_role() IN ('owner','admin'));

GRANT SELECT ON public.chart_of_accounts,public.journal_entries,public.journal_entry_lines,
  public.stock_receipts,public.suppliers TO authenticated;

NOTIFY pgrst, 'reload schema';
