(() => {
  const CATEGORIES = [
    ['income','Income'],['equipment','Equipment'],['cleaning_supplies','Cleaning supplies'],
    ['fuel_transportation','Fuel & transportation'],['employee_expenses','Employee expenses'],
    ['contractor_expenses','Contractor expenses'],['advertising_marketing','Advertising & marketing'],
    ['insurance','Insurance'],['bank_fees','Bank fees'],['other_operating','Other operating'],
    ['uncategorized','Uncategorized'],['transfer','Transfer'],['personal_review','Personal review']
  ];
  const EXPENSE_CATEGORIES=CATEGORIES.filter(([value])=>!['income','uncategorized','transfer','personal_review'].includes(value));
  let api=null, state=null, initialized=false, loading=false;
  const esc=value=>String(value??'').replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
  const cash=cents=>new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(Number(cents||0)/100);
  const dateLabel=value=>value?new Date(`${value}T12:00:00`).toLocaleDateString():'—';
  const get=(selector)=>document.querySelector(selector);
  const setNotice=(text,isError=false)=>{const node=get('#accountingAccessNotice');if(node){node.textContent=text;node.classList.toggle('error',isError);}};
  const invoke=async(name,body)=>{const result=await api.supabase.functions.invoke(name,{body});if(result.error)throw result.error;if(result.data?.error)throw new Error(result.data.error);return result.data||{};};
  async function run(label,action){api.setStatus(`${label}…`);try{const result=await action();api.setStatus(`${label} complete`);return result;}catch(error){api.setStatus(error.message||`${label} failed`,true);throw error;}}
  const plaid=body=>invoke('plaid-accounting',body);
  function paidStatus(status){return ['paid','refunded','partially_refunded','succeeded','complete','completed'].includes(String(status||'').toLowerCase());}
  function bankIncome(row){return Number(row.amount_cents)<0&&row.category==='income'&&row.is_business!==false;}
  function bankExpense(row){return Number(row.amount_cents)>0&&row.is_business!==false&&!['transfer','personal_review','income','uncategorized'].includes(row.category);}
  function hasExactStripeMatch(row){return bankIncome(row)&&(state.payments||[]).some(payment=>payment.livemode===true&&paidStatus(payment.status)&&netStripe(payment)===Math.abs(Number(row.amount_cents||0)));}
  function linkedBankExpenseIds(){return new Set((state.expenses||[]).map(row=>row.bank_transaction_id).filter(Boolean));}
  function netStripe(row){return Math.max(0,Number(row.amount_cents||0)-Number(row.refunded_amount_cents||0));}
  function allIncomeCents(){return (state.payments||[]).filter(row=>row.livemode===true&&paidStatus(row.status)).reduce((sum,row)=>sum+netStripe(row),0)+(state.transactions||[]).filter(row=>bankIncome(row)&&!hasExactStripeMatch(row)).reduce((sum,row)=>sum+Math.abs(Number(row.amount_cents||0)),0);}
  function allExpenseCents(){const linked=linkedBankExpenseIds();return (state.expenses||[]).reduce((sum,row)=>sum+Number(row.amount_cents||0),0)+(state.transactions||[]).filter(row=>bankExpense(row)&&!linked.has(row.id)).reduce((sum,row)=>sum+Number(row.amount_cents||0),0);}
  function outstandingCents(){return (state.invoices||[]).filter(row=>['unpaid','partially_paid','overdue'].includes(row.invoice_status)).reduce((sum,row)=>sum+Number(row.balance_due_cents||0),0);}
  function buildMonthSeries(){
    const months=[];const today=new Date();for(let offset=5;offset>=0;offset--){const d=new Date(today.getFullYear(),today.getMonth()-offset,1);months.push({key:`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}`,label:d.toLocaleDateString('en-US',{month:'short'}),income:0,expense:0});}
    const byKey=new Map(months.map(row=>[row.key,row]));
    for(const row of state.payments||[]){if(row.livemode!==true||!paidStatus(row.status))continue;const key=String(row.created_at||'').slice(0,7);if(byKey.has(key))byKey.get(key).income+=netStripe(row);}
    const linked=linkedBankExpenseIds();for(const row of state.transactions||[]){const key=String(row.posted_at||row.authorized_at||'').slice(0,7);if(!byKey.has(key))continue;if(bankIncome(row)&&!hasExactStripeMatch(row))byKey.get(key).income+=Math.abs(Number(row.amount_cents||0));else if(bankExpense(row)&&!linked.has(row.id))byKey.get(key).expense+=Number(row.amount_cents||0);}
    for(const row of state.expenses||[]){const key=String(row.expense_date||'').slice(0,7);if(byKey.has(key))byKey.get(key).expense+=Number(row.amount_cents||0);}
    return months;
  }
  function render(){
    if(!state)return;
    const income=allIncomeCents(),expense=allExpenseCents(),net=income-expense;
    get('#accountingMetrics').innerHTML=[['Recorded revenue',cash(income)],['Recorded expenses',cash(expense)],['Estimated net profit',cash(net)],['Outstanding invoices',cash(outstandingCents())],['Bank balances',cash(state.metrics?.bankBalanceCents||0)]].map(([label,value])=>`<article class="card"><span>${esc(label)}</span><strong>${esc(value)}</strong></article>`).join('');
    get('#accountingMonthlyChart').innerHTML=renderChart(buildMonthSeries());
    get('#accountingBankAccounts').innerHTML=(state.accounts||[]).map(account=>`<div class="accounting-account-row"><div><strong>${esc(account.institution_name||'Bank account')} · ${esc(account.account_name)}</strong><p class="muted">${esc(account.account_type)} ${account.account_subtype?`· ${esc(account.account_subtype)}`:''} ${account.mask?`· •••• ${esc(account.mask)}`:''} · ${esc(account.connection_status)}</p><small>Balance updated ${account.balance_updated_at?esc(new Date(account.balance_updated_at).toLocaleString()):'not yet'}</small></div><div><strong>${esc(cash(account.current_balance_cents))}</strong><p class="muted">${account.available_balance_cents!==null?`Available ${esc(cash(account.available_balance_cents))}`:''}</p></div><button class="small-btn danger" type="button" data-plaid-disconnect="${esc(account.id)}">Disconnect sandbox account</button></div>`).join('')||'<p class="empty-state">No connected Sandbox accounts. Real banking connections are disabled.</p>';
    renderInvoices();renderTransactions();renderExpenses();renderReports();renderAccountants();
    get('[data-accounting-owner-only]').hidden=!state.access?.owner;
    get('[data-plaid-connect]').hidden=!state.access?.owner;
    get('[data-plaid-sync]').hidden=!state.access?.owner;
  }
  function renderChart(rows){
    const peak=Math.max(1,...rows.flatMap(row=>[row.income,row.expense]));
    return rows.map(row=>`<div class="accounting-chart-month"><div class="accounting-chart-bars"><span class="accounting-chart-bar" title="Income ${esc(cash(row.income))}" style="height:${Math.max(row.income?3:0,Math.round(row.income/peak*118))}px"></span><span class="accounting-chart-bar expense" title="Expenses ${esc(cash(row.expense))}" style="height:${Math.max(row.expense?3:0,Math.round(row.expense/peak*118))}px"></span></div><small>${esc(row.label)}</small></div>`).join('')||'<p class="empty-state">No monthly activity yet.</p>';
  }
  function renderInvoices(){
    const rows=state.invoices||[];
    get('#accountingInvoices').innerHTML=rows.length?`<div class="accounting-table-wrap"><table class="accounting-report-table"><thead><tr><th>Date</th><th>Service / description</th><th>Total</th><th>Paid</th><th>Balance</th><th>Status</th><th>PDF</th></tr></thead><tbody>${rows.map(row=>`<tr><td>${esc(dateLabel(String(row.created_at||'').slice(0,10)))}</td><td>${esc(row.catalog_item_name||row.description||row.service_slug||'Estimate')}</td><td>${esc(cash(row.amount_cents))}</td><td>${esc(cash(row.amount_paid_cents))}</td><td>${esc(cash(row.balance_due_cents))}</td><td><span class="status-pill ${row.invoice_status==='paid'?'paid':row.invoice_status==='overdue'?'failed':''}">${esc(row.invoice_status)}</span></td><td><button class="small-btn" type="button" data-print-invoice="${esc(row.id)}">Print / PDF</button></td></tr>`).join('')}</tbody></table></div>`:'<p class="empty-state">No estimate or invoice records were returned from the existing Ogreena system.</p>';
  }
  function categoryOptions(selected){return CATEGORIES.map(([value,label])=>`<option value="${value}" ${value===selected?'selected':''}>${label}</option>`).join('');}
  function renderTransactions(){
    const rows=state.transactions||[],payments=(state.payments||[]).filter(row=>row.livemode===true&&paidStatus(row.status));
    const visible=rows.slice(0,250);
    get('#accountingTransactions').innerHTML=visible.length?`<div class="accounting-table-wrap"><table class="accounting-report-table"><thead><tr><th>Date</th><th>Account / merchant</th><th>Amount</th><th>Category</th><th>Business</th><th>Stripe match</th><th>Receipt</th></tr></thead><tbody>${visible.map(row=>{
      const candidate=bankIncome(row)&&!row.stripe_payment_transaction_id?payments.find(payment=>netStripe(payment)===Math.abs(Number(row.amount_cents))):null;
      const receipt=(state.receipts||[]).find(item=>item.transaction_id===row.id);
      const account=(state.accounts||[]).find(item=>item.id===row.bank_account_id);
      return `<tr><td>${esc(dateLabel(row.posted_at||row.authorized_at))}${row.pending?' · Pending':''}</td><td>${esc(account?.account_name||'Bank account')}<br>${esc(row.merchant_name||row.description||'Transaction')}</td><td>${esc(cash(Math.abs(Number(row.amount_cents))))}</td><td><select data-accounting-category="${esc(row.id)}">${categoryOptions(row.category)}</select></td><td><input type="checkbox" data-accounting-business="${esc(row.id)}" ${row.is_business!==false?'checked':''} aria-label="Count as business transaction"></td><td>${row.stripe_payment_transaction_id?'<span class="status-pill paid">Matched to existing Stripe payment</span>':candidate?`<button class="small-btn" type="button" data-accounting-reconcile="${esc(row.id)}" data-payment-id="${esc(candidate.id)}">Match exact Stripe amount</button>`:'—'}</td><td>${receipt?`<button class="small-btn" type="button" data-receipt-path="${esc(receipt.storage_path)}">View receipt</button>`:''}<label class="small-btn">Attach<input type="file" data-receipt-upload="${esc(row.id)}" hidden accept="application/pdf,image/jpeg,image/png,image/webp"></label></td></tr>`;
    }).join('')}</tbody></table></div>${rows.length>visible.length?`<p class="muted">Showing ${visible.length} of ${rows.length} bank transactions.</p>`:''}`:'<p class="empty-state">No bank activity has been imported. Link only a configured Plaid Sandbox item.</p>';
  }
  function renderExpenses(){
    const rows=state.expenses||[];
    get('#accountingExpenses').innerHTML=rows.length?`<div class="accounting-table-wrap"><table class="accounting-report-table"><thead><tr><th>Date</th><th>Vendor / description</th><th>Category</th><th>Amount</th><th>Receipt</th></tr></thead><tbody>${rows.map(row=>{const receipt=(state.receipts||[]).find(item=>item.expense_id===row.id);return `<tr><td>${esc(dateLabel(row.expense_date))}</td><td>${esc(row.vendor||'')}<br>${esc(row.description)}</td><td>${esc(CATEGORIES.find(([value])=>value===row.category)?.[1]||row.category)}</td><td>${esc(cash(row.amount_cents))}</td><td>${receipt?`<button class="small-btn" type="button" data-receipt-path="${esc(receipt.storage_path)}">View receipt</button>`:''}<label class="small-btn">Attach<input type="file" data-expense-receipt="${esc(row.id)}" hidden accept="application/pdf,image/jpeg,image/png,image/webp"></label></td></tr>`;}).join('')}</tbody></table></div>`:'<p class="empty-state">No expenses have been recorded.</p>';
  }
  function renderReports(){
    const byService=new Map();for(const row of state.payments||[]){if(row.livemode!==true||!paidStatus(row.status))continue;const label=String(row.service_slug||row.payment_kind||'Other').replaceAll('-',' ');byService.set(label,(byService.get(label)||0)+netStripe(row));}
    const months=buildMonthSeries(),years=new Map(),linked=linkedBankExpenseIds();
    for(const row of state.expenses||[]){const year=String(row.expense_date||'').slice(0,4);if(year)years.set(year,(years.get(year)||0)+Number(row.amount_cents||0));}
    for(const row of state.transactions||[]){const year=String(row.posted_at||row.authorized_at||'').slice(0,4);if(year&&bankExpense(row)&&!linked.has(row.id))years.set(year,(years.get(year)||0)+Number(row.amount_cents||0));}
    get('#accountingReportSummary').innerHTML=`<div class="accounting-report-columns"><section><h4>Revenue by service · recorded Stripe payments</h4>${byService.size?`<table class="accounting-report-table"><tbody>${[...byService].sort((a,b)=>b[1]-a[1]).map(([label,total])=>`<tr><td>${esc(label)}</td><td>${esc(cash(total))}</td></tr>`).join('')}</tbody></table>`:'<p class="muted">No completed live Stripe payments were returned.</p>'}</section><section><h4>Monthly cash-flow summary</h4><table class="accounting-report-table"><thead><tr><th>Month</th><th>Income</th><th>Expenses</th><th>Net</th></tr></thead><tbody>${months.map(row=>`<tr><td>${esc(row.key)}</td><td>${esc(cash(row.income))}</td><td>${esc(cash(row.expense))}</td><td>${esc(cash(row.income-row.expense))}</td></tr>`).join('')}</tbody></table></section><section><h4>Annual expense totals</h4>${years.size?`<table class="accounting-report-table"><tbody>${[...years].sort((a,b)=>b[0].localeCompare(a[0])).map(([year,total])=>`<tr><td>${esc(year)}</td><td>${esc(cash(total))}</td></tr>`).join('')}</tbody></table>`:'<p class="muted">No recorded annual expenses.</p>'}</section></div><p class="muted">Categorization is preliminary and may omit transfers, uncategorized activity, cash purchases, and unlinked payments. Review source records with your accountant.</p>`;
  }
  function renderAccountants(){
    if(!state.access?.owner)return;
    const rows=state.access.accountants||[];
    get('#accountingAccessList').innerHTML=rows.length?`<div class="accounting-record-list">${rows.map(row=>`<div class="accounting-record"><div><strong>${esc(row.email||row.displayName)}</strong><p>${row.active?'Accountant access active':'Access revoked'} · ${esc(row.granted_at?new Date(row.granted_at).toLocaleDateString():'')}</p></div><button class="small-btn ${row.active?'danger':'primary'}" type="button" data-accounting-access-email="${esc(row.email||'')}" data-accounting-access-action="${row.active?'revoke_accountant':'grant_accountant'}">${row.active?'Revoke':'Restore'}</button></div>`).join('')}</div>`:'<p class="muted">No accountant accounts have been granted access.</p>';
  }
  async function loadData({sync=false}={}){
    if(loading)return;loading=true;
    try{
      setNotice('Loading private accounting records…');
      let plaidStatus={};try{plaidStatus=await plaid({action:'status'});}catch(error){plaidStatus={configured:false,error:error.message};}
      const bankNode=get('#accountingBankStatus');
      if(plaidStatus.configured){bankNode.textContent=`Plaid ${plaidStatus.environment} is configured. Live connections are disabled.`;bankNode.classList.remove('accounting-warning');}
      else{bankNode.textContent=plaidStatus.error||'Plaid Sandbox is not configured. Set PLAID_ENV=sandbox, Sandbox credentials, and a base64-encoded 32-byte PLAID_TOKEN_ENCRYPTION_KEY in Supabase Edge Function secrets. No bank credentials have been added.';bankNode.classList.add('accounting-warning');}
      if(sync&&plaidStatus.configured&&(plaidStatus.items||[]).length&&api.currentUserRole==='owner'){
        const syncResult=await plaid({action:'sync'});bankNode.textContent=`Sandbox sync complete at ${new Date(syncResult.refreshed_at).toLocaleString()}. Live access remains disabled.`;
      }
      state=await invoke('accounting-finance',{action:'overview'});
      render();setNotice(`Private records loaded for ${state.access?.role||'authorized user'}. Bank sync and category changes are audited.`);
    }catch(error){setNotice(error.message||'Accounting data failed to load.',true);throw error;}finally{loading=false;}
  }
  function loadPlaidSdk(){
    if(window.Plaid)return Promise.resolve(window.Plaid);
    if(window.__ogreenaPlaidSdkPromise)return window.__ogreenaPlaidSdkPromise;
    window.__ogreenaPlaidSdkPromise=new Promise((resolve,reject)=>{const script=document.createElement('script');script.src='https://cdn.plaid.com/link/v2/stable/link-initialize.js';script.async=true;script.onload=()=>window.Plaid?resolve(window.Plaid):reject(new Error('Plaid Link could not be initialized'));script.onerror=()=>reject(new Error('Plaid Link SDK failed to load'));document.head.appendChild(script);});return window.__ogreenaPlaidSdkPromise;
  }
  async function connectSandbox(){
    if(api.currentUserRole!=='owner')throw new Error('Only the verified owner may connect a bank account.');
    const created=await plaid({action:'create_link_token'});
    if(created.configured===false||!created.link_token){setNotice(created.message||'Plaid Sandbox requires configuration.',true);return;}
    const Plaid=await loadPlaidSdk();
    const handler=Plaid.create({token:created.link_token,onSuccess:async(publicToken,metadata)=>{
      try{const result=await plaid({action:'exchange_public_token',public_token:publicToken,institution_name:metadata?.institution?.name||'Plaid Sandbox institution',selected_account_ids:(metadata?.accounts||[]).map(account=>account.id)});setNotice(`Sandbox bank linked. Imported ${result.imported?.added||0} new transactions.`);await loadData();}catch(error){setNotice(error.message||'Sandbox connection failed.',true);}
    },onExit:(error)=>{if(error)setNotice(error.display_message||'Plaid Link exited. No connection was stored.',true);}});
    handler.open();
  }
  function expenseForm(){
    let form=get('[data-accounting-expense-form]');if(form){form.closest('.accounting-expense-editor').hidden=false;return;}
    const host=get('#accountingExpenses');const wrapper=document.createElement('div');wrapper.className='accounting-expense-editor card';wrapper.innerHTML=`<form class="owner-form" data-accounting-expense-form><input type="hidden" name="source_key" value="${crypto.randomUUID()}"><h4 class="wide">Record an expense</h4><label>Description<input name="description" minlength="2" maxlength="240" required></label><label>Vendor<input name="vendor" maxlength="180"></label><label>Category<select name="category" required>${EXPENSE_CATEGORIES.map(([value,label])=>`<option value="${value}">${label}</option>`).join('')}</select></label><label>Amount (USD)<input name="amount" type="number" min="0.01" step="0.01" required></label><label>Date<input name="expense_date" type="date" required value="${new Date().toISOString().slice(0,10)}"></label><label>Link imported bank transaction<select name="bank_transaction_id"><option value="">Off-bank / cash expense</option>${(state.transactions||[]).filter(row=>Number(row.amount_cents)>0).map(row=>`<option value="${esc(row.id)}">${esc(row.posted_at||'')} · ${esc(row.merchant_name||row.description)} · ${esc(cash(row.amount_cents))}</option>`).join('')}</select></label><label class="wide">Notes<textarea name="notes" rows="2" maxlength="2000"></textarea></label><div class="wide editor-actions"><button class="small-btn" type="button" data-expense-cancel>Cancel</button><button class="small-btn primary" type="submit">Save Expense</button></div></form>`;host.prepend(wrapper);
  }
  async function addExpense(form){
    const values=new FormData(form),amount=Math.round(Number(values.get('amount'))*100);if(!Number.isSafeInteger(amount)||amount<=0)throw new Error('Enter a valid positive amount.');
    await invoke('accounting-finance',{action:'add_expense',source_key:String(values.get('source_key')),description:String(values.get('description')).trim(),vendor:String(values.get('vendor')||'').trim(),category:String(values.get('category')),amount_cents:amount,expense_date:String(values.get('expense_date')),bank_transaction_id:String(values.get('bank_transaction_id')||'')||null,notes:String(values.get('notes')||'')});
    setNotice('Expense saved with an audit entry.');await loadData();
  }
  async function updateCategory(select){
    await invoke('accounting-finance',{action:'update_category',transaction_id:select.dataset.accountingCategory,category:select.value,is_business:get(`[data-accounting-business="${CSS.escape(select.dataset.accountingCategory)}"]`)?.checked!==false});
    setNotice('Bookkeeping category updated. The source bank transaction was not changed.');await loadData();
  }
  async function reconcile(button){await invoke('accounting-finance',{action:'reconcile_stripe',transaction_id:button.dataset.accountingReconcile,payment_transaction_id:button.dataset.paymentId});setNotice('Existing live Stripe payment matched to its bank transaction. The record was not duplicated.');await loadData();}
  async function uploadReceipt(file,record){
    if(!file||file.size>10*1024*1024||!['application/pdf','image/jpeg','image/png','image/webp'].includes(file.type))throw new Error('Use a PDF, JPEG, PNG, or WebP receipt up to 10 MB.');
    const path=`${api.currentUserId}/${crypto.randomUUID()}-${file.name.replace(/[^a-zA-Z0-9._-]/g,'_').slice(-150)}`;
    const upload=await api.supabase.storage.from('accounting-receipts').upload(path,file,{contentType:file.type,upsert:false});if(upload.error)throw upload.error;
    try{await invoke('accounting-finance',{action:'register_receipt',storage_path:path,original_filename:file.name,content_type:file.type,file_size_bytes:file.size,...record});}catch(error){await api.supabase.storage.from('accounting-receipts').remove([path]);throw error;}
    setNotice('Receipt saved to private storage.');await loadData();
  }
  async function viewReceipt(path){const result=await api.supabase.storage.from('accounting-receipts').createSignedUrl(path,300);if(result.error)throw result.error;window.open(result.data.signedUrl,'_blank','noopener');}
  function printInvoice(id){const row=(state.invoices||[]).find(item=>item.id===id);if(!row)return;const popup=window.open('','_blank','noopener,noreferrer');if(!popup)throw new Error('Allow a new tab to print the existing invoice.');popup.document.write(`<!doctype html><html><head><title>Ogreena Invoice</title><style>body{font:16px Arial,sans-serif;color:#17251e;max-width:760px;margin:40px auto}h1{color:#105f3e}table{width:100%;border-collapse:collapse;margin-top:20px}td{padding:10px;border-bottom:1px solid #ddd}.total{font-size:1.2rem;font-weight:bold}</style></head><body><h1>Ogreena</h1><h2>Invoice / estimate</h2><p>Record ${esc(row.id)} · ${esc(dateLabel(String(row.created_at||'').slice(0,10)))} · ${esc(row.invoice_status)}</p><p>${esc(row.catalog_item_name||row.description||row.service_slug||'Service')}</p><table><tr><td>Approved total</td><td>${esc(cash(row.amount_cents))}</td></tr><tr><td>Paid</td><td>${esc(cash(row.amount_paid_cents))}</td></tr><tr class="total"><td>Balance due</td><td>${esc(cash(row.balance_due_cents))}</td></tr></table><p>Prepared from Ogreena’s existing estimate and payment records.</p><script>window.onload=()=>window.print();</script></body></html>`);popup.document.close();}
  function csvExport(){
    const lines=[['record_type','date','description','category','amount_usd','status','source_id']];
    for(const row of state.payments||[])lines.push(['stripe_payment',String(row.created_at||'').slice(0,10),row.service_slug||row.payment_kind,'income',(netStripe(row)/100).toFixed(2),row.status,row.id]);
    for(const row of state.transactions||[])lines.push(['bank_transaction',row.posted_at||row.authorized_at,row.merchant_name||row.description,row.category,(Math.abs(Number(row.amount_cents||0))/100).toFixed(2),row.pending?'pending':'posted',row.id]);
    for(const row of state.expenses||[])lines.push(['manual_expense',row.expense_date,row.vendor?`${row.vendor} ${row.description}`:row.description,row.category,(Number(row.amount_cents||0)/100).toFixed(2),'recorded',row.id]);
    const csv=lines.map(row=>row.map(value=>`"${String(value??'').replaceAll('"','""')}"`).join(',')).join('\r\n');const link=document.createElement('a');link.href=URL.createObjectURL(new Blob([csv],{type:'text/csv'}));link.download=`ogreena-financial-records-${new Date().toISOString().slice(0,10)}.csv`;link.click();URL.revokeObjectURL(link.href);
  }
  function printReport(){
    const months=buildMonthSeries(),popup=window.open('','_blank','noopener,noreferrer');if(!popup)throw new Error('Allow a new tab to print the report.');
    popup.document.write(`<!doctype html><html><head><title>Ogreena Financial Report</title><style>body{font:14px Arial,sans-serif;color:#17251e;max-width:900px;margin:28px auto}h1{color:#105f3e}table{width:100%;border-collapse:collapse;margin:18px 0}td,th{padding:8px;border:1px solid #d8e4dc;text-align:left}.muted{color:#586b61}@media print{body{margin:0}}</style></head><body><h1>Ogreena Financial Report</h1><p class="muted">Generated ${esc(new Date().toLocaleString())}. Values reflect records in the private Owner Dashboard.</p><table><tbody><tr><th>Recorded revenue</th><td>${esc(cash(allIncomeCents()))}</td></tr><tr><th>Recorded expenses</th><td>${esc(cash(allExpenseCents()))}</td></tr><tr><th>Estimated net profit</th><td>${esc(cash(allIncomeCents()-allExpenseCents()))}</td></tr><tr><th>Outstanding invoices</th><td>${esc(cash(outstandingCents()))}</td></tr><tr><th>Bank balances</th><td>${esc(cash(state.metrics?.bankBalanceCents||0))}</td></tr></tbody></table><h2>Monthly cash-flow view</h2><table><thead><tr><th>Month</th><th>Income</th><th>Expenses</th><th>Net</th></tr></thead><tbody>${months.map(row=>`<tr><td>${esc(row.key)}</td><td>${esc(cash(row.income))}</td><td>${esc(cash(row.expense))}</td><td>${esc(cash(row.income-row.expense))}</td></tr>`).join('')}</tbody></table><p class="muted">Management report only. Review classification and bank statements with an accountant before tax filing or formal reporting.</p><script>window.onload=()=>window.print();</script></body></html>`);popup.document.close();
  }
  function initHandlers(){if(initialized)return;initialized=true;
    get('[data-accounting-refresh]').addEventListener('click',()=>run('Refreshing Accounting',()=>loadData({sync:true})).catch(error=>setNotice(error.message,true)));
    get('[data-accounting-csv]').addEventListener('click',csvExport);get('[data-accounting-print]').addEventListener('click',()=>{try{printReport();}catch(error){setNotice(error.message,true);}});
    get('[data-accounting-invoices]').addEventListener('click',()=>loadData());
    get('[data-plaid-connect]').addEventListener('click',()=>run('Opening Plaid Sandbox',connectSandbox).catch(error=>setNotice(error.message,true)));
    get('[data-plaid-sync]').addEventListener('click',()=>run('Refreshing Plaid Sandbox',()=>loadData({sync:true})).catch(error=>setNotice(error.message,true)));
    get('[data-accounting-add-expense]').addEventListener('click',expenseForm);
    get('[data-accounting-grant-form]').addEventListener('submit',event=>{event.preventDefault();const form=event.currentTarget,email=new FormData(form).get('email');run('Granting accountant access',async()=>{await invoke('accounting-finance',{action:'grant_accountant',email});form.reset();await loadData();}).catch(error=>setNotice(error.message,true));});
    document.addEventListener('click',event=>{
      const target=event.target.closest('[data-accounting-disconnect],[data-plaid-disconnect],[data-expense-cancel],[data-accounting-access-action],[data-accounting-reconcile],[data-print-invoice],[data-receipt-path]');if(!target)return;
      if(target.matches('[data-expense-cancel]')){target.closest('.accounting-expense-editor').remove();return;}
      if(target.matches('[data-print-invoice]')){try{printInvoice(target.dataset.printInvoice);}catch(error){setNotice(error.message,true);}return;}
      if(target.matches('[data-receipt-path]')){viewReceipt(target.dataset.receiptPath).catch(error=>setNotice(error.message,true));return;}
      if(target.matches('[data-accounting-reconcile]')){run('Matching Stripe record',()=>reconcile(target)).catch(error=>setNotice(error.message,true));return;}
      if(target.matches('[data-plaid-disconnect]')){if(!confirm('Disconnect this Plaid Sandbox item and remove its imported bank transactions from the Accounting view? Existing Stripe payments, estimates, and manual expenses will remain unchanged.'))return;run('Disconnecting Sandbox bank',async()=>{await plaid({action:'disconnect',item_id:target.dataset.plaidDisconnect});await loadData();}).catch(error=>setNotice(error.message,true));return;}
      if(target.matches('[data-accounting-access-action]')){run('Updating accountant permissions',async()=>{await invoke('accounting-finance',{action:target.dataset.accountingAccessAction,email:target.dataset.accountingAccessEmail});await loadData();}).catch(error=>setNotice(error.message,true));}
    });
    document.addEventListener('change',event=>{
      const target=event.target;
      if(target.matches('[data-accounting-category]'))updateCategory(target).catch(error=>setNotice(error.message,true));
      else if(target.matches('[data-accounting-business]')){const id=target.dataset.accountingBusiness,select=get(`[data-accounting-category="${CSS.escape(id)}"]`);if(select)updateCategory(select).catch(error=>setNotice(error.message,true));}
      else if(target.matches('[data-receipt-upload]')&&target.files?.[0])uploadReceipt(target.files[0],{transaction_id:target.dataset.receiptUpload}).catch(error=>setNotice(error.message,true));
      else if(target.matches('[data-expense-receipt]')&&target.files?.[0])uploadReceipt(target.files[0],{expense_id:target.dataset.expenseReceipt}).catch(error=>setNotice(error.message,true));
    });
    document.addEventListener('submit',event=>{if(!event.target.matches('[data-accounting-expense-form]'))return;event.preventDefault();run('Saving business expense',()=>addExpense(event.target)).catch(error=>setNotice(error.message,true));});
  }
  window.OgreenaAccounting={load:async options=>{api=options;initHandlers();await loadData({sync:true});}};
})();
