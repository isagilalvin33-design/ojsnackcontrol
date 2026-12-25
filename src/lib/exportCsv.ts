import { Sale, Product, Branch, BranchInventory, Expense } from '../types';
import { formatDate, formatDateTime } from './formatters';

function triggerCsvDownload(csvContent: string, fileName: string) {
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.setAttribute('href', url);
  link.setAttribute('download', fileName);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function exportSalesToCsv(sales: Sale[], branchesMap: Record<string, string>) {
  const headers = [
    'Receipt Number',
    'Date & Time',
    'Branch',
    'Seller',
    'Payment Method',
    'Payment Reference',
    'Total Revenue (UGX)',
    'Total Cost (UGX)',
    'Gross Profit (UGX)',
    'Customer Name',
    'Customer Phone',
    'Items Summary',
  ];

  const rows = sales.map(s => {
    const itemsSummary = s.items
      ? s.items.map(i => `${i.product_name || 'Item'} (${i.quantity}x @ ${i.unit_selling_price})`).join('; ')
      : '';

    return [
      `"${s.receipt_number}"`,
      `"${formatDateTime(s.created_at)}"`,
      `"${branchesMap[s.branch_id] || s.branch_name || s.branch_id}"`,
      `"${s.seller_name || 'Seller'}"`,
      `"${s.payment_method.toUpperCase()}"`,
      `"${s.payment_reference || '-'}"`,
      s.total_amount,
      s.total_cost,
      s.gross_profit,
      `"${s.customer_name || '-'}"`,
      `"${s.customer_phone || '-'}"`,
      `"${itemsSummary.replace(/"/g, '""')}"`,
    ];
  });

  const csv = [headers.join(','), ...rows.map(r => r.join(','))].join('\n');
  const dateStr = new Date().toISOString().slice(0, 10);
  triggerCsvDownload(csv, `julienne_general_enterprises_sales_${dateStr}.csv`);
}

export function exportInventoryToCsv(
  products: Product[],
  inventory: BranchInventory[],
  branches: Branch[]
) {
  const headers = [
    'Product Name',
    'SKU',
    'Buying Price (UGX)',
    'Selling Price (UGX)',
    'Gross Margin (%)',
    'Min Stock Level',
    ...branches.map(b => `${b.name} Stock`),
    'Total Stock',
    'Stock Valuation Cost (UGX)',
    'Stock Potential Revenue (UGX)',
  ];

  const rows = products.map(p => {
    let totalStock = 0;
    const branchStockCols = branches.map(b => {
      const inv = inventory.find(i => i.branch_id === b.id && i.product_id === p.id);
      const stock = inv ? inv.current_stock : 0;
      totalStock += stock;
      return stock;
    });

    const marginPct = p.selling_price > 0 
      ? Math.round(((p.selling_price - p.buying_price) / p.selling_price) * 100) 
      : 0;

    const valuationCost = totalStock * p.buying_price;
    const potentialRevenue = totalStock * p.selling_price;

    return [
      `"${p.name.replace(/"/g, '""')}"`,
      `"${p.sku}"`,
      p.buying_price,
      p.selling_price,
      marginPct,
      p.min_stock_level,
      ...branchStockCols,
      totalStock,
      valuationCost,
      potentialRevenue,
    ];
  });

  const csv = [headers.join(','), ...rows.map(r => r.join(','))].join('\n');
  const dateStr = new Date().toISOString().slice(0, 10);
  triggerCsvDownload(csv, `julienne_general_enterprises_inventory_${dateStr}.csv`);
}

export function exportPnLReportToCsv(
  sales: Sale[],
  expenses: Expense[],
  branches: Branch[],
  startDate: string,
  endDate: string
) {
  const headers = [
    'Branch',
    'Revenue (UGX)',
    'COGS (Cost of Goods) (UGX)',
    'Gross Profit (UGX)',
    'Gross Margin (%)',
    'Operating Expenses (UGX)',
    'Net Profit (UGX)',
  ];

  // Total summary row + per branch
  let totalRev = 0;
  let totalCost = 0;
  let totalExp = 0;

  const rows = branches.map(b => {
    const branchSales = sales.filter(s => s.branch_id === b.id);
    const branchExpenses = expenses.filter(e => e.branch_id === b.id);

    const bRev = branchSales.reduce((sum, s) => sum + Number(s.total_amount), 0);
    const bCost = branchSales.reduce((sum, s) => sum + Number(s.total_cost), 0);
    const bGross = bRev - bCost;
    const bMargin = bRev > 0 ? Math.round((bGross / bRev) * 100) : 0;
    const bExp = branchExpenses.reduce((sum, e) => sum + Number(e.amount), 0);
    const bNet = bGross - bExp;

    totalRev += bRev;
    totalCost += bCost;
    totalExp += bExp;

    return [
      `"${b.name}"`,
      bRev,
      bCost,
      bGross,
      bMargin,
      bExp,
      bNet,
    ];
  });

  // Company-wide / unassigned expenses
  const unassignedExp = expenses
    .filter(e => !e.branch_id)
    .reduce((sum, e) => sum + Number(e.amount), 0);
  totalExp += unassignedExp;

  if (unassignedExp > 0) {
    rows.push([
      `"Central / HQ Overhead"`,
      0,
      0,
      0,
      0,
      unassignedExp,
      -unassignedExp,
    ]);
  }

  const grandGross = totalRev - totalCost;
  const grandMargin = totalRev > 0 ? Math.round((grandGross / totalRev) * 100) : 0;
  const grandNet = grandGross - totalExp;

  const summaryRow = [
    `"TOTAL (ALL BRANCHES)"`,
    totalRev,
    totalCost,
    grandGross,
    grandMargin,
    totalExp,
    grandNet,
  ];

  const csv = [
    `"Julienne General Enterprises - Profit & Loss Statement (${startDate} to ${endDate})"`,
    headers.join(','),
    ...rows.map(r => r.join(',')),
    summaryRow.join(','),
  ].join('\n');

  const dateStr = new Date().toISOString().slice(0, 10);
  triggerCsvDownload(csv, `julienne_general_enterprises_pnl_${dateStr}.csv`);
}
