export function stripeReconciliation(bank, payment) {
  if (!bank?.id || !payment?.id) return { ok: false, reason: 'Choose a bank transaction and an existing Stripe payment' };
  if (!payment.livemode || !['paid', 'refunded', 'partially_refunded'].includes(String(payment.status || ''))) {
    return { ok: false, reason: 'Choose an existing completed live Stripe payment' };
  }
  if (bank.stripe_payment_transaction_id && bank.stripe_payment_transaction_id !== payment.id) {
    return { ok: false, reason: 'This bank transaction is already matched to a Stripe payment' };
  }
  if (bank.stripe_payment_transaction_id === payment.id) return { ok: false, reason: 'This bank transaction is already matched to this Stripe payment' };
  const bankMagnitude = Math.abs(Number(bank.amount_cents || 0));
  const paymentMagnitude = Math.max(0, Number(payment.amount_cents || 0) - Number(payment.refunded_amount_cents || 0));
  if (bankMagnitude !== paymentMagnitude) {
    return { ok: false, reason: 'Amounts do not match. Resolve any payout batching or Stripe fee difference manually before linking.' };
  }
  return { ok: true, netAmountCents: paymentMagnitude };
}
