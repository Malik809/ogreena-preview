export function accountingCategory(tx = {}) {
  const amount = Number(tx.amount || 0);
  const text = `${tx.merchant_name || ''} ${tx.name || ''} ${tx.personal_finance_category?.primary || ''} ${tx.personal_finance_category?.detailed || ''}`.toLowerCase();
  if (tx.pending) return 'uncategorized';
  if (amount < 0) return 'income';
  if (/transfer|payment thank you|credit card payment/.test(text)) return 'transfer';
  if (/gas|fuel|chevron|shell|exxon|mobil/.test(text)) return 'fuel_transportation';
  if (/insurance|state farm|progressive|geico/.test(text)) return 'insurance';
  if (/google ads|facebook ads|marketing|advertising/.test(text)) return 'advertising_marketing';
  if (/supply|janitorial|cleaning|home depot|lowe's|costco/.test(text)) return 'cleaning_supplies';
  if (/equipment|tool|hardware/.test(text)) return 'equipment';
  return 'uncategorized';
}
