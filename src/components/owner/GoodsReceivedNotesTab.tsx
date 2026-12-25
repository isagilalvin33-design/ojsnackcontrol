import React, { useEffect, useMemo, useState } from 'react';
import { Branch, Category, GoodsReceivedNote, Product, UserProfile } from '../../types';
import { db } from '../../lib/db';
import { errorMessage } from '../../lib/errors';
import { useAuth } from '../../context/AuthContext';
import { formatDateTime, formatUGX, formatNumber } from '../../lib/formatters';
import { Download, FileText, Plus, Printer, Search, Trash2, X, CheckCircle2, RotateCcw } from 'lucide-react';

interface Line {
  productId: string;
  quantityOrdered: number | '';
  quantityReceived: number;
  unitCost: number;
  remarks: string;
}

interface Props {
  branches: Branch[];
  products: Product[];
  categories: Category[];
  profiles: UserProfile[];
  onRefresh: () => void | Promise<void>;
}

export const GoodsReceivedNotesTab: React.FC<Props> = ({ branches, products, categories, profiles, onRefresh }) => {
  const { currentUser, availableBranches } = useAuth();
  const authorizedBranches = branches.filter(b => b.is_active && (currentUser?.role === 'owner' || availableBranches.some(a => a.id === b.id)));
  const [mode,setMode]=useState<'history'|'create'>('history');
  const [grns,setGrns]=useState<GoodsReceivedNote[]>([]);
  const [loading,setLoading]=useState(false);
  const [status,setStatus]=useState<{text:string;error?:boolean}|null>(null);
  const [selectedGrn,setSelectedGrn]=useState<GoodsReceivedNote|null>(null);
  const [cancelReason,setCancelReason]=useState('');

  const [grnId,setGrnId]=useState<string>();
  const [branchId,setBranchId]=useState(authorizedBranches[0]?.id||'');
  const [supplier,setSupplier]=useState('');
  const [supplierContact,setSupplierContact]=useState('');
  const [supplierInvoice,setSupplierInvoice]=useState('');
  const [deliveryReference,setDeliveryReference]=useState('');
  const [effectiveDate,setEffectiveDate]=useState(new Date().toISOString().slice(0,10));
  const [notes,setNotes]=useState('');
  const [paymentStatus,setPaymentStatus]=useState<'paid'|'partially_paid'|'unpaid'>('paid');
  const [paymentMethod,setPaymentMethod]=useState<'cash'|'mtn_momo'|'airtel_money'|'bank_transfer'|'card'|'credit'>('cash');
  const [amountPaid,setAmountPaid]=useState(0);
  const [lines,setLines]=useState<Line[]>([]);

  const [search,setSearch]=useState('');
  const [filterBranch,setFilterBranch]=useState('all');
  const [filterSupplier,setFilterSupplier]=useState('');
  const [filterStatus,setFilterStatus]=useState<'all'|'draft'|'posted'|'cancelled'>('all');
  const [filterPayment,setFilterPayment]=useState<'all'|'paid'|'partially_paid'|'unpaid'>('all');
  const [filterStart,setFilterStart]=useState('');
  const [filterEnd,setFilterEnd]=useState('');

  const addLine=()=>setLines(current=>[...current,{productId:'',quantityOrdered:'',quantityReceived:1,unitCost:0,remarks:''}]);

  const updateLine=(index:number,updates:Partial<Line>)=>{
    setLines(current=>current.map((line,i)=>{
      if(i!==index)return line;
      const next={...line,...updates};
      if(updates.productId){
        const product=products.find(p=>p.id===updates.productId);
        if(product&&!updates.unitCost) next.unitCost=product.buying_price;
      }
      return next;
    }));
  };

  const consolidatedLines=useMemo(()=>{
    const map=new Map<string,Line>();
    lines.forEach(line=>{
      if(!line.productId)return;
      const existing=map.get(line.productId);
      if(existing){
        existing.quantityOrdered=Number(existing.quantityOrdered||0)+Number(line.quantityOrdered||0)||'';
        existing.quantityReceived+=Number(line.quantityReceived||0);
        existing.remarks=[existing.remarks,line.remarks].filter(Boolean).join('; ');
      }else{
        map.set(line.productId,{...line});
      }
    });
    return [...map.values()];
  },[lines]);

  const duplicateCount=Math.max(0,lines.filter(line=>line.productId).length-consolidatedLines.length);
  const totalValue=consolidatedLines.reduce((sum,line)=>sum+Number(line.quantityReceived||0)*Number(line.unitCost||0),0);
  const totalReceived=consolidatedLines.reduce((sum,line)=>sum+Number(line.quantityReceived||0),0);
  const totalOrdered=consolidatedLines.reduce((sum,line)=>sum+Number(line.quantityOrdered||0),0);
  const paidAmount=paymentStatus==='paid'?totalValue:paymentStatus==='unpaid'?0:Number(amountPaid||0);
  const outstanding=Math.max(0,totalValue-paidAmount);

  const load=async()=>{
    setLoading(true);
    try{
      const data=await db.getGoodsReceivedNotes({
        branchId:filterBranch==='all'?undefined:filterBranch,
        supplier:filterSupplier||undefined,
        grnNumber:search||undefined,
        status:filterStatus==='all'?undefined:filterStatus,
        paymentStatus:filterPayment==='all'?undefined:filterPayment,
        startDate:filterStart||undefined,
        endDate:filterEnd||undefined,
      });
      setGrns(data);
    }catch(error){setStatus({text:errorMessage(error,'Could not load GRNs'),error:true});}
    finally{setLoading(false);}
  };

  useEffect(()=>{void load();},[]);

  const reset=()=>{
    setGrnId(undefined);setBranchId(authorizedBranches[0]?.id||'');setSupplier('');setSupplierContact('');
    setSupplierInvoice('');setDeliveryReference('');setEffectiveDate(new Date().toISOString().slice(0,10));
    setNotes('');setPaymentStatus('paid');setPaymentMethod('cash');setAmountPaid(0);setLines([]);setStatus(null);
  };
  const openCreate=()=>{reset();setMode('create');};

  const validate=()=>{
    if(!branchId||!supplier.trim())return 'Supplier name and receiving branch are required.';
    if(!effectiveDate||effectiveDate>new Date().toISOString().slice(0,10))return 'Receipt date must be today or earlier.';
    if(consolidatedLines.length===0)return 'Add at least one product.';
    if(consolidatedLines.some(line=>line.quantityReceived<=0||line.unitCost<0))return 'Every line needs a positive quantity and non-negative purchase cost.';
    if(paymentStatus!=='paid'&&(paidAmount<0||paidAmount>totalValue))return 'Amount paid must be between zero and the purchase value.';
    return null;
  };

  const saveDraft=async()=>{
    const error=validate();if(error){setStatus({text:error,error:true});return;}
    try{
      const result=await db.saveGoodsReceivedNote({
        grnId,
        idempotencyKey:grnId?undefined:crypto.randomUUID(),
        header:{branch_id:branchId,supplier_name:supplier,supplier_contact:supplierContact,supplier_invoice_number:supplierInvoice,
          delivery_reference:deliveryReference,effective_date:effectiveDate,payment_status:paymentStatus,payment_method:paymentMethod,
          amount_paid:paidAmount,notes},
        items:consolidatedLines.map(line=>({
          product_id:line.productId,quantity_ordered:Number(line.quantityOrdered||0)||null,
          quantity_received:Number(line.quantityReceived),unit_purchase_cost:Number(line.unitCost),remarks:line.remarks,
        })),
      });
      setGrnId(result.grnId);setStatus({text:`Saved draft ${result.grnNumber}.`});await load();
    }catch(error){setStatus({text:errorMessage(error,'Could not save GRN'),error:true});}
  };

  const confirmPost=async()=>{
    const error=validate();if(error){setStatus({text:error,error:true});return;}
    if(effectiveDate<new Date().toISOString().slice(0,10)&&!window.confirm('This is a backdated GRN. The actual receipt date and system entry timestamp will be preserved.'))return;
    if(!window.confirm('Confirm and receive stock for every product in this GRN?'))return;
    try{
      let target=grnId;
      if(!target){
        const saved=await db.saveGoodsReceivedNote({
          idempotencyKey:crypto.randomUUID(),
          header:{branch_id:branchId,supplier_name:supplier,supplier_contact:supplierContact,supplier_invoice_number:supplierInvoice,
            delivery_reference:deliveryReference,effective_date:effectiveDate,payment_status:paymentStatus,payment_method:paymentMethod,
            amount_paid:paidAmount,notes},
          items:consolidatedLines.map(line=>({product_id:line.productId,quantity_ordered:Number(line.quantityOrdered||0)||null,
            quantity_received:Number(line.quantityReceived),unit_purchase_cost:Number(line.unitCost),remarks:line.remarks})),
        });
        target=saved.grnId;
      }
      const posted=await db.postGoodsReceivedNote(target,crypto.randomUUID());
      setStatus({text:`Posted ${posted.grnNumber}. Stock and accounting entries were updated.`});
      await Promise.all([load(),onRefresh()]);
      setMode('history');
    }catch(error){setStatus({text:errorMessage(error,'GRN posting failed. No inventory changes should be applied.'),error:true});}
  };

  const printGrn=(grn:GoodsReceivedNote)=>{
    setSelectedGrn(grn);
    setTimeout(()=>window.print(),100);
  };

  const exportGrnCsv=(grn:GoodsReceivedNote)=>{
    const rows=[['No','Product','SKU','Category','Quantity Ordered','Quantity Received','Unit Cost','Line Total','Remarks'],
      ...(grn.items||[]).map((item,i)=>{
        const p=products.find(p=>p.id===item.product_id);
        return [String(i+1),p?.name||item.product_id,p?.sku||'',categories.find(c=>c.id===p?.category_id)?.name||'',String(item.quantity_ordered||''),String(item.quantity_received),String(item.unit_purchase_cost),String(item.total_purchase_cost),item.remarks||''];
      })];
    const csv=rows.map(row=>row.map(value=>`"${String(value??'').replace(/"/g,'""')}"`).join(',')).join('\n');
    const blob=new Blob([csv],{type:'text/csv;charset=utf-8'});const url=URL.createObjectURL(blob);const a=document.createElement('a');
    a.href=url;a.download=`${grn.grn_number}.csv`;a.click();URL.revokeObjectURL(url);
  };

  const cancel=async()=>{
    if(!selectedGrn||!cancelReason.trim())return;
    try{
      await db.cancelGoodsReceivedNote(selectedGrn.id,cancelReason);
      setSelectedGrn(null);setCancelReason('');await load();await onRefresh();
    }catch(error){setStatus({text:errorMessage(error,'Could not cancel GRN'),error:true});}
  };

  return (
    <div className="space-y-5 print:bg-white print:p-0">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div><p className="text-[11px] font-bold uppercase tracking-[0.16em] text-amber-700">Stock Receiving</p><h1 className="text-xl font-extrabold">Goods Received Notes</h1></div>
        <button onClick={()=>mode==='history'?openCreate():setMode('history')} className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-slate-900 px-4 text-xs font-bold text-white">{mode==='history'?<><Plus className="h-4 w-4"/>Create New Goods Received Note</>:<><X className="h-4 w-4"/>Close GRN Form</>}</button>
      </div>

      {status&&<div role={status.error?'alert':'status'} className={`rounded-xl border px-4 py-3 text-xs font-semibold ${status.error?'border-rose-200 bg-rose-50 text-rose-800':'border-emerald-200 bg-emerald-50 text-emerald-800'}`}>{status.text}</div>}

      {mode==='create'?(
        <div className="space-y-4">
          <section className="rounded-2xl border border-slate-200 bg-white p-5">
            <h2 className="mb-4 text-sm font-extrabold">Delivery Information</h2>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <label className="text-xs font-bold">Receiving branch *<select value={branchId} onChange={e=>setBranchId(e.target.value)} className="mt-1 min-h-11 w-full rounded-xl border border-slate-300 px-3 text-sm">{authorizedBranches.map(b=><option key={b.id} value={b.id}>{b.name}</option>)}</select></label>
              <label className="text-xs font-bold">Supplier name *<input value={supplier} onChange={e=>setSupplier(e.target.value)} className="mt-1 min-h-11 w-full rounded-xl border border-slate-300 px-3 text-sm"/></label>
              <label className="text-xs font-bold">Supplier contact<input value={supplierContact} onChange={e=>setSupplierContact(e.target.value)} className="mt-1 min-h-11 w-full rounded-xl border border-slate-300 px-3 text-sm"/></label>
              <label className="text-xs font-bold">Supplier invoice number<input value={supplierInvoice} onChange={e=>setSupplierInvoice(e.target.value)} className="mt-1 min-h-11 w-full rounded-xl border border-slate-300 px-3 text-sm"/></label>
              <label className="text-xs font-bold">Actual date stock received *<input type="date" max={new Date().toISOString().slice(0,10)} value={effectiveDate} onChange={e=>setEffectiveDate(e.target.value)} className="mt-1 min-h-11 w-full rounded-xl border border-slate-300 px-3 text-sm"/></label>
              <label className="text-xs font-bold">Delivery / driver reference<input value={deliveryReference} onChange={e=>setDeliveryReference(e.target.value)} className="mt-1 min-h-11 w-full rounded-xl border border-slate-300 px-3 text-sm"/></label>
              <label className="text-xs font-bold sm:col-span-2">Notes / remarks<textarea rows={2} value={notes} onChange={e=>setNotes(e.target.value)} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"/></label>
            </div>
          </section>

          <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
            <div className="flex items-center justify-between border-b px-4 py-3"><div><h2 className="text-sm font-extrabold">Product Lines</h2>{duplicateCount>0&&<p className="mt-1 text-[10px] font-bold text-amber-700">{duplicateCount} duplicate product row(s) will be consolidated.</p>}</div><button onClick={addLine} className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-slate-300 px-3 text-xs font-bold"><Plus className="h-4 w-4"/>Add Product</button></div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[980px] text-xs">
                <thead className="bg-slate-50 text-[10px] uppercase text-slate-500"><tr><th className="px-3 py-3 text-left">Product / SKU</th><th className="px-3 py-3 text-left">Category</th><th className="px-3 py-3 text-right">Qty Ordered</th><th className="px-3 py-3 text-right">Qty Received</th><th className="px-3 py-3 text-right">Unit Cost</th><th className="px-3 py-3 text-right">Line Total</th><th className="px-3 py-3 text-left">Remarks</th><th></th></tr></thead>
                <tbody>{lines.map((line,index)=>{
                  const product=products.find(p=>p.id===line.productId);
                  return <tr key={index} className="border-t border-slate-100"><td className="px-3 py-2"><select value={line.productId} onChange={e=>updateLine(index,{productId:e.target.value})} className="min-h-10 min-w-56 rounded-lg border border-slate-300 px-2"><option value="">Select product</option>{products.filter(p=>p.is_active).map(p=><option key={p.id} value={p.id}>{p.name} — {p.sku}</option>)}</select></td><td className="px-3 py-2">{categories.find(c=>c.id===product?.category_id)?.name||'-'}</td><td className="px-3 py-2"><input type="number" min="0" value={line.quantityOrdered} onChange={e=>updateLine(index,{quantityOrdered:e.target.value?Number(e.target.value):''})} className="min-h-10 w-20 rounded-lg border border-slate-300 px-2 text-right"/></td><td className="px-3 py-2"><input type="number" min="1" value={line.quantityReceived} onChange={e=>updateLine(index,{quantityReceived:Number(e.target.value)})} className="min-h-10 w-20 rounded-lg border border-slate-300 px-2 text-right"/></td><td className="px-3 py-2"><input type="number" min="0" value={line.unitCost} onChange={e=>updateLine(index,{unitCost:Number(e.target.value)})} className="min-h-10 w-28 rounded-lg border border-slate-300 px-2 text-right"/></td><td className="px-3 py-2 text-right font-mono font-bold">{formatUGX(Number(line.quantityReceived||0)*Number(line.unitCost||0))}</td><td className="px-3 py-2"><input value={line.remarks} onChange={e=>updateLine(index,{remarks:e.target.value})} className="min-h-10 w-40 rounded-lg border border-slate-300 px-2"/></td><td className="px-3 py-2"><button onClick={()=>setLines(current=>current.filter((_,i)=>i!==index))} className="rounded-lg p-2 text-rose-600 hover:bg-rose-50"><Trash2 className="h-4 w-4"/></button></td></tr>;
                })}</tbody>
              </table>
            </div>
            {lines.length===0&&<div className="p-8 text-center text-xs text-slate-500">Add products delivered on this GRN.</div>}
          </section>

          <section className="grid gap-4 lg:grid-cols-2">
            <div className="rounded-2xl border border-slate-200 bg-white p-5"><h2 className="mb-3 text-sm font-extrabold">Delivery Summary</h2><div className="space-y-2 text-xs"><div className="flex justify-between"><span>Different products</span><strong>{consolidatedLines.length}</strong></div><div className="flex justify-between"><span>Total units received</span><strong>{formatNumber(totalReceived)}</strong></div><div className="flex justify-between"><span>Total quantity ordered</span><strong>{formatNumber(totalOrdered)}</strong></div><div className="flex justify-between border-t pt-2"><span className="font-bold">Total purchase value</span><strong className="text-sm">{formatUGX(totalValue)}</strong></div></div></div>
            <div className="rounded-2xl border border-slate-200 bg-white p-5"><h2 className="mb-3 text-sm font-extrabold">Payment</h2><div className="grid gap-3 sm:grid-cols-2"><label className="text-xs font-bold">Payment status<select value={paymentStatus} onChange={e=>setPaymentStatus(e.target.value as typeof paymentStatus)} className="mt-1 min-h-11 w-full rounded-xl border px-3"><option value="paid">Paid</option><option value="partially_paid">Partially Paid</option><option value="unpaid">Unpaid</option></select></label><label className="text-xs font-bold">Payment method<select value={paymentMethod} onChange={e=>setPaymentMethod(e.target.value as typeof paymentMethod)} className="mt-1 min-h-11 w-full rounded-xl border px-3"><option value="cash">Cash</option><option value="mtn_momo">MTN Mobile Money</option><option value="airtel_money">Airtel Money</option><option value="bank_transfer">Bank Transfer</option><option value="card">Card</option><option value="credit">Credit / Supplier Payable</option></select></label>{paymentStatus==='partially_paid'&&<label className="text-xs font-bold">Amount paid<input type="number" min="0" max={totalValue} value={amountPaid} onChange={e=>setAmountPaid(Number(e.target.value))} className="mt-1 min-h-11 w-full rounded-xl border px-3"/></label>}<div className="text-xs"><span className="block text-slate-500">Outstanding supplier balance</span><strong className="mt-1 block text-lg">{formatUGX(outstanding)}</strong></div></div></div>
          </section>

          <div className="flex flex-wrap justify-end gap-2 border-t pt-4"><button onClick={saveDraft} className="min-h-11 rounded-xl border border-slate-300 bg-white px-5 text-xs font-bold">Save as Draft</button><button onClick={confirmPost} className="min-h-11 rounded-xl bg-amber-400 px-5 text-xs font-extrabold text-slate-950"><CheckCircle2 className="mr-2 inline h-4 w-4"/>Confirm and Receive Stock</button></div>
        </div>
      ):(
        <div className="space-y-4">
          <section className="grid gap-2 rounded-2xl border border-slate-200 bg-white p-3 sm:grid-cols-3 lg:grid-cols-6">
            <label className="text-[10px] font-bold text-slate-600">Search GRN<input value={search} onChange={e=>setSearch(e.target.value)} className="mt-1 min-h-10 w-full rounded-lg border px-2 text-xs"/></label>
            <label className="text-[10px] font-bold text-slate-600">Branch<select value={filterBranch} onChange={e=>setFilterBranch(e.target.value)} className="mt-1 min-h-10 w-full rounded-lg border px-2 text-xs"><option value="all">All branches</option>{branches.map(b=><option key={b.id} value={b.id}>{b.name}</option>)}</select></label>
            <label className="text-[10px] font-bold text-slate-600">Supplier<input value={filterSupplier} onChange={e=>setFilterSupplier(e.target.value)} className="mt-1 min-h-10 w-full rounded-lg border px-2 text-xs"/></label>
            <label className="text-[10px] font-bold text-slate-600">Status<select value={filterStatus} onChange={e=>setFilterStatus(e.target.value as typeof filterStatus)} className="mt-1 min-h-10 w-full rounded-lg border px-2 text-xs"><option value="all">All</option><option value="draft">Draft</option><option value="posted">Posted</option><option value="cancelled">Cancelled</option></select></label>
            <label className="text-[10px] font-bold text-slate-600">Payment<select value={filterPayment} onChange={e=>setFilterPayment(e.target.value as typeof filterPayment)} className="mt-1 min-h-10 w-full rounded-lg border px-2 text-xs"><option value="all">All</option><option value="paid">Paid</option><option value="partially_paid">Partially paid</option><option value="unpaid">Unpaid</option></select></label>
            <div className="flex items-end"><button onClick={load} className="min-h-10 w-full rounded-lg bg-slate-900 px-3 text-xs font-bold text-white"><Search className="mr-1 inline h-3.5 w-3.5"/>Apply</button></div>
            <label className="text-[10px] font-bold text-slate-600">Start date<input type="date" value={filterStart} onChange={e=>setFilterStart(e.target.value)} className="mt-1 min-h-10 w-full rounded-lg border px-2 text-xs"/></label>
            <label className="text-[10px] font-bold text-slate-600">End date<input type="date" value={filterEnd} onChange={e=>setFilterEnd(e.target.value)} className="mt-1 min-h-10 w-full rounded-lg border px-2 text-xs"/></label>
          </section>
          <section className="overflow-x-auto rounded-2xl border border-slate-200 bg-white">
            <table className="w-full min-w-[1050px] text-xs"><thead className="bg-slate-50 text-[10px] uppercase text-slate-500"><tr><th className="px-4 py-3 text-left">GRN Number</th><th className="px-3 py-3 text-left">Receipt / Entry</th><th className="px-3 py-3 text-left">Supplier</th><th className="px-3 py-3 text-left">Branch</th><th className="px-3 py-3 text-right">Products</th><th className="px-3 py-3 text-right">Quantity</th><th className="px-3 py-3 text-right">Value</th><th className="px-3 py-3 text-left">Payment</th><th className="px-3 py-3 text-left">Status</th><th className="px-3 py-3 text-right">Actions</th></tr></thead>
            <tbody>{grns.map(grn=><tr key={grn.id} className="border-t border-slate-100 hover:bg-slate-50"><td className="px-4 py-3 font-mono font-bold">{grn.grn_number}</td><td className="px-3 py-3"><div>{grn.effective_date}</div><div className="text-[9px] text-slate-400">Entered {formatDateTime(grn.created_at)}</div></td><td className="px-3 py-3">{grn.supplier_name}</td><td className="px-3 py-3">{grn.branch_name||branches.find(b=>b.id===grn.branch_id)?.name}</td><td className="px-3 py-3 text-right">{grn.items?.length||0}</td><td className="px-3 py-3 text-right font-mono">{formatNumber(grn.total_quantity_received)}</td><td className="px-3 py-3 text-right font-mono font-bold">{formatUGX(grn.total_purchase_value)}</td><td className="px-3 py-3 capitalize">{grn.payment_status.replace('_',' ')}</td><td className="px-3 py-3"><span className={`rounded-full px-2 py-1 text-[10px] font-bold ${grn.status==='posted'?'bg-emerald-100 text-emerald-800':grn.status==='cancelled'?'bg-rose-100 text-rose-800':'bg-amber-100 text-amber-800'}`}>{grn.status}</span></td><td className="px-3 py-3"><div className="flex justify-end gap-1"><button title="View" onClick={()=>setSelectedGrn(grn)} className="rounded-lg p-2 hover:bg-slate-100"><FileText className="h-4 w-4"/></button><button title="Print" onClick={()=>printGrn(grn)} className="rounded-lg p-2 hover:bg-slate-100"><Printer className="h-4 w-4"/></button><button title="CSV" onClick={()=>exportGrnCsv(grn)} className="rounded-lg p-2 hover:bg-slate-100"><Download className="h-4 w-4"/></button></div></td></tr>)}</tbody></table>
            {grns.length===0&&!loading&&<div className="p-10 text-center text-xs text-slate-500">No Goods Received Notes found.</div>}
          </section>
        </div>
      )}

      {selectedGrn&&<div className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/60 p-3 print:static print:block print:bg-white print:p-0" role="dialog" aria-modal="true">
        <section className="max-h-[92vh] w-full max-w-4xl overflow-y-auto rounded-2xl bg-white p-5 shadow-2xl print:max-h-none print:w-full print:max-w-none print:overflow-visible print:shadow-none">
          <div className="flex items-start justify-between border-b pb-4 print:hidden"><div><p className="text-[10px] font-bold uppercase text-slate-500">Goods Received Note</p><h2 className="text-lg font-extrabold">{selectedGrn.grn_number}</h2></div><button onClick={()=>setSelectedGrn(null)} className="rounded-lg p-2 hover:bg-slate-100"><X className="h-4 w-4"/></button></div>
          <div className="py-5 text-xs">
            <div className="text-center"><h2 className="text-xl font-black">JULIENNE SNACK SHOP</h2><p className="mt-1 text-sm font-extrabold">GOODS RECEIVED NOTE</p><p className="mt-1 text-[10px] text-slate-500">STOCK RECEIVING DOCUMENT</p></div>
            <div className="mt-5 grid gap-2 border-y py-3 sm:grid-cols-2">
              <p><strong>GRN Number:</strong> {selectedGrn.grn_number}</p><p><strong>Receipt Date:</strong> {selectedGrn.effective_date}</p>
              <p><strong>System Entry Date:</strong> {formatDateTime(selectedGrn.created_at)}</p><p><strong>Supplier:</strong> {selectedGrn.supplier_name}</p>
              <p><strong>Supplier Invoice:</strong> {selectedGrn.supplier_invoice_number||'-'}</p><p><strong>Branch:</strong> {selectedGrn.branch_name||branches.find(b=>b.id===selectedGrn.branch_id)?.name}</p>
              <p><strong>Received By:</strong> {selectedGrn.recorded_by_name||profiles.find(p=>p.id===selectedGrn.recorded_by)?.full_name||selectedGrn.recorded_by}</p><p><strong>Payment Status:</strong> {selectedGrn.payment_status}</p>
            </div>
            <table className="mt-4 w-full border-collapse text-xs"><thead><tr className="border-y bg-slate-50"><th className="p-2 text-left">No.</th><th className="p-2 text-left">Product / Code</th><th className="p-2 text-left">Category</th><th className="p-2 text-right">Ordered</th><th className="p-2 text-right">Received</th><th className="p-2 text-right">Unit Cost</th><th className="p-2 text-right">Total</th></tr></thead><tbody>{(selectedGrn.items||[]).map((item,i)=>{const p=products.find(p=>p.id===item.product_id);return <tr key={item.id||i} className="border-b"><td className="p-2">{i+1}</td><td className="p-2"><strong>{p?.name||item.product_id}</strong><div className="font-mono text-[10px]">{p?.sku||''}</div></td><td className="p-2">{categories.find(c=>c.id===p?.category_id)?.name||'-'}</td><td className="p-2 text-right">{item.quantity_ordered||'-'}</td><td className="p-2 text-right">{formatNumber(item.quantity_received)}</td><td className="p-2 text-right">{formatUGX(item.unit_purchase_cost)}</td><td className="p-2 text-right font-mono font-bold">{formatUGX(item.total_purchase_cost??item.quantity_received*item.unit_purchase_cost)}</td></tr>})}</tbody></table>
            <div className="mt-4 grid gap-2 sm:grid-cols-2"><div className="border-t pt-3"><p className="flex justify-between"><span>Different products</span><strong>{selectedGrn.items?.length||0}</strong></p><p className="mt-2 flex justify-between"><span>Total quantity received</span><strong>{formatNumber(selectedGrn.total_quantity_received)}</strong></p><p className="mt-2 flex justify-between text-base"><span className="font-bold">Total purchase value</span><strong>{formatUGX(selectedGrn.total_purchase_value)}</strong></p></div><div className="border-t pt-3"><p className="flex justify-between"><span>Amount paid</span><strong>{formatUGX(selectedGrn.amount_paid)}</strong></p><p className="mt-2 flex justify-between"><span>Outstanding balance</span><strong>{formatUGX(selectedGrn.outstanding_balance)}</strong></p></div></div>
            <p className="mt-4 border-t pt-3"><strong>Notes:</strong> {selectedGrn.notes||'-'}</p>
            <div className="mt-8 grid grid-cols-2 gap-8 text-center sm:grid-cols-4 print:grid-cols-4"><div className="border-t pt-2">Prepared By</div><div className="border-t pt-2">Received By</div><div className="border-t pt-2">Authorized By</div><div className="border-t pt-2">Supplier / Delivery Person</div></div>
            <p className="mt-8 text-center text-[10px] text-slate-500">Goods Received Note – Julienne Snack Shop</p>
          </div>
          {selectedGrn.status==='posted'&&currentUser?.role==='owner'&&<div className="mt-4 flex items-end gap-2 border-t pt-4 print:hidden"><label className="flex-1 text-xs font-bold">Cancellation reason<input value={cancelReason} onChange={e=>setCancelReason(e.target.value)} className="mt-1 min-h-10 w-full rounded-xl border px-3"/></label><button onClick={cancel} disabled={!cancelReason.trim()} className="min-h-10 rounded-xl border border-rose-300 px-3 text-xs font-bold text-rose-700 disabled:opacity-40"><RotateCcw className="mr-1 inline h-4 w-4"/>Cancel GRN</button></div>}
          <div className="mt-4 flex justify-end gap-2 print:hidden"><button onClick={()=>exportGrnCsv(selectedGrn)} className="rounded-xl border px-3 py-2 text-xs font-bold">CSV</button><button onClick={()=>window.print()} className="rounded-xl bg-slate-900 px-3 py-2 text-xs font-bold text-white"><Printer className="mr-1 inline h-4 w-4"/>Print / PDF</button></div>
        </section>
      </div>}
    </div>
  );
};
