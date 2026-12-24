const assert = require('node:assert/strict');

(async () => {
  const { accountingCategory } = await import('../supabase/functions/_shared/accounting-category.mjs');
  const { stripeReconciliation } = await import('../supabase/functions/_shared/accounting-reconcile.mjs');
  const cases = [
    [{ amount: -125, name: 'Customer ACH deposit' }, 'income'],
    [{ amount: 54.12, merchant_name: 'Chevron' }, 'fuel_transportation'],
    [{ amount: 89.99, name: 'Janitorial supplies' }, 'cleaning_supplies'],
    [{ amount: 220, merchant_name: 'State Farm' }, 'insurance'],
    [{ amount: 105, name: 'Google Ads' }, 'advertising_marketing'],
    [{ amount: 35, name: 'Hardware tool purchase' }, 'equipment'],
    [{ amount: 70, name: 'Payment thank you' }, 'transfer'],
    [{ amount: 12, name: 'Pending gas station', pending: true }, 'uncategorized'],
    [{ amount: 17, name: 'Unknown merchant' }, 'uncategorized'],
  ];
  for (const [transaction, expected] of cases) assert.equal(accountingCategory(transaction), expected, transaction.name || transaction.merchant_name);
  const stripe={id:'payment-1',livemode:true,status:'paid',amount_cents:5000,refunded_amount_cents:0};
  assert.deepEqual(stripeReconciliation({id:'bank-1',amount_cents:-5000,stripe_payment_transaction_id:null},stripe),{ok:true,netAmountCents:5000});
  assert.equal(stripeReconciliation({id:'bank-1',amount_cents:-4000},stripe).ok,false,'mismatched amounts are rejected');
  assert.equal(stripeReconciliation({id:'bank-1',amount_cents:-5000,stripe_payment_transaction_id:'payment-2'},stripe).ok,false,'a bank record already matched elsewhere is rejected');
  assert.equal(stripeReconciliation({id:'bank-1',amount_cents:-5000,stripe_payment_transaction_id:'payment-1'},stripe).ok,false,'a duplicate match is rejected');
  assert.equal(stripeReconciliation({id:'bank-1',amount_cents:-4500},{...stripe,status:'partially_refunded',refunded_amount_cents:500}).ok,true,'partial refund reconciles against net amount');
  assert.equal(stripeReconciliation({id:'bank-1',amount_cents:-5000},{...stripe,livemode:false}).ok,false,'test Stripe payments cannot be reconciled into live books');
  console.log(`PASS ${cases.length} synthetic categories and 6 Stripe reconciliation rules`);
})().catch(error => { console.error(error); process.exitCode = 1; });
