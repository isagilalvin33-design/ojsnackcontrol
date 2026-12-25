import React, { useEffect, useMemo, useState } from 'react';
import {
  Branch, Sale, Expense, Product, BranchInventory, Category, StockMovement,
  JournalEntry, ChartAccount,
} from '../../types';
import { db } from '../../lib/db';
import { errorMessage } from '../../lib/errors';
import { formatUGX, formatNumber, formatDateTime } from '../../lib/formatters';
import { exportInventoryToCsv, exportPnLReportToCsv, exportSalesToCsv } from '../../lib/exportCsv';
import {
  Download, Printer, RefreshCw, Search, Filter, ChevronRight,
  Landmark, Package, ShoppingBag, FileBarChart, X,
} from 'lucide-react';

interface ReportsTabProps {
  sales: Sale[];
  expenses: Expense[];
  branches: Branch[];
  products: Product[];
  inventory: BranchInventory[];
}

type CategoryKey = 'financial' | 'inventory' | 'business' | 'statements';
type PeriodKey = 'today'|'yesterday'|'week'|'last_week'|'month'|'last_month'|'quarter'|'last_quarter'|'year'|'last_year'|'custom'|'all';

const CATEGORY_REPORTS: Record<CategoryKey, string[]> = {
  financial: ['General Ledger','Cash Ledger','Bank Ledger','Mobile Money Ledger','Sales Revenue Ledger','Expenses Ledger','Accounts Payable Ledger','Supplier Ledger','Inventory Asset Ledger'],
  inventory: ['Product Ledger','Stock Movement Ledger','Stock Receiving Ledger','Stock Adjustment Ledger','Stock Transfer Ledger','Inventory Valuation','Stock Loss and Expiry'],
  business: ['Daily Sales','Weekly Sales','Monthly Sales','Annual Sales','Branch Performance','Product Performance','Category Performance','Staff Sales Performance','Payment Methods','Customer and Refunds'],
  statements: ['Profit and Loss','Trial Balance','Balance Sheet','Cash Flow','Journal Entries','Chart of Accounts'],
};

interface Filters {
  period: PeriodKey;
  startDate: string;
  endDate: string;
  branchId: string;
  productId: string;
  categoryId: string;
  staffId: string;
  supplier: string;
  paymentMethod: string;
  movementType: string;
  search: string;
  minAmount: string;
  maxAmount: string;
  paymentStatus: string;
  side: 'all'|'debit'|'credit';
  accountCode: string;
}

const EMPTY_FILTERS: Filters = {
  period:'month', startDate:'', endDate:'', branchId:'all', productId:'all',
  categoryId:'all', staffId:'all', supplier:'', paymentMethod:'all',
  movementType:'all', search:'', minAmount:'', maxAmount:'', paymentStatus:'all', side:'all',
  accountCode:'',
};

