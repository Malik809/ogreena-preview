import { createClient } from 'npm:@supabase/supabase-js@2.57.4';
import { corsHeaders, requireAuthenticated } from '../_shared/owner.ts';
import { stripeReconciliation } from '../_shared/accounting-reconcile.mjs';

const CATEGORIES = new Set(['equipment','cleaning_supplies','fuel_transportation','employee_expenses','contractor_expenses','advertising_marketing','insurance','bank_fees','other_operating']);
const MAX_RECEIPT_BYTES = 10 * 1024 * 1024;

function adminClient() {
  return createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
}
async function authorize(request: Request) {
  const { user, client } = await requireAuthenticated(request);
  const admin = adminClient();
  const ownerResult = await client.rpc('is_ogreena_owner');
  const isOwner = !ownerResult.error && ownerResult.data === true;
  let accountant = false;
  if (!isOwner) {
    const { data } = await admin.from('accounting_access').select('active,access_role').eq('user_id', user.id).maybeSingle();
    accountant = data?.active === true && data?.access_role === 'accountant';
  }
  if (!isOwner && !accountant) throw new Error('Accounting access required');
  return { user, client, admin, isOwner, accountant };
}
function responseError(error: unknown) {
  const message = error instanceof Error ? error.message : 'Accounting request failed';
  const status = /Authentication required/.test(message) ? 401 : /access required|owner access/i.test(message) ? 403 : 400;
  return { status, message };
}
Deno.serve(async request => {
  const headers = { ...corsHeaders(request.headers.get('Origin')), 'Content-Type': 'application/json' };
  if (request.method === 'OPTIONS') return new Response(null, { headers });
  try {
    if (request.method !== 'POST') throw new Error('POST required');
    const { user, admin, isOwner, accountant } = await authorize(request);
    const body = await request.json().catch(() => ({}));
    const action = String(body.action || 'overview');
    if (action === 'overview') {
      const [accounts, transactions, expenses, receipts, estimates, payments, requests, access] = await Promise.all([
        admin.from('accounting_bank_accounts').select('id,institution_name,account_name,official_name,account_type,account_subtype,mask,currency_code,current_balance_cents,available_balance_cents,credit_limit_cents,balance_updated_at,selected,connection_status').eq('selected', true).order('institution_name'),
        admin.from('accounting_transactions').select('id,bank_account_id,plaid_transaction_id,amount_cents,currency_code,merchant_name,description,authorized_at,posted_at,pending,category,category_source,is_business,stripe_payment_transaction_id').order('posted_at', { ascending:false }).limit(2000),
        admin.from('accounting_expenses').select('id,description,category,amount_cents,expense_date,vendor,notes,bank_transaction_id,created_at').order('expense_date', { ascending:false }).limit(1000),
        admin.from('accounting_receipts').select('id,transaction_id,expense_id,storage_path,original_filename,content_type,file_size_bytes,receipt_date,category,created_at').order('created_at',{ascending:false}).limit(2000),
        admin.from('estimates').select('id,request_id,conversation_id,description,amount_cents,status,expires_at,created_at,service_slug,catalog_item_name').order('created_at', { ascending:false }).limit(1000),
        admin.from('payment_transactions').select('id,payment_kind,amount_cents,refunded_amount_cents,status,currency,service_request_id,estimate_id,livemode,created_at').order('created_at', { ascending:false }).limit(2000),
        admin.from('service_requests').select('id,service_slug').limit(5000),
        isOwner ? admin.from('accounting_access').select('user_id,access_role,active,granted_at,revoked_at').order('granted_at', { ascending:false }) : Promise.resolve({ data:[], error:null }),
      ]);
      for (const result of [accounts,transactions,expenses,receipts,estimates,payments,requests,access]) if (result.error) throw result.error;
      const userEmails: Record<string,string> = {};
      if (isOwner && access.data?.length) {
        const users = await admin.auth.admin.listUsers({ page:1, perPage:1000 });
        for (const row of users.data?.users || []) if (access.data.some(item => item.user_id === row.id)) userEmails[row.id] = row.email || '';
      }
      const estimateMap=new Map((estimates.data||[]).map(row=>[row.id,row]));
      const requestMap=new Map((requests.data||[]).map(row=>[row.id,row.service_slug]));
      const paymentRows = (payments.data || []).filter(row => row.livemode === true && ['paid','refunded','partially_refunded','succeeded','complete','completed'].includes(String(row.status).toLowerCase())).map(row=>({...row,service_slug:estimateMap.get(row.estimate_id)?.service_slug||requestMap.get(row.service_request_id)||row.payment_kind||'Other'}));
      const invoiceRows = (estimates.data || []).map(estimate => {
        const related = (payments.data || []).filter(payment => payment.estimate_id === estimate.id && payment.livemode === true && ['paid','refunded','partially_refunded','succeeded','complete','completed'].includes(String(payment.status).toLowerCase()));
        const paid = related.reduce((sum,row) => sum + Math.max(0,Number(row.amount_cents || 0) - Number(row.refunded_amount_cents || 0)),0);
        const amount = Number(estimate.amount_cents || 0);
        return { ...estimate, amount_paid_cents:paid, balance_due_cents:Math.max(0,amount-paid), invoice_status:paid >= amount && amount > 0 ? 'paid' : paid > 0 ? 'partially_paid' : estimate.expires_at && new Date(estimate.expires_at) < new Date() ? 'overdue' : ['sent','accepted'].includes(estimate.status) ? 'unpaid' : estimate.status };
      });
      const collectedRevenueCents = paymentRows.reduce((sum,row) => sum + Math.max(0,Number(row.amount_cents || 0) - Number(row.refunded_amount_cents || 0)),0);
      const bankBalanceCents = (accounts.data || []).reduce((sum,row) => sum + (row.account_type === 'credit' ? -Number(row.current_balance_cents || 0) : Number(row.current_balance_cents || 0)),0);
      const outstandingInvoiceCents = invoiceRows.filter(row => ['unpaid','partially_paid','overdue'].includes(row.invoice_status)).reduce((sum,row) => sum + row.balance_due_cents,0);
      return Response.json({ access:{ role:isOwner?'owner':'accountant', owner:isOwner, accountant, userId:user.id, accountants:(access.data || []).map(row => ({...row,email:userEmails[row.user_id] || 'Registered account', displayName:userEmails[row.user_id] || 'Accountant'})) }, accounts:accounts.data || [], transactions:transactions.data || [], expenses:expenses.data || [], receipts:receipts.data || [], invoices:invoiceRows, payments:paymentRows, metrics:{ collectedRevenueCents, bankBalanceCents, outstandingInvoiceCents } }, { headers });
    }
    if (action === 'add_expense') {
      const category = String(body.category || ''), amount = Math.round(Number(body.amount_cents));
      if (!CATEGORIES.has(category) || !Number.isSafeInteger(amount) || amount <= 0) throw new Error('Choose a valid expense category and positive amount');
      const description = String(body.description || '').trim(), date = String(body.expense_date || ''), vendor = String(body.vendor || '').trim();
      if (description.length < 2 || !/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error('A description and valid expense date are required');
      const bankTransactionId=body.bank_transaction_id?String(body.bank_transaction_id):null;
      const sourceKey=String(body.source_key||'');if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(sourceKey))throw new Error('A valid idempotency key is required for the expense record');
      const { data, error } = await admin.from('accounting_expenses').upsert({ description,category,amount_cents:amount,expense_date:date,vendor,notes:String(body.notes || '').slice(0,2000),created_by:user.id,bank_transaction_id:bankTransactionId,source_key:sourceKey },{onConflict:'source_key',ignoreDuplicates:true}).select('id').maybeSingle();
      if (error) throw error;
      let expenseId=data?.id;
      if(!expenseId){const {data:existing,error:existingError}=await admin.from('accounting_expenses').select('id').eq('source_key',sourceKey).single();if(existingError)throw existingError;expenseId=existing.id;}
      else await admin.from('accounting_audit_log').insert({ actor_id:user.id,action:'expense_created',record_type:'accounting_expenses',record_id:expenseId,details:{ category,amount_cents:amount } });
      return Response.json({ ok:true,id:expenseId }, { headers });
    }
    if (action === 'update_category') {
      const id = String(body.transaction_id || ''), category = String(body.category || ''), isBusiness = body.is_business !== false;
      const valid = new Set([...CATEGORIES,'income','uncategorized','transfer','personal_review']);
      if (!id || !valid.has(category)) throw new Error('Invalid bookkeeping category');
      const { error } = await admin.from('accounting_transactions').update({ category,category_source:isOwner?'owner_override':'accountant_override',is_business:isBusiness,updated_at:new Date().toISOString() }).eq('id',id);
      if (error) throw error;
      await admin.from('accounting_audit_log').insert({ actor_id:user.id,action:'transaction_category_updated',record_type:'accounting_transactions',record_id:id,details:{ category,is_business:isBusiness } });
      return Response.json({ ok:true }, { headers });
    }
    if (action === 'reconcile_stripe') {
      const transactionId=String(body.transaction_id||''),paymentId=String(body.payment_transaction_id||'');
      if(!transactionId||!paymentId)throw new Error('Choose a bank transaction and an existing Stripe payment');
      const [{data:bank,error:bankError},{data:payment,error:paymentError}]=await Promise.all([
        admin.from('accounting_transactions').select('id,amount_cents,category,stripe_payment_transaction_id').eq('id',transactionId).single(),
        admin.from('payment_transactions').select('id,amount_cents,refunded_amount_cents,status,livemode,payment_kind').eq('id',paymentId).single(),
      ]);
      if(bankError||!bank)throw new Error('Bank transaction was not found');
      if(paymentError||!payment)throw new Error('Choose an existing completed live Stripe payment');
      const match=stripeReconciliation(bank,payment);if(!match.ok)throw new Error(match.reason);
      const {error}=await admin.from('accounting_transactions').update({stripe_payment_transaction_id:paymentId,category:'income',category_source:isOwner?'owner_override':'accountant_override',updated_at:new Date().toISOString()}).eq('id',transactionId);
      if(error)throw error;
      await admin.from('accounting_audit_log').insert({actor_id:user.id,action:'stripe_payment_reconciled',record_type:'accounting_transactions',record_id:transactionId,details:{payment_transaction_id:paymentId}});
      return Response.json({ok:true},{headers});
    }
    if (action === 'register_receipt') {
      const path = String(body.storage_path || ''), fileName = String(body.original_filename || '').slice(0,255), type=String(body.content_type || ''), size=Number(body.file_size_bytes || 0);
      if (!path.startsWith(`${user.id}/`) || !fileName || !['application/pdf','image/jpeg','image/png','image/webp'].includes(type) || size < 1 || size > MAX_RECEIPT_BYTES) throw new Error('Receipt details or private storage path are invalid');
      const info=await admin.storage.from('accounting-receipts').info(path); if(info.error) throw new Error('Receipt file was not found in private storage');
      const txId=body.transaction_id ? String(body.transaction_id) : null, expenseId=body.expense_id ? String(body.expense_id) : null;
      if(Boolean(txId)===Boolean(expenseId)) throw new Error('Attach the receipt to exactly one transaction or expense');
      const { data,error } = await admin.from('accounting_receipts').insert({ transaction_id:txId,expense_id:expenseId,storage_path:path,original_filename:fileName,content_type:type,file_size_bytes:size,receipt_date:body.receipt_date || null,category:body.category || null,uploaded_by:user.id }).select('id').single();
      if(error) throw error;
      await admin.from('accounting_audit_log').insert({ actor_id:user.id,action:'receipt_uploaded',record_type:'accounting_receipts',record_id:data.id });
      return Response.json({ ok:true,id:data.id }, { headers });
    }
    if (action === 'grant_accountant' || action === 'revoke_accountant') {
      if (!isOwner) throw new Error('Owner access required to manage accountant access');
      const email=String(body.email || '').trim().toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('Enter a registered Ogreena account email');
      let match=null;
      for(let page=1;page<=20&&!match;page++){const result=await admin.auth.admin.listUsers({page,perPage:1000});if(result.error)throw result.error;match=(result.data.users||[]).find(row=>row.email?.toLowerCase()===email);if((result.data.users||[]).length<1000)break;}
      if(!match)throw new Error('Create or verify this person’s Ogreena account before granting accountant access');
      if(match.id===user.id)throw new Error('Owner access is already available on this account');
      const active=action==='grant_accountant';
      const { error } = await admin.from('accounting_access').upsert({ user_id:match.id,access_role:'accountant',active,granted_by:user.id,granted_at:new Date().toISOString(),revoked_at:active?null:new Date().toISOString() },{ onConflict:'user_id' });
      if(error)throw error;
      await admin.from('accounting_audit_log').insert({ actor_id:user.id,action:active?'accountant_access_granted':'accountant_access_revoked',record_type:'accounting_access',record_id:match.id,details:{ email } });
      return Response.json({ ok:true,email,active }, { headers });
    }
    throw new Error('Unsupported accounting action');
  } catch(error) {
    const result=responseError(error);
    return Response.json({ error:result.message },{status:result.status,headers});
  }
});