// YYYY-MM-DD in the device's time zone
const localDate = (d: Date) => `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;

function dateRange(period: PeriodKey, customStart: string, customEnd: string) {
  const now = new Date();
  const fmt = localDate;
  if (period==='today') return {start:fmt(now),end:fmt(now)};
  if (period==='yesterday') { const d=new Date(now); d.setDate(d.getDate()-1); return {start:fmt(d),end:fmt(d)}; }
  if (period==='week') { const d=new Date(now); d.setDate(d.getDate()-d.getDay()); return {start:fmt(d),end:fmt(now)}; }
  if (period==='last_week') { const end=new Date(now); end.setDate(end.getDate()-end.getDay()-1); const start=new Date(end); start.setDate(end.getDate()-6); return {start:fmt(start),end:fmt(end)}; }
  if (period==='month') return {start:fmt(new Date(now.getFullYear(),now.getMonth(),1)),end:fmt(now)};
  if (period==='last_month') return {start:fmt(new Date(now.getFullYear(),now.getMonth()-1,1)),end:fmt(new Date(now.getFullYear(),now.getMonth(),0))};
  if (period==='quarter') return {start:fmt(new Date(now.getFullYear(),Math.floor(now.getMonth()/3)*3,1)),end:fmt(now)};
  if (period==='last_quarter') { const first=Math.floor(now.getMonth()/3)*3; const end=new Date(now.getFullYear(),first,0); const start=new Date(end.getFullYear(),Math.floor(end.getMonth()/3)*3,1); return {start:fmt(start),end:fmt(end)}; }
  if (period==='year') return {start:fmt(new Date(now.getFullYear(),0,1)),end:fmt(now)};
  if (period==='last_year') return {start:fmt(new Date(now.getFullYear()-1,0,1)),end:fmt(new Date(now.getFullYear()-1,11,31))};
  if (period==='custom') return {start:customStart,end:customEnd};
  return {start:'',end:''};
}

export const ReportsTab: React.FC<ReportsTabProps> = ({ sales, expenses, branches, products, inventory }) => {
  const [category, setCategory] = useState<CategoryKey>('financial');
  const [report, setReport] = useState('General Ledger');
  const [draft, setDraft] = useState<Filters>(EMPTY_FILTERS);
  const [applied, setApplied] = useState<Filters>(EMPTY_FILTERS);
  const [categories, setCategories] = useState<Category[]>([]);
  const [profiles, setProfiles] = useState<any[]>([]);
  const [accounts, setAccounts] = useState<ChartAccount[]>([]);
  const [entries, setEntries] = useState<JournalEntry[]>([]);
  const [movements, setMovements] = useState<StockMovement[]>([]);
  const [receipts, setReceipts] = useState<any[]>([]);
  const [trial, setTrial] = useState<any>({accounts:[],totalDebits:0,totalCredits:0,difference:0});
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [detail, setDetail] = useState<{title:string;kind:'journal'|'sale'|'movement'|'expense';data:any}|null>(null);
  const [savedPresets, setSavedPresets] = useState<Filters[]>(() => {
    try { return JSON.parse(localStorage.getItem('julienne_report_presets')||'[]'); } catch { return []; }
  });
  const pageSize = 25;

  const range = useMemo(() => dateRange(applied.period,applied.startDate,applied.endDate), [applied]);

  const load = async () => {
    setLoading(true);
    try {
      const branchId = applied.branchId==='all'?undefined:applied.branchId;
      const filter = {branchId,startDate:range.start||undefined,endDate:range.end||undefined};
      const [coa, journal, tb, movementsData, receiptsData, categoryData, profileData] = await Promise.all([
        db.getChartOfAccounts(),
        db.getJournalEntries(filter),
        db.getTrialBalance(filter),
        db.getStockMovements(branchId,{productId:applied.productId==='all'?undefined:applied.productId,
          movementType:applied.movementType==='all'?undefined:applied.movementType as any,
          startDate:range.start||undefined,endDate:range.end||undefined}),
        db.getStockReceipts({branchId,productId:applied.productId==='all'?undefined:applied.productId,
          supplier:applied.supplier||undefined,startDate:range.start||undefined,endDate:range.end||undefined}),
        db.getCategories(),
        db.getProfiles(),
      ]);
      setAccounts(coa); setEntries(journal); setTrial(tb); setMovements(movementsData); setReceipts(receiptsData);
      setCategories(categoryData); setProfiles(profileData);
      setLoadError(null);
      setPage(1);
    } catch (error) {
      console.error(error);
      setLoadError(errorMessage(error));
    } finally { setLoading(false); }
  };

  useEffect(() => { void load(); }, [report,applied,range.start,range.end]);

  const filteredSales = useMemo(() => sales.filter(s=>{
    if(applied.branchId!=='all'&&s.branch_id!==applied.branchId)return false;
    const d=localDate(new Date(s.created_at));
    if(range.start&&d<range.start)return false;if(range.end&&d>range.end)return false;
    if(applied.paymentMethod!=='all'&&s.payment_method!==applied.paymentMethod)return false;
    if(applied.staffId!=='all'&&s.seller_id!==applied.staffId)return false;
    if(applied.search&&!(`${s.receipt_number} ${s.customer_name||''} ${s.customer_phone||''}`).toLowerCase().includes(applied.search.toLowerCase()))return false;
    const amount=Number(s.total_amount);
    if(applied.minAmount&&amount<Number(applied.minAmount))return false;
    if(applied.maxAmount&&amount>Number(applied.maxAmount))return false;
    if(applied.productId!=='all'&&!(s.items||[]).some(i=>i.product_id===applied.productId))return false;
    if(applied.categoryId!=='all'){
      const hasCategory=(s.items||[]).some(i=>{
        const product=products.find(p=>p.id===i.product_id);
        return product?.category_id===applied.categoryId;
      });
      if(!hasCategory)return false;
    }
    return true;
  }),[sales,applied,range]);

  const filteredExpenses = useMemo(()=>expenses.filter(e=>{
    if(applied.branchId!=='all'&&e.branch_id!==applied.branchId&&e.branch_id)return false;
    if(range.start&&e.date<range.start)return false;if(range.end&&e.date>range.end)return false;
    if(applied.search&&!(`${e.description} ${e.receipt_number||''}`).toLowerCase().includes(applied.search.toLowerCase()))return false;
    const amount=Number(e.amount);
    if(applied.minAmount&&amount<Number(applied.minAmount))return false;if(applied.maxAmount&&amount>Number(applied.maxAmount))return false;
    return true;
  }),[expenses,applied,range]);

  const ledgerEntries = useMemo(()=>entries.filter(entry=>{
    if(applied.supplier.trim()){
      if(entry.source_type==='stock_receipt'){
        const receipt=receipts.find(r=>r.id===entry.source_id);
        if(!receipt||!`${receipt.supplier_name||''}`.toLowerCase().includes(applied.supplier.trim().toLowerCase()))return false;
      }
    }
    return true;
  }).map(entry=>({
    ...entry,
    lines:(entry.lines||[]).filter(line=>{
      const code=line.account?.code||'';
      if(applied.accountCode.trim()&&code!==applied.accountCode.trim())return false;
      if(applied.side==='debit'&&Number(line.debit)<=0)return false;
      if(applied.side==='credit'&&Number(line.credit)<=0)return false;
      if(applied.search&&!`${line.description||''} ${line.account?.name||''} ${entry.journal_number} ${entry.transaction_reference}`.toLowerCase().includes(applied.search.toLowerCase()))return false;
      if(report==='Cash Ledger'&&code!=='1000')return false;
      if(report==='Bank Ledger'&&code!=='1030')return false;
      if(report==='Mobile Money Ledger'&&![ '1010','1020'].includes(code))return false;
      if(report==='Sales Revenue Ledger'&&code!=='4000')return false;
      if(report==='Expenses Ledger'&&!(code.startsWith('6')||code==='6090'))return false;
      if(report==='Accounts Payable Ledger'&&![ '2000','2010'].includes(code))return false;
      if(report==='Supplier Ledger'&&code!=='2010')return false;
      if(report==='Inventory Asset Ledger'&&code!=='1200')return false;
      return true;
    }),
  })).filter(entry=>entry.lines.length>0),[entries,receipts,applied,report]);

  const openingMovementQuantity = (productId:string,branchId:string) => movements
    .filter(m=>m.product_id===productId&&(branchId==='all'||m.branch_id===branchId)&&m.effective_date&&m.effective_date<range.start)
    .reduce((sum,m)=>sum+Number(m.quantity_change||0),0);

  const clearFilters=()=>{setDraft(EMPTY_FILTERS);setApplied(EMPTY_FILTERS);};
  const applyFilters=()=>setApplied({...draft});
  const savePreset=()=>{const next=[...savedPresets,draft].slice(-10);setSavedPresets(next);localStorage.setItem('julienne_report_presets',JSON.stringify(next));};
  const exportFilteredPnL=()=>exportPnLReportToCsv(
    filteredSales,
    filteredExpenses,
    branches,
    range.start||'Beginning',
    range.end||localDate(new Date()),
  );
  const exportFilteredSales=()=>{
    const branchesMap=Object.fromEntries(branches.map(branch=>[branch.id,branch.name]));
    exportSalesToCsv(filteredSales,branchesMap);
  };

  const exportCsv=()=>{
    let rows:string[][]=[];
    if(report==='General Ledger'||report.endsWith('Ledger')||report==='Journal Entries'){
      rows=[['Date','Journal','Particulars','Voucher','Reference','Debit','Credit','Branch','Recorded By'],
        ...ledgerEntries.flatMap((e:any)=>(e.lines||[]).map((l:any)=>[
          e.effective_date,e.journal_number,l.description||e.description,e.source_type,e.transaction_reference,
          String(l.debit||0),String(l.credit||0),e.branch_id||'',e.recorded_by
        ]))];
    }else if(report==='Product Ledger'||report==='Stock Movement Ledger'||report==='Stock Receiving Ledger'||report==='Stock Adjustment Ledger'||report==='Stock Transfer Ledger'||report==='Inventory Valuation'||report==='Stock Loss and Expiry'){
      rows=[['Date','System Entry Date','Product','Particulars','Type','Reference','Quantity In','Quantity Out','Unit Cost','Branch','Recorded By'],
        ...reportMovements.map(m=>{const p=products.find(p=>p.id===m.product_id);return [m.effective_date||m.created_at,m.created_at,p?.name||m.product_id,m.notes||'',m.movement_type,m.reference_id||m.id,Number(m.quantity_change)>0?String(m.quantity_change):'0',Number(m.quantity_change)<0?String(Math.abs(m.quantity_change)):'0','',m.branch_id,m.recorded_by]})];
    }else{
      rows=[['Date','Reference','Customer / Staff','Payment','Amount','Cost','Branch'],...filteredSales.map(s=>[s.created_at,s.receipt_number,s.customer_name||s.seller_name||'',s.payment_method,String(s.total_amount),String(s.total_cost),s.branch_id])];
    }
    const csv=rows.map(r=>r.map(v=>`"${String(v??'').replace(/"/g,'""')}"`).join(',')).join('\n');
    const blob=new Blob([csv],{type:'text/csv;charset=utf-8'});const url=URL.createObjectURL(blob);
    const a=document.createElement('a');a.href=url;a.download=`julienne-${report.toLowerCase().replace(/[^a-z0-9]+/g,'-')}.csv`;a.click();URL.revokeObjectURL(url);
  };

  const reportMovements = movements.filter(m=>{
    if(report==='Stock Receiving Ledger'&&m.movement_type!=='restock')return false;
    if(report==='Stock Adjustment Ledger'&&m.movement_type!=='adjustment')return false;
    if(report==='Stock Transfer Ledger'&&!['transfer_in','transfer_out'].includes(m.movement_type))return false;
    if(report==='Stock Loss and Expiry'&&!['adjustment'].includes(m.movement_type))return false;
    if(applied.categoryId!=='all'){
      const product=products.find(p=>p.id===m.product_id);
      if(product?.category_id!==applied.categoryId)return false;
    }
    if(applied.search&&!`${m.notes||''} ${m.supplier||''} ${m.reference_id||''}`.toLowerCase().includes(applied.search.toLowerCase()))return false;
    return true;
  });
  const ledgerPageEntries=ledgerEntries.slice((page-1)*pageSize,page*pageSize);
  const displayedEntries=ledgerPageEntries;
  const displayedMovements=reportMovements.slice((page-1)*pageSize,page*pageSize);
  const reportPageCount =
    report.includes('Stock')||report==='Product Ledger'||report==='Inventory Valuation'||report==='Stock Loss and Expiry'
      ? reportMovements.length
      : ['Daily Sales','Weekly Sales','Monthly Sales','Annual Sales','Customer and Refunds'].includes(report)
        ? filteredSales.length
        : ledgerEntries.length;
  const totalPages=Math.max(1,Math.ceil(reportPageCount/pageSize));

  const revenue=filteredSales.reduce((s,x)=>s+Number(x.total_amount),0);
  const cogs=filteredSales.reduce((s,x)=>s+Number(x.total_cost),0);
  const expensesTotal=filteredExpenses.reduce((s,x)=>s+Number(x.amount),0);
  const gross=revenue-cogs;
  const net=gross-expensesTotal;

  const selectedProduct = applied.productId==='all'?null:products.find(p=>p.id===applied.productId);
  const selectedProductMovements = selectedProduct
    ? movements.filter(m=>m.product_id===selectedProduct.id&&(applied.branchId==='all'||m.branch_id===applied.branchId))
    : [];
  const productQuantity = (types:string[]) => selectedProductMovements
    .filter(m=>types.includes(m.movement_type))
    .reduce((sum,m)=>sum+(Number(m.quantity_change)>0?Number(m.quantity_change):Math.abs(Number(m.quantity_change))),0);
  const productSold = selectedProductMovements
    .filter(m=>m.movement_type==='sale')
    .reduce((sum,m)=>sum+Math.abs(Number(m.quantity_change)),0);
  const productAdjusted = selectedProductMovements
    .filter(m=>m.movement_type==='adjustment')
    .reduce((sum,m)=>sum+Number(m.quantity_change),0);

  const setReportForCategory=(nextCategory:CategoryKey,nextReport:string)=>{setCategory(nextCategory);setReport(nextReport);};

  const ledgerDebitTotal = ledgerEntries.reduce((sum,entry)=>sum+(entry.lines||[]).reduce((lineSum,line)=>lineSum+Number(line.debit||0),0),0);
  const ledgerCreditTotal = ledgerEntries.reduce((sum,entry)=>sum+(entry.lines||[]).reduce((lineSum,line)=>lineSum+Number(line.credit||0),0),0);

  const activeFilterCount = [
    applied.period!==EMPTY_FILTERS.period,
    applied.branchId!=='all',
    applied.productId!=='all',
    applied.categoryId!=='all',
    applied.staffId!=='all',
    applied.paymentMethod!=='all',
    applied.movementType!=='all',
    Boolean(applied.search),
    Boolean(applied.supplier),
    Boolean(applied.accountCode),
    Boolean(applied.minAmount),
    Boolean(applied.maxAmount),
    applied.paymentStatus!=='all',
    applied.side!=='all',
  ].filter(Boolean).length;

  const branchRows = branches.map(branch=>{
    const rows=filteredSales.filter(s=>s.branch_id===branch.id);
    const amount=rows.reduce((sum,s)=>sum+Number(s.total_amount),0);
    const cost=rows.reduce((sum,s)=>sum+Number(s.total_cost),0);
    const branchExpenses=filteredExpenses.filter(expense=>expense.branch_id===branch.id);
    const expenseTotal=branchExpenses.reduce((sum,expense)=>sum+Number(expense.amount),0);
    return {branch,transactions:rows.length,revenue:amount,cost,gross:amount-cost,expenses:expenseTotal,net:amount-cost-expenseTotal};
  });
  const unassignedExpenses=filteredExpenses
    .filter(expense=>!expense.branch_id)
    .reduce((sum,expense)=>sum+Number(expense.amount),0);

  const productRows = products.map(product=>{
    const rows=filteredSales.flatMap(s=>(s.items||[]).filter(i=>i.product_id===product.id).map(i=>({sale:s,item:i})));
    const units=rows.reduce((sum,row)=>sum+Number(row.item.quantity||0),0);
    const revenue=rows.reduce((sum,row)=>sum+Number(row.item.subtotal||0),0);
    const cost=rows.reduce((sum,row)=>sum+Number(row.item.item_cost||0),0);
    return {product,units,revenue,cost,gross:revenue-cost};
  }).filter(row=>row.units>0);

  const categoryRows = categories.map(category=>{
    const productIds=new Set(products.filter(p=>p.category_id===category.id).map(p=>p.id));
    const rows=filteredSales.flatMap(s=>(s.items||[]).filter(i=>productIds.has(i.product_id)).map(i=>({item:i,sale:s})));
    const units=rows.reduce((sum,row)=>sum+Number(row.item.quantity||0),0);
    const revenue=rows.reduce((sum,row)=>sum+Number(row.item.subtotal||0),0);
    return {category,units,revenue};
  }).filter(row=>row.units>0);

  const staffRows = profiles.map(person=>{
    const rows=filteredSales.filter(s=>s.seller_id===person.id);
    return {person,transactions:rows.length,revenue:rows.reduce((sum,s)=>sum+Number(s.total_amount),0)};
  }).filter(row=>row.transactions>0);

  const paymentRows = ([
    ['cash','Cash'],['mtn_momo','MTN Mobile Money'],['airtel_money','Airtel Money'],['card','Bank / Card'],
  ] as const).map(([method,label])=>{
    const rows=filteredSales.filter(s=>s.payment_method===method);
    return {label,method,transactions:rows.length,revenue:rows.reduce((sum,s)=>sum+Number(s.total_amount),0)};
  }).filter(row=>row.transactions>0);

  const hasReportData = report==='Profit and Loss'||report==='Cash Flow'
    ? true
    : report==='Trial Balance'||report==='Balance Sheet'
      ? trial.accounts.length>0
      : report==='Chart of Accounts'
        ? accounts.length>0
        : report.includes('Stock')||report==='Product Ledger'||report==='Inventory Valuation'
          ? reportMovements.length>0
          : report.endsWith('Ledger')||report==='Journal Entries'
            ? ledgerEntries.length>0
            : report==='Branch Performance'
              ? branchRows.length>0
              : report==='Product Performance'
                ? productRows.length>0
                : report==='Category Performance'
                  ? categoryRows.length>0
                  : report==='Staff Sales Performance'
                    ? staffRows.length>0
                    : report==='Payment Methods'
                      ? paymentRows.length>0
                      : filteredSales.length>0;

  const renderDetailContent = () => {
    if (!detail) return null;
    const data = detail.data;
    const detailField = (label: string, value: React.ReactNode) => (
      <div key={label} className="rounded-lg bg-slate-50 p-3">
        <p className="text-[10px] font-bold uppercase tracking-wide text-slate-500">{label}</p>
        <div className="mt-1 break-words text-xs font-semibold text-slate-900">{value || '-'}</div>
      </div>
    );

    if (detail.kind === 'sale') {
      const rows = Array.isArray(data) ? data as Sale[] : [data as Sale];
      if (Array.isArray(data)) {
        return (
          <div className="mt-4">
            <p className="mb-3 text-xs text-slate-500">{rows.length} sale{rows.length===1?'':'s'} · Total {formatUGX(rows.reduce((sum,sale)=>sum+Number(sale.total_amount||0),0))}</p>
            <div className="overflow-x-auto rounded-xl border border-slate-200">
              <table className="w-full min-w-[560px] text-left text-xs">
                <thead className="bg-slate-50 text-[10px] uppercase text-slate-500"><tr><th className="px-3 py-2">Date</th><th className="px-3 py-2">Receipt</th><th className="px-3 py-2">Customer</th><th className="px-3 py-2">Branch</th><th className="px-3 py-2 text-right">Amount</th></tr></thead>
                <tbody>{rows.map(sale=><tr key={sale.id} className="border-t border-slate-100"><td className="px-3 py-2">{sale.created_at?.slice(0,10)||'-'}</td><td className="px-3 py-2 font-mono">{sale.receipt_number||'-'}</td><td className="px-3 py-2">{sale.customer_name||sale.seller_name||'-'}</td><td className="px-3 py-2">{branches.find(branch=>branch.id===sale.branch_id)?.name||sale.branch_name||'-'}</td><td className="px-3 py-2 text-right font-mono font-bold">{formatUGX(sale.total_amount||0)}</td></tr>)}</tbody>
              </table>
            </div>
          </div>
        );
      }

      const sale = rows[0];
      if (!sale) return <p className="mt-4 text-sm text-slate-500">No sale details available.</p>;
      return (
        <div className="mt-4 space-y-4">
          <div className="grid gap-2 sm:grid-cols-2">
            {detailField('Receipt', sale.receipt_number)}
            {detailField('Date', sale.created_at?.slice(0,10))}
            {detailField('Customer', sale.customer_name)}
            {detailField('Staff', sale.seller_name)}
            {detailField('Branch', branches.find(branch=>branch.id===sale.branch_id)?.name||sale.branch_name)}
            {detailField('Payment', sale.payment_method?.replace(/_/g,' '))}
            {detailField('Payment reference', sale.payment_reference)}
            {detailField('Tendered / change', sale.amount_tendered===undefined?'-':`${formatUGX(sale.amount_tendered)} / ${formatUGX(sale.change_returned||0)}`)}
          </div>
          {sale.items?.length ? <div className="overflow-x-auto rounded-xl border border-slate-200">
            <table className="w-full min-w-[480px] text-left text-xs">
              <thead className="bg-slate-50 text-[10px] uppercase text-slate-500"><tr><th className="px-3 py-2">Item</th><th className="px-3 py-2 text-right">Qty</th><th className="px-3 py-2 text-right">Unit price</th><th className="px-3 py-2 text-right">Subtotal</th></tr></thead>
              <tbody>{sale.items.map(item=><tr key={item.id} className="border-t border-slate-100"><td className="px-3 py-2 font-semibold">{item.product_name||item.product?.name||item.product_id}</td><td className="px-3 py-2 text-right">{formatNumber(item.quantity)}</td><td className="px-3 py-2 text-right font-mono">{formatUGX(item.unit_selling_price)}</td><td className="px-3 py-2 text-right font-mono font-bold">{formatUGX(item.subtotal)}</td></tr>)}</tbody>
            </table>
          </div> : null}
          <div className="flex flex-wrap justify-end gap-x-6 gap-y-2 border-t pt-3 text-xs">
            <span className="text-slate-500">Cost <strong className="ml-1 text-slate-900">{formatUGX(sale.total_cost||0)}</strong></span>
            <span className="text-slate-500">Gross profit <strong className="ml-1 text-slate-900">{formatUGX(sale.gross_profit??(Number(sale.total_amount)-Number(sale.total_cost)))}</strong></span>
            <span className="text-slate-500">Total <strong className="ml-1 text-base text-slate-900">{formatUGX(sale.total_amount)}</strong></span>
          </div>
          {sale.notes&&<p className="rounded-lg bg-amber-50 p-3 text-xs text-amber-900">{sale.notes}</p>}
        </div>
      );
    }

    if (detail.kind === 'expense') {
      const rows = Array.isArray(data) ? data as Expense[] : [data as Expense];
      if (Array.isArray(data)) {
        return (
          <div className="mt-4">
            <p className="mb-3 text-xs text-slate-500">{rows.length} expense{rows.length===1?'':'s'} · Total {formatUGX(rows.reduce((sum,expense)=>sum+Number(expense.amount||0),0))}</p>
            <div className="overflow-x-auto rounded-xl border border-slate-200">
              <table className="w-full min-w-[480px] text-left text-xs">
                <thead className="bg-slate-50 text-[10px] uppercase text-slate-500"><tr><th className="px-3 py-2">Date</th><th className="px-3 py-2">Category</th><th className="px-3 py-2">Description</th><th className="px-3 py-2">Receipt</th><th className="px-3 py-2 text-right">Amount</th></tr></thead>
                <tbody>{rows.map(expense=><tr key={expense.id} className="border-t border-slate-100"><td className="px-3 py-2">{expense.date}</td><td className="px-3 py-2 capitalize">{expense.category?.replace(/_/g,' ')}</td><td className="px-3 py-2">{expense.description}</td><td className="px-3 py-2 font-mono">{expense.receipt_number||'-'}</td><td className="px-3 py-2 text-right font-mono font-bold">{formatUGX(expense.amount)}</td></tr>)}</tbody>
              </table>
            </div>
          </div>
        );
      }
      const expense = rows[0];
      if (!expense) return <p className="mt-4 text-sm text-slate-500">No expense details available.</p>;
      return <div className="mt-4 grid gap-2 sm:grid-cols-2">
        {detailField('Date', expense.date)}
        {detailField('Category', expense.category?.replace(/_/g,' '))}
        {detailField('Branch', branches.find(branch=>branch.id===expense.branch_id)?.name||expense.branch_name)}
        {detailField('Receipt', expense.receipt_number)}
        {detailField('Recorded by', expense.recorded_by_name)}
        {detailField('Amount', formatUGX(expense.amount))}
        <div className="rounded-lg bg-slate-50 p-3 sm:col-span-2"><p className="text-[10px] font-bold uppercase tracking-wide text-slate-500">Description</p><p className="mt-1 text-xs font-semibold text-slate-900">{expense.description}</p></div>
      </div>;
    }

    if (detail.kind === 'movement') {
      const movement = data?.movement || data;
      const receipt = data?.receipt;
      return <div className="mt-4 space-y-4">
        <div className="grid gap-2 sm:grid-cols-2">
          {detailField('Product', products.find(product=>product.id===movement.product_id)?.name||movement.product_name||movement.product_id)}
          {detailField('Movement type', movement.movement_type?.replace(/_/g,' '))}
          {detailField('Effective date', movement.effective_date||movement.created_at?.slice(0,10))}
          {detailField('Branch', branches.find(branch=>branch.id===movement.branch_id)?.name||movement.branch_name)}
          {detailField('Quantity change', formatNumber(movement.quantity_change||0))}
          {detailField('Stock before / after', `${formatNumber(movement.previous_stock||0)} / ${formatNumber(movement.new_stock||0)}`)}
          {detailField('Reference', movement.reference_id)}
          {detailField('Supplier', movement.supplier)}
          {detailField('Recorded by', movement.recorded_by_name||movement.recorded_by)}
          {detailField('Payment status', movement.payment_status?.replace(/_/g,' '))}
          {detailField('Invoice', movement.supplier_invoice_number)}
          {detailField('Purchase value', movement.total_purchase_cost===undefined?'-':formatUGX(movement.total_purchase_cost))}
        </div>
        {movement.notes&&<p className="rounded-lg bg-amber-50 p-3 text-xs text-amber-900">{movement.notes}</p>}
        {receipt&&<div className="rounded-xl border border-slate-200 p-3 text-xs"><h3 className="font-extrabold">Goods receipt</h3><div className="mt-2 grid gap-2 sm:grid-cols-2"><span>Supplier: <strong>{receipt.supplier_name||receipt.supplier||'-'}</strong></span><span>Invoice: <strong>{receipt.supplier_invoice_number||'-'}</strong></span><span>Payment: <strong>{receipt.payment_method||'-'}</strong></span><span>Outstanding: <strong>{receipt.outstanding_balance===undefined?'-':formatUGX(receipt.outstanding_balance)}</strong></span></div></div>}
      </div>;
    }

    const entry = data?.entry;
    const line = data?.line;
    const account = data?.account;
    if (entry) {
      return <div className="mt-4 space-y-4">
        <div className="grid gap-2 sm:grid-cols-2">
          {detailField('Journal number', entry.journal_number)}
          {detailField('Reference', entry.transaction_reference)}
          {detailField('Effective date', entry.effective_date)}
          {detailField('Branch', branches.find(branch=>branch.id===entry.branch_id)?.name||'Consolidated')}
          {detailField('Source', entry.source_type?.replace(/_/g,' '))}
          {detailField('Status', entry.status)}
          {detailField('Description', line?.description||entry.description)}
          {detailField('Recorded by', entry.recorded_by)}
        </div>
        {line&&<div className="grid gap-2 rounded-xl border border-slate-200 p-3 sm:grid-cols-3">
          <div className="sm:col-span-3 text-xs font-extrabold">{line.account?.code} · {line.account?.name}</div>
          {detailField('Debit', formatUGX(line.debit||0))}
          {detailField('Credit', formatUGX(line.credit||0))}
        </div>}
      </div>;
    }
    if (account) {
      return <div className="mt-4 grid gap-2 sm:grid-cols-2">
        {detailField('Account code', account.code)}
        {detailField('Classification', account.account_category?.replace(/_/g,' '))}
        {detailField('Opening balance', formatUGX(account.opening_balance||0))}
        {detailField('Debit balance', formatUGX(data.debit||0))}
        {detailField('Credit balance', formatUGX(data.credit||0))}
        {detailField('Closing balance', formatUGX(data.balance||0))}
      </div>;
    }
    return <p className="mt-4 text-sm text-slate-500">No additional detail is available for this report row.</p>;
  };

  return (
    <div className="space-y-5 print:bg-white print:p-0">
      <header className="flex flex-wrap items-center justify-between gap-3 print:mb-4">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-amber-700">Julienne Snack Shop</p>
          <h1 className="text-xl font-extrabold text-slate-900">{report}</h1>
          <p className="mt-1 text-xs text-slate-500">Professional reporting centre · Uganda Shillings (UGX) · {activeFilterCount} active filter{activeFilterCount===1?'':'s'}</p>
        </div>
        <div className="flex flex-wrap gap-2 print:hidden">
          <button onClick={load} disabled={loading} className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-bold disabled:cursor-wait disabled:opacity-60"><RefreshCw className={`h-4 w-4 ${loading?'animate-spin':''}`}/>{loading?'Refreshing…':'Refresh'}</button>
          <button onClick={exportCsv} className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-bold"><Download className="h-4 w-4"/>CSV</button>
          <button onClick={exportFilteredPnL} className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-bold"><Download className="h-4 w-4"/>P&amp;L CSV</button>
          <button onClick={exportFilteredSales} className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-bold"><Download className="h-4 w-4"/>Sales CSV</button>
          <button onClick={()=>exportInventoryToCsv(products,inventory,branches)} className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-bold"><Download className="h-4 w-4"/>Inventory CSV</button>
          <button onClick={()=>window.print()} className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-3 py-2 text-xs font-bold text-white"><Printer className="h-4 w-4"/>Print / Save PDF</button>
        </div>
      </header>

      <nav className="grid grid-cols-2 gap-2 rounded-2xl border border-slate-200 bg-white p-2 lg:grid-cols-4 print:hidden">
        {([
          ['financial','Financial Ledgers',Landmark],
          ['inventory','Inventory Ledgers',Package],
          ['business','Business Reports',ShoppingBag],
          ['statements','Financial Statements',FileBarChart],
        ] as const).map(([key,label,Icon])=><button key={key} onClick={()=>{setCategory(key);setReport(CATEGORY_REPORTS[key][0]);}} className={`flex items-center gap-2 rounded-xl px-3 py-2.5 text-xs font-bold ${category===key?'bg-slate-900 text-white':'text-slate-600 hover:bg-slate-100'}`}><Icon className="h-4 w-4"/>{label}</button>)}
      </nav>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[220px_minmax(0,1fr)]">
        <aside className="rounded-2xl border border-slate-200 bg-white p-2 print:hidden">
          {CATEGORY_REPORTS[category].map(name=><button key={name} onClick={()=>setReport(name)} className={`mb-1 w-full rounded-xl px-3 py-2.5 text-left text-xs font-bold ${report===name?'bg-amber-400 text-slate-950':'text-slate-600 hover:bg-slate-100'}`}>{name}</button>)}
        </aside>

        <main className="min-w-0 space-y-4">
          <section className="rounded-2xl border border-slate-200 bg-white p-3 print:hidden">
            <div className="mb-3 flex items-center justify-between"><div className="flex items-center gap-2 text-xs font-extrabold"><Filter className="h-4 w-4"/>Advanced filters{activeFilterCount>0&&<span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] text-amber-900">{activeFilterCount} active</span>}</div><button onClick={clearFilters} className="text-xs font-bold text-slate-500 hover:text-slate-900">Clear filters</button></div>
            <div className="grid grid-cols-2 gap-2 md:grid-cols-3 xl:grid-cols-5">
              <label className="text-[10px] font-bold text-slate-600">Reporting period<select value={draft.period} onChange={e=>setDraft({...draft,period:e.target.value as PeriodKey})} className="mt-1 min-h-10 w-full rounded-lg border border-slate-300 px-2 text-xs text-slate-900"><option value="today">Today</option><option value="yesterday">Yesterday</option><option value="week">This Week</option><option value="last_week">Last Week</option><option value="month">This Month</option><option value="last_month">Last Month</option><option value="quarter">This Quarter</option><option value="last_quarter">Last Quarter</option><option value="year">This Year</option><option value="last_year">Last Year</option><option value="custom">Custom Date Range</option><option value="all">All Time</option></select></label>
              {draft.period==='custom'&&<><label className="text-[10px] font-bold text-slate-600">Start date<input type="date" value={draft.startDate} onChange={e=>setDraft({...draft,startDate:e.target.value})} className="mt-1 min-h-10 w-full rounded-lg border border-slate-300 px-2 text-xs"/></label><label className="text-[10px] font-bold text-slate-600">End date<input type="date" value={draft.endDate} onChange={e=>setDraft({...draft,endDate:e.target.value})} className="mt-1 min-h-10 w-full rounded-lg border border-slate-300 px-2 text-xs"/></label></>}
              <label className="text-[10px] font-bold text-slate-600">Branch<select value={draft.branchId} onChange={e=>setDraft({...draft,branchId:e.target.value})} className="mt-1 min-h-10 w-full rounded-lg border border-slate-300 px-2 text-xs"><option value="all">All branches</option>{branches.map(b=><option key={b.id} value={b.id}>{b.name}</option>)}</select></label>
              <label className="text-[10px] font-bold text-slate-600">Product<select value={draft.productId} onChange={e=>setDraft({...draft,productId:e.target.value})} className="mt-1 min-h-10 w-full rounded-lg border border-slate-300 px-2 text-xs"><option value="all">All products</option>{products.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
              <label className="text-[10px] font-bold text-slate-600">Category<select value={draft.categoryId} onChange={e=>setDraft({...draft,categoryId:e.target.value})} className="mt-1 min-h-10 w-full rounded-lg border border-slate-300 px-2 text-xs"><option value="all">All categories</option>{categories.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
              <label className="text-[10px] font-bold text-slate-600">Staff<select value={draft.staffId} onChange={e=>setDraft({...draft,staffId:e.target.value})} className="mt-1 min-h-10 w-full rounded-lg border border-slate-300 px-2 text-xs"><option value="all">All staff</option>{profiles.filter(p=>p.role==='seller'||p.role==='admin').map(p=><option key={p.id} value={p.id}>{p.full_name}</option>)}</select></label>
              <label className="text-[10px] font-bold text-slate-600">Payment<select value={draft.paymentMethod} onChange={e=>setDraft({...draft,paymentMethod:e.target.value})} className="mt-1 min-h-10 w-full rounded-lg border border-slate-300 px-2 text-xs"><option value="all">All methods</option><option value="cash">Cash</option><option value="mtn_momo">MTN Mobile Money</option><option value="airtel_money">Airtel Money</option><option value="card">Bank / Card</option></select></label>
              <label className="text-[10px] font-bold text-slate-600">Movement<select value={draft.movementType} onChange={e=>setDraft({...draft,movementType:e.target.value})} className="mt-1 min-h-10 w-full rounded-lg border border-slate-300 px-2 text-xs"><option value="all">All movements</option><option value="restock">Stock received</option><option value="sale">Stock sold</option><option value="adjustment">Adjusted</option><option value="transfer_in">Transfer in</option><option value="transfer_out">Transfer out</option></select></label>
              <label className="text-[10px] font-bold text-slate-600">Minimum amount<input type="number" min="0" value={draft.minAmount} onChange={e=>setDraft({...draft,minAmount:e.target.value})} className="mt-1 min-h-10 w-full rounded-lg border border-slate-300 px-2 text-xs"/></label>
              <label className="text-[10px] font-bold text-slate-600">Maximum amount<input type="number" min="0" value={draft.maxAmount} onChange={e=>setDraft({...draft,maxAmount:e.target.value})} className="mt-1 min-h-10 w-full rounded-lg border border-slate-300 px-2 text-xs"/></label>
              <label className="text-[10px] font-bold text-slate-600">Payment status<select value={draft.paymentStatus} onChange={e=>setDraft({...draft,paymentStatus:e.target.value})} className="mt-1 min-h-10 w-full rounded-lg border border-slate-300 px-2 text-xs"><option value="all">All statuses</option><option value="paid">Paid</option><option value="partially_paid">Partially paid</option><option value="unpaid">Unpaid</option></select></label>
              <label className="text-[10px] font-bold text-slate-600">Account code<input value={draft.accountCode} onChange={e=>setDraft({...draft,accountCode:e.target.value})} className="mt-1 min-h-10 w-full rounded-lg border border-slate-300 px-2 text-xs" placeholder="e.g. 1000"/></label>
              <label className="text-[10px] font-bold text-slate-600">Supplier<input value={draft.supplier} onChange={e=>setDraft({...draft,supplier:e.target.value})} className="mt-1 min-h-10 w-full rounded-lg border border-slate-300 px-2 text-xs" placeholder="Supplier name"/></label>
              <label className="text-[10px] font-bold text-slate-600">Debit / credit<select value={draft.side} onChange={e=>setDraft({...draft,side:e.target.value as Filters['side']})} className="mt-1 min-h-10 w-full rounded-lg border border-slate-300 px-2 text-xs"><option value="all">All sides</option><option value="debit">Debit only</option><option value="credit">Credit only</option></select></label>
              <label className="text-[10px] font-bold text-slate-600 col-span-2">Search / reference / voucher<div className="relative mt-1"><Search className="absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400"/><input value={draft.search} onChange={e=>setDraft({...draft,search:e.target.value})} className="min-h-10 w-full rounded-lg border border-slate-300 pl-8 pr-2 text-xs" placeholder="Keyword, SKU or reference"/></div></label>
              <div className="col-span-2 flex items-end gap-2 xl:col-span-1"><button onClick={applyFilters} className="min-h-10 flex-1 rounded-lg bg-slate-900 px-3 text-xs font-bold text-white">Apply Filters</button><button onClick={savePreset} className="min-h-10 rounded-lg border border-slate-300 px-3 text-xs font-bold">Save preset</button></div>
            </div>
            {savedPresets.length>0&&<div className="mt-3 flex flex-wrap gap-2">{savedPresets.map((preset,i)=><button key={i} onClick={()=>{setDraft(preset);setApplied(preset);}} className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-[10px] font-bold">Preset {i+1}</button>)}</div>}
          </section>

          <section className="rounded-2xl border border-slate-200 bg-white print:border-0 print:shadow-none">
            <div className="border-b border-slate-200 px-5 py-4 print:border-slate-400">
              <div className="flex flex-wrap justify-between gap-3"><div><h2 className="text-sm font-extrabold text-slate-900">{report}</h2><p className="mt-1 text-[11px] text-slate-500">Period: {range.start||'Beginning'} to {range.end||'All time'} · Currency: UGX · Branch: {applied.branchId==='all'?'All branches':branches.find(b=>b.id===applied.branchId)?.name}</p></div><div className="text-right text-[10px] text-slate-500">Generated: {formatDateTime(new Date().toISOString())}<br/>Records: {entries.length+movements.length+filteredSales.length+filteredExpenses.length}</div></div>
            </div>

            {loadError&&<div role="alert" className="m-4 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800"><strong>Could not load report data.</strong> {loadError} <button onClick={load} className="ml-1 font-bold underline">Try again</button></div>}
            {loading&&<p role="status" className="px-5 py-3 text-xs font-semibold text-slate-500">Loading report data…</p>}
            {!loading&&!loadError&&!hasReportData&&<p className="m-4 rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm text-slate-600">No records match this report and its current filters. Try a wider date range or clear filters.</p>}

            {report==='Profit and Loss'&&<div className="p-5">
              <div className="space-y-2 text-sm">{[['Net Sales',revenue],['Cost of Goods Sold',-cogs],['Gross Profit',gross],['Operating Expenses',-expensesTotal],['Net Profit / (Loss)',net]].map(([label,value])=><div key={String(label)} className="flex justify-between border-b border-slate-100 py-3"><button onClick={()=>setDetail({title:`${label} transactions`,kind:label==='Operating Expenses'?'expense':'sale',data:label==='Operating Expenses'?filteredExpenses:filteredSales})} className="font-bold hover:underline">{label}</button><span className="font-mono font-extrabold">{formatUGX(Number(value))}</span></div>)}</div>
              <div className="mt-6 overflow-x-auto">
                <h3 className="mb-2 text-xs font-extrabold uppercase tracking-wide text-slate-600">Branch Profit Breakdown</h3>
                <table className="w-full min-w-[700px] text-xs">
                  <thead className="bg-slate-50 text-[10px] uppercase text-slate-500"><tr><th className="px-3 py-2 text-left">Branch</th><th className="px-3 py-2 text-right">Transactions</th><th className="px-3 py-2 text-right">Revenue</th><th className="px-3 py-2 text-right">COGS</th><th className="px-3 py-2 text-right">Gross Profit</th><th className="px-3 py-2 text-right">Expenses</th><th className="px-3 py-2 text-right">Net Profit</th></tr></thead>
                  <tbody>{branchRows.map(row=><tr key={row.branch.id} className="border-t border-slate-100"><td className="px-3 py-2 font-bold">{row.branch.name}</td><td className="px-3 py-2 text-right">{formatNumber(row.transactions)}</td><td className="px-3 py-2 text-right font-mono">{formatUGX(row.revenue)}</td><td className="px-3 py-2 text-right font-mono">{formatUGX(row.cost)}</td><td className="px-3 py-2 text-right font-mono">{formatUGX(row.gross)}</td><td className="px-3 py-2 text-right font-mono">{formatUGX(row.expenses)}</td><td className="px-3 py-2 text-right font-mono font-bold">{formatUGX(row.net)}</td></tr>)}</tbody>
                  <tfoot><tr className="border-t-2 border-slate-300 font-bold"><td className="px-3 py-2" colSpan={5}>Central / unassigned expenses</td><td className="px-3 py-2 text-right font-mono">{formatUGX(unassignedExpenses)}</td><td className="px-3 py-2 text-right font-mono">{formatUGX(-unassignedExpenses)}</td></tr></tfoot>
                </table>
              </div>
            </div>}

            {report==='Trial Balance'&&<div><div className="grid grid-cols-4 border-b bg-slate-50 px-4 py-3 text-[10px] font-bold uppercase text-slate-500"><span>Code</span><span>Account</span><span className="text-right">Debit</span><span className="text-right">Credit</span></div>{trial.accounts.map((row:any)=><button key={row.account.id} onClick={()=>setDetail({title:`${row.account.name} account summary`,kind:'journal',data:{account:row.account,debit:row.debit,credit:row.credit,balance:row.balance}})} className="grid w-full grid-cols-4 border-b border-slate-100 px-4 py-2.5 text-left text-xs hover:bg-slate-50"><span className="font-mono">{row.account.code}</span><span>{row.account.name}</span><span className="text-right font-mono">{row.debit?formatUGX(row.debit):'-'}</span><span className="text-right font-mono">{row.credit?formatUGX(row.credit):'-'}</span></button>)}<div className="grid grid-cols-4 px-4 py-3 text-xs font-black"><span/><span>Totals</span><span className="text-right">{formatUGX(trial.totalDebits)}</span><span className="text-right">{formatUGX(trial.totalCredits)}</span></div><div className={`border-t px-4 py-2 text-xs font-bold ${trial.difference===0?'text-emerald-700':'text-rose-700'}`}>Difference {formatUGX(trial.difference)} · {trial.difference===0?'Balanced':'Out of balance'}</div></div>}

            {report==='Chart of Accounts'&&<div><div className="grid grid-cols-4 border-b bg-slate-50 px-4 py-3 text-[10px] font-bold uppercase text-slate-500"><span>Code</span><span>Account</span><span>Classification</span><span>Status</span></div>{accounts.map(a=><div key={a.id} className="grid grid-cols-4 border-b px-4 py-2.5 text-xs"><span className="font-mono">{a.code}</span><span className="font-bold">{a.name}</span><span>{a.account_category}</span><span>{a.is_active?'Active':'Inactive'}</span></div>)}</div>}

            {report==='Balance Sheet'&&<div className="grid gap-4 p-5 md:grid-cols-2">
              <div><h3 className="border-b pb-2 text-xs font-extrabold uppercase text-slate-600">Assets</h3>{trial.accounts.filter((r:any)=>r.account.account_category==='asset').map((r:any)=><div key={r.account.id} className="flex justify-between border-b border-slate-100 py-2.5 text-xs"><span>{r.account.name}</span><span className="font-mono font-bold">{formatUGX(r.balance)}</span></div>)}</div>
              <div><h3 className="border-b pb-2 text-xs font-extrabold uppercase text-slate-600">Liabilities & Equity</h3>{trial.accounts.filter((r:any)=>['liability','equity'].includes(r.account.account_category)).map((r:any)=><div key={r.account.id} className="flex justify-between border-b border-slate-100 py-2.5 text-xs"><span>{r.account.name}</span><span className="font-mono font-bold">{formatUGX(-r.balance)}</span></div>)}</div>
              <div className="md:col-span-2 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs"><strong>Balance check:</strong> assets and liabilities plus equity must reconcile. This view is derived from posted journal entries and opening balances.</div>
            </div>}

            {report==='Cash Flow'&&<div className="p-5">
              <div className="grid gap-3 sm:grid-cols-3">
                <div className="rounded-xl border border-slate-200 p-4"><p className="text-[10px] font-bold uppercase text-slate-500">Operating inflows</p><p className="mt-2 text-lg font-black">{formatUGX(filteredSales.filter(s=>s.payment_method==='cash').reduce((sum,s)=>sum+Number(s.total_amount),0))}</p></div>
                <div className="rounded-xl border border-slate-200 p-4"><p className="text-[10px] font-bold uppercase text-slate-500">Operating outflows</p><p className="mt-2 text-lg font-black">{formatUGX(expensesTotal)}</p></div>
                <div className="rounded-xl border border-slate-200 p-4"><p className="text-[10px] font-bold uppercase text-slate-500">Net operating cash</p><p className="mt-2 text-lg font-black">{formatUGX(filteredSales.filter(s=>s.payment_method==='cash').reduce((sum,s)=>sum+Number(s.total_amount),0)-expensesTotal)}</p></div>
              </div>
              <div className="mt-4 text-xs text-slate-600">Cash receipts are separated from mobile money, bank/card, credit and non-cash accounting entries. Purchase payments and outstanding supplier payables are included only where posted stock receipt journals exist.</div>
            </div>}

            {(report==='General Ledger'||report.endsWith('Ledger')||report==='Journal Entries'||report==='Cash Ledger'||report==='Bank Ledger'||report==='Mobile Money Ledger'||report==='Sales Revenue Ledger'||report==='Expenses Ledger'||report==='Accounts Payable Ledger'||report==='Supplier Ledger'||report==='Inventory Asset Ledger')&&<div>
              <div className="grid grid-cols-2 gap-2 border-b border-slate-200 p-4 sm:grid-cols-4">
                <div className="rounded-xl bg-slate-50 p-3"><p className="text-[10px] font-bold uppercase text-slate-500">Opening Balance</p><p className="mt-1 text-sm font-black">{formatUGX(0)}</p></div>
                <div className="rounded-xl bg-slate-50 p-3"><p className="text-[10px] font-bold uppercase text-slate-500">Total Debits</p><p className="mt-1 text-sm font-black">{formatUGX(ledgerDebitTotal)}</p></div>
                <div className="rounded-xl bg-slate-50 p-3"><p className="text-[10px] font-bold uppercase text-slate-500">Total Credits</p><p className="mt-1 text-sm font-black">{formatUGX(ledgerCreditTotal)}</p></div>
                <div className="rounded-xl bg-amber-50 p-3"><p className="text-[10px] font-bold uppercase text-amber-800">Closing Balance</p><p className="mt-1 text-sm font-black">{formatUGX(ledgerDebitTotal-ledgerCreditTotal)}</p></div>
              </div>
              <div className="overflow-x-auto"><table className="w-full min-w-[900px] text-left text-xs"><thead className="bg-slate-50 text-[10px] uppercase text-slate-500"><tr><th className="px-4 py-3">Date</th><th className="px-3 py-3">Voucher / Reference</th><th className="px-3 py-3">Particulars</th><th className="px-3 py-3">Account</th><th className="px-3 py-3 text-right">Debit</th><th className="px-3 py-3 text-right">Credit</th><th className="px-3 py-3">Branch</th></tr></thead><tbody>{displayedEntries.flatMap((e:any)=>(e.lines||[]).filter((l:any)=>{
              if(applied.side==='debit'&&Number(l.debit)<=0)return false;if(applied.side==='credit'&&Number(l.credit)<=0)return false;
              if(applied.search&&!`${l.description||''} ${l.account?.name||''} ${e.journal_number} ${e.transaction_reference}`.toLowerCase().includes(applied.search.toLowerCase()))return false;
              return true;
            }).map((l:any)=>({e,l}))).map(({e,l}:any,i:number)=><tr key={l.id||i} onClick={()=>setDetail({title:`Journal ${e.journal_number}`,kind:'journal',data:{entry:e,line:l}})} className="cursor-pointer border-t border-slate-100 odd:bg-white even:bg-slate-50/40 hover:bg-amber-50"><td className="px-4 py-2.5 font-mono">{e.effective_date}<div className="text-[9px] text-slate-400">Entered {formatDateTime(e.created_at)}</div></td><td className="px-3 py-2.5"><span className="font-mono font-bold">{e.journal_number}</span><div className="text-[10px] text-slate-500">{e.transaction_reference}</div></td><td className="px-3 py-2.5">{l.description||e.description}</td><td className="px-3 py-2.5"><span className="font-mono text-[10px]">{l.account?.code}</span> {l.account?.name}</td><td className="px-3 py-2.5 text-right font-mono">{Number(l.debit)?formatUGX(l.debit):'-'}</td><td className="px-3 py-2.5 text-right font-mono">{Number(l.credit)?formatUGX(l.credit):'-'}</td><td className="px-3 py-2.5">{branches.find(b=>b.id===e.branch_id)?.name||'Consolidated'}</td></tr>)}</tbody></table></div></div>}

            {(report==='Product Ledger'||report==='Stock Movement Ledger'||report==='Stock Receiving Ledger'||report==='Stock Adjustment Ledger'||report==='Stock Transfer Ledger'||report==='Inventory Valuation'||report==='Stock Loss and Expiry')&&<div>
              {report==='Product Ledger'&&selectedProduct&&<div className="grid grid-cols-2 gap-2 border-b border-slate-200 p-4 sm:grid-cols-4">
                <div><p className="text-[10px] font-bold uppercase text-slate-500">Product</p><p className="mt-1 text-sm font-black">{selectedProduct.name}</p><p className="font-mono text-[10px] text-slate-500">{selectedProduct.sku}</p></div>
                <div><p className="text-[10px] font-bold uppercase text-slate-500">Purchase / Selling</p><p className="mt-1 text-xs font-bold">{formatUGX(selectedProduct.buying_price)} / {formatUGX(selectedProduct.selling_price)}</p></div>
                <div><p className="text-[10px] font-bold uppercase text-slate-500">Opening / Closing Qty</p><p className="mt-1 text-xs font-bold">{formatNumber(openingMovementQuantity(selectedProduct.id,applied.branchId))} / {formatNumber(applied.branchId==='all'?inventory.filter(i=>i.product_id===selectedProduct.id).reduce((s,i)=>s+i.current_stock,0):inventory.find(i=>i.product_id===selectedProduct.id&&i.branch_id===applied.branchId)?.current_stock||0)}</p></div>
                <div><p className="text-[10px] font-bold uppercase text-slate-500">Received / Sold / Adjusted</p><p className="mt-1 text-xs font-bold">{formatNumber(productQuantity(['restock','transfer_in']))} / {formatNumber(productSold)} / {formatNumber(productAdjusted)}</p></div>
              </div>}
              <div className="overflow-x-auto">
                <table className="w-full min-w-[980px] text-left text-xs">
                  <thead className="bg-slate-50 text-[10px] uppercase text-slate-500">
                    <tr>
                      <th className="px-4 py-3">Date / Entered</th>
                      <th className="px-3 py-3">Product</th>
                      <th className="px-3 py-3">Particulars</th>
                      <th className="px-3 py-3">Type / Ref</th>
                      <th className="px-3 py-3 text-right">Qty In</th>
                      <th className="px-3 py-3 text-right">Qty Out</th>
                      <th className="px-3 py-3 text-right">Running Qty</th>
                      <th className="px-3 py-3">Branch</th>
                    </tr>
                  </thead>
                  <tbody>
                    {displayedMovements.map((m,i)=>{
                      const receipt=receipts.find(r=>r.movement_id===m.id);
                      return (
                        <tr key={m.id||i} onClick={()=>setDetail({title:'Stock movement details',kind:'movement',data:receipt?{movement:m,receipt}:m})} className="cursor-pointer border-t border-slate-100 odd:bg-white even:bg-slate-50/40 hover:bg-amber-50">
                          <td className="px-4 py-2.5 font-mono">{m.effective_date||m.created_at.slice(0,10)}<div className="text-[9px] text-slate-400">Entered {formatDateTime(m.created_at)}</div></td>
                          <td className="px-3 py-2.5 font-bold">{products.find(p=>p.id===m.product_id)?.name||m.product_id}</td>
                          <td className="px-3 py-2.5">{m.notes||'Stock transaction'}{m.supplier&&<div className="text-[10px] text-slate-500">Supplier: {m.supplier}</div>}</td>
                          <td className="px-3 py-2.5"><span className="font-bold">{m.movement_type}</span><div className="font-mono text-[10px] text-slate-500">{m.reference_id||m.id}</div></td>
                          <td className="px-3 py-2.5 text-right font-mono">{Number(m.quantity_change)>0?formatNumber(m.quantity_change):'-'}</td>
                          <td className="px-3 py-2.5 text-right font-mono">{Number(m.quantity_change)<0?formatNumber(Math.abs(m.quantity_change)):'-'}</td>
                          <td className="px-3 py-2.5 text-right font-mono">{formatNumber(m.new_stock)}</td>
                          <td className="px-3 py-2.5">{branches.find(b=>b.id===m.branch_id)?.name||m.branch_id}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>}

            {!['Profit and Loss','Trial Balance','Chart of Accounts','Balance Sheet','Cash Flow','General Ledger','Journal Entries'].includes(report)&&!report.endsWith('Ledger')&&!report.includes('Stock')&&<div className="p-5">
              <div className="grid gap-3 sm:grid-cols-3">
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-4"><p className="text-[10px] font-bold uppercase text-slate-500">Sales revenue</p><p className="mt-1 text-lg font-black">{formatUGX(revenue)}</p></div>
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-4"><p className="text-[10px] font-bold uppercase text-slate-500">Sales transactions</p><p className="mt-1 text-lg font-black">{formatNumber(filteredSales.length)}</p></div>
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-4"><p className="text-[10px] font-bold uppercase text-slate-500">Gross profit</p><p className="mt-1 text-lg font-black">{formatUGX(gross)}</p></div>
              </div>
              {report==='Branch Performance'&&<div className="mt-5 overflow-x-auto"><table className="w-full text-xs"><thead className="bg-slate-50 text-[10px] uppercase text-slate-500"><tr><th className="px-3 py-3 text-left">Branch</th><th className="px-3 py-3 text-right">Transactions</th><th className="px-3 py-3 text-right">Revenue</th><th className="px-3 py-3 text-right">Cost</th><th className="px-3 py-3 text-right">Gross Profit</th></tr></thead><tbody>{branchRows.map(row=><tr key={row.branch.id} className="border-t"><td className="px-3 py-3 font-bold">{row.branch.name}</td><td className="px-3 py-3 text-right">{formatNumber(row.transactions)}</td><td className="px-3 py-3 text-right font-mono">{formatUGX(row.revenue)}</td><td className="px-3 py-3 text-right font-mono">{formatUGX(row.cost)}</td><td className="px-3 py-3 text-right font-mono font-bold">{formatUGX(row.gross)}</td></tr>)}</tbody></table></div>}
              {report==='Product Performance'&&<div className="mt-5 overflow-x-auto"><table className="w-full text-xs"><thead className="bg-slate-50 text-[10px] uppercase text-slate-500"><tr><th className="px-3 py-3 text-left">Product</th><th className="px-3 py-3 text-left">SKU</th><th className="px-3 py-3 text-right">Units Sold</th><th className="px-3 py-3 text-right">Revenue</th><th className="px-3 py-3 text-right">Gross Profit</th></tr></thead><tbody>{productRows.map(row=><tr key={row.product.id} onClick={()=>setDetail({title:`${row.product.name} sales`,kind:'sale',data:filteredSales.filter(s=>(s.items||[]).some(i=>i.product_id===row.product.id))})} className="cursor-pointer border-t hover:bg-amber-50"><td className="px-3 py-3 font-bold">{row.product.name}</td><td className="px-3 py-3 font-mono">{row.product.sku}</td><td className="px-3 py-3 text-right">{formatNumber(row.units)}</td><td className="px-3 py-3 text-right font-mono">{formatUGX(row.revenue)}</td><td className="px-3 py-3 text-right font-mono font-bold">{formatUGX(row.gross)}</td></tr>)}</tbody></table></div>}
              {report==='Category Performance'&&<div className="mt-5 overflow-x-auto"><table className="w-full text-xs"><thead className="bg-slate-50 text-[10px] uppercase text-slate-500"><tr><th className="px-3 py-3 text-left">Category</th><th className="px-3 py-3 text-right">Units Sold</th><th className="px-3 py-3 text-right">Revenue</th></tr></thead><tbody>{categoryRows.map(row=><tr key={row.category.id} className="border-t"><td className="px-3 py-3 font-bold">{row.category.name}</td><td className="px-3 py-3 text-right">{formatNumber(row.units)}</td><td className="px-3 py-3 text-right font-mono font-bold">{formatUGX(row.revenue)}</td></tr>)}</tbody></table></div>}
              {report==='Staff Sales Performance'&&<div className="mt-5 overflow-x-auto"><table className="w-full text-xs"><thead className="bg-slate-50 text-[10px] uppercase text-slate-500"><tr><th className="px-3 py-3 text-left">Staff Member</th><th className="px-3 py-3 text-right">Transactions</th><th className="px-3 py-3 text-right">Revenue</th></tr></thead><tbody>{staffRows.map(row=><tr key={row.person.id} onClick={()=>setDetail({title:`${row.person.full_name} sales`,kind:'sale',data:filteredSales.filter(s=>s.seller_id===row.person.id)})} className="cursor-pointer border-t hover:bg-amber-50"><td className="px-3 py-3 font-bold">{row.person.full_name}</td><td className="px-3 py-3 text-right">{formatNumber(row.transactions)}</td><td className="px-3 py-3 text-right font-mono font-bold">{formatUGX(row.revenue)}</td></tr>)}</tbody></table></div>}
              {report==='Payment Methods'&&<div className="mt-5 overflow-x-auto"><table className="w-full text-xs"><thead className="bg-slate-50 text-[10px] uppercase text-slate-500"><tr><th className="px-3 py-3 text-left">Payment Method</th><th className="px-3 py-3 text-right">Transactions</th><th className="px-3 py-3 text-right">Revenue</th></tr></thead><tbody>{paymentRows.map(row=><tr key={row.method} onClick={()=>setDetail({title:`${row.label} sales`,kind:'sale',data:filteredSales.filter(s=>s.payment_method===row.method)})} className="cursor-pointer border-t hover:bg-amber-50"><td className="px-3 py-3 font-bold">{row.label}</td><td className="px-3 py-3 text-right">{formatNumber(row.transactions)}</td><td className="px-3 py-3 text-right font-mono font-bold">{formatUGX(row.revenue)}</td></tr>)}</tbody></table></div>}
              {['Daily Sales','Weekly Sales','Monthly Sales','Annual Sales','Customer and Refunds'].includes(report)&&<div className="mt-5 overflow-x-auto"><table className="w-full text-xs"><thead className="bg-slate-50 text-[10px] uppercase text-slate-500"><tr><th className="px-3 py-3 text-left">Date</th><th className="px-3 py-3 text-left">Reference</th><th className="px-3 py-3 text-left">Customer / Staff</th><th className="px-3 py-3 text-left">Payment</th><th className="px-3 py-3 text-right">Amount</th></tr></thead><tbody>{filteredSales.slice((page-1)*pageSize,page*pageSize).map(s=><tr key={s.id} onClick={()=>setDetail({title:`Sale ${s.receipt_number}`,kind:'sale',data:s})} className="cursor-pointer border-t hover:bg-amber-50"><td className="px-3 py-3">{s.created_at.slice(0,10)}</td><td className="px-3 py-3 font-mono">{s.receipt_number}</td><td className="px-3 py-3">{s.customer_name||s.seller_name||'-'}</td><td className="px-3 py-3">{s.payment_method}</td><td className="px-3 py-3 text-right font-mono font-bold">{formatUGX(s.total_amount)}</td></tr>)}</tbody></table></div>}
            </div>}
          </section>

          <div className="flex items-center justify-between text-xs print:hidden"><span>Page {page} of {totalPages}</span><div className="flex gap-2"><button disabled={page<=1} onClick={()=>setPage(p=>p-1)} className="rounded-lg border px-3 py-2 disabled:opacity-40">Previous</button><button disabled={page>=totalPages} onClick={()=>setPage(p=>p+1)} className="rounded-lg border px-3 py-2 disabled:opacity-40">Next</button></div></div>
        </main>
      </div>

      {detail&&<div className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/60 p-4 print:hidden" role="dialog" aria-modal="true" aria-labelledby="report-detail-title" onClick={()=>setDetail(null)}><section className="max-h-[85vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white p-5 shadow-2xl" onClick={event=>event.stopPropagation()}><div className="flex items-start justify-between border-b pb-3"><div><p className="text-[10px] font-bold uppercase text-slate-500">{detail.kind} detail</p><h2 id="report-detail-title" className="text-base font-extrabold">{detail.title}</h2></div><button onClick={()=>setDetail(null)} aria-label="Close report details" className="rounded-lg p-2 hover:bg-slate-100"><X className="h-4 w-4"/></button></div>{renderDetailContent()}</section></div>}
    </div>
  );
};
