const { chromium, devices } = require('playwright');
const assert = require('node:assert/strict');
const path = require('node:path');

const fixture = {
  access:{role:'owner',owner:true,accountant:false,userId:'owner-test',accountants:[]},
  accounts:[{id:'bank-test',institution_name:'Sandbox Bank',account_name:'Checking',official_name:'Checking',account_type:'depository',account_subtype:'checking',mask:'0000',currency_code:'USD',current_balance_cents:123456,available_balance_cents:120000,balance_updated_at:new Date().toISOString(),selected:true,connection_status:'connected'}],
  transactions:[{id:'tx-test',bank_account_id:'bank-test',plaid_transaction_id:'plaid-tx-test',amount_cents:4500,currency_code:'USD',merchant_name:'Cleaning Supply Store',description:'Cleaning products',authorized_at:'2026-12-19',posted_at:'2026-12-19',pending:false,category:'cleaning_supplies',category_source:'automatic',is_business:true,stripe_payment_transaction_id:null},{id:'deposit-test',bank_account_id:'bank-test',plaid_transaction_id:'plaid-deposit-test',amount_cents:-5000,currency_code:'USD',merchant_name:'Ogreena customer deposit',description:'Invoice deposit',authorized_at:'2026-12-16',posted_at:'2026-12-16',pending:false,category:'income',category_source:'automatic',is_business:true,stripe_payment_transaction_id:null}],
  expenses:[{id:'expense-test',description:'Fuel for job',category:'fuel_transportation',amount_cents:2200,expense_date:'2026-12-18',vendor:'Fuel station',notes:'',bank_transaction_id:null}],
  receipts:[],
  invoices:[{id:'estimate-test',description:'Carpet cleaning',amount_cents:15000,status:'accepted',created_at:'2026-12-10T12:00:00Z',expires_at:'2027-01-10',service_slug:'carpet-cleaning',catalog_item_name:'Living room',amount_paid_cents:5000,balance_due_cents:10000,invoice_status:'partially_paid'}],
  payments:[{id:'stripe-test',payment_kind:'invoice',amount_cents:5000,refunded_amount_cents:0,status:'paid',currency:'usd',estimate_id:'estimate-test',livemode:true,created_at:'2026-12-16T12:00:00Z',service_slug:'carpet-cleaning'}],
  metrics:{collectedRevenueCents:5000,bankBalanceCents:123456,outstandingInvoiceCents:10000}
};

async function openPage(browser, mobile=false, role='owner') {
  const context = await browser.newContext(mobile ? { ...devices['iPhone 13'] } : {});
  const page = await context.newPage();
  const calls=[];
  const owner=role==='owner';
  const accountingAccess=role==='accountant';
  const actorId=owner?'owner-test':'accountant-test';
  const roleName=owner?'owner':'customer';
  const financeRole=owner?'owner':'accountant';
  const stub = `window.__accountingCalls=[]; window.__fixture=${JSON.stringify(fixture)}; window.supabase={createClient:()=>({
    auth:{getSession:async()=>({data:{session:{user:{id:${JSON.stringify(actorId)}}}},error:null}),signOut:async()=>({})},
    rpc:async(name)=>({data:name==='is_ogreena_owner'?${owner}:name==='has_business_lead_access'?false:${owner||accountingAccess},error:null}),
    from:(table)=>{const q={select(){return q},eq(){return q},order(){return q},limit(){return q},maybeSingle:async()=>({data:{role:${JSON.stringify(roleName)}},error:null}),single:async()=>({data:{role:${JSON.stringify(roleName)}},error:null}),then(resolve){resolve({data:[],error:null})}};return q},
    functions:{invoke:async(name,options)=>{window.__accountingCalls.push({name,body:options.body});if(name==='plaid-accounting'&&options.body.action==='status')return{data:{configured:false,environment:'sandbox',items:[]},error:null};if(name==='accounting-finance'&&options.body.action==='overview'){const data=structuredClone(window.__fixture);data.access={role:${JSON.stringify(financeRole)},owner:${owner},accountant:${accountingAccess},userId:${JSON.stringify(actorId)},accountants:[]};return{data,error:null}}return{data:{ok:true,configured:false},error:null}}},
    storage:{from:()=>({upload:async()=>({data:{},error:null}),remove:async()=>({data:{},error:null}),createSignedUrl:async()=>({data:{signedUrl:'https://example.invalid/signed-receipt'},error:null})})}
  })};`;
  await page.route('**/vendor/supabase-2.57.4.min.js',route=>route.fulfill({status:200,contentType:'application/javascript',body:stub}));
  page.on('requestfailed',request=>calls.push(`requestfailed:${request.url()}:${request.failure()?.errorText||''}`));
  page.on('response',response=>{if(response.status()>=400)calls.push(`http:${response.status()}:${response.url()}`);});
  page.on('pageerror',error=>calls.push(`pageerror:${error.message}`));
  page.on('console',message=>{if(message.type()==='error')calls.push(`console:${message.text()}`);});
  await page.goto(`http://127.0.0.1:4174/owner/index.html#accounting`,{waitUntil:'domcontentloaded'});
  try{await page.waitForFunction(()=>document.querySelector('#accountingAccessNotice')?.textContent.includes('Private records loaded'),undefined,{timeout:8000});}catch(error){console.error('ACCOUNTING HARNESS FAILURE',await page.locator('body').innerText(),calls,stub);throw error;}
  return {page,context,calls};
}

async function openDeniedPage(browser){
  const context=await browser.newContext();const page=await context.newPage();const role='customer';
  const stub=`window.supabase={createClient:function(){return {
    auth:{getSession:async function(){return {data:{session:{user:{id:'customer-test'}}},error:null};},signOut:async function(){return {}; }},
    rpc:async function(){return {data:false,error:null};},
    from:function(){return {select:function(){return this;},eq:function(){return this;},maybeSingle:async function(){return {data:{role:'customer'},error:null};}};},
    functions:{invoke:async function(){return {data:{},error:null};}}
  };}};`;
  await page.route('**/vendor/supabase-2.57.4.min.js',route=>route.fulfill({status:200,contentType:'application/javascript',body:stub}));
  const diagnostics=[];page.on('pageerror',error=>diagnostics.push(error.message));page.on('requestfailed',request=>diagnostics.push(`request:${request.url()}`));
  await page.goto('http://127.0.0.1:4174/owner/index.html#accounting',{waitUntil:'domcontentloaded'});
  try{await page.waitForFunction(()=>document.querySelector('#ownerStatus')?.textContent.includes('not authorized'),undefined,{timeout:8000});}catch(error){console.error('CUSTOMER DENIAL HARNESS FAILURE',await page.locator('body').innerText(),diagnostics,stub);throw error;}
  assert.equal(await page.locator('#ownerDashboard').isVisible(),false,'customer cannot access Owner Dashboard');
  await context.close();
}

(async()=>{
  const browser=await chromium.launch({headless:true});
  try{
    const desktop=await openPage(browser,false,'owner');
    assert.equal(await desktop.page.locator('#owner-accounting').isVisible(),true,'owner can open the Accounting tab');
    assert.equal(await desktop.page.locator('[data-owner-tab="accounting"]').isVisible(),true);
    assert.match(await desktop.page.locator('#accountingMetrics').innerText(),/\$50\.00/,'existing Stripe payment is included');
    assert.match(await desktop.page.locator('#accountingInvoices').innerText(),/partially_paid/i,'existing estimate invoice status is shown');
    assert.match(await desktop.page.locator('#accountingTransactions').innerText(),/Cleaning Supply Store/,'sandbox transactions are displayed');
    assert.match(await desktop.page.locator('#accountingReportSummary').innerText(),/carpet cleaning/i,'service revenue and cash-flow reports render');
    assert.equal(await desktop.page.locator('[data-plaid-connect]').isDisabled(),true,'bank connection is paused until Ogreena creates its Plaid Sandbox account');
    assert.equal(await desktop.page.locator('[data-plaid-sync]').isDisabled(),true,'bank syncing remains paused without Plaid setup');
    await desktop.page.locator('[data-accounting-category="tx-test"]').selectOption('equipment');
    await desktop.page.waitForFunction(()=>window.__accountingCalls.some(row=>row.name==='accounting-finance'&&row.body.action==='update_category'));
    await desktop.page.locator('[data-accounting-add-expense]').click();
    await desktop.page.locator('[data-accounting-expense-form] [name="description"]').fill('Sandbox bookkeeping check');
    await desktop.page.locator('[data-accounting-expense-form] [name="amount"]').fill('12.34');
    await desktop.page.locator('[data-accounting-expense-form] button[type="submit"]').click();
    await desktop.page.waitForFunction(()=>window.__accountingCalls.some(row=>row.name==='accounting-finance'&&row.body.action==='add_expense'));
    await desktop.page.locator('[data-accounting-reconcile="deposit-test"]').click();
    await desktop.page.waitForFunction(()=>window.__accountingCalls.some(row=>row.name==='accounting-finance'&&row.body.action==='reconcile_stripe'));
    await desktop.page.locator('[data-receipt-upload="tx-test"]').setInputFiles({name:'fictional-receipt.pdf',mimeType:'application/pdf',buffer:Buffer.from('%PDF-1.4 fictional receipt')});
    await desktop.page.waitForFunction(()=>window.__accountingCalls.some(row=>row.name==='accounting-finance'&&row.body.action==='register_receipt'));
    assert.equal(desktop.calls.filter(line=>line.startsWith('pageerror:')).length,0,desktop.calls.join('\n'));

    const mobile=await openPage(browser,true,'accountant');
    assert.equal(await mobile.page.locator('[data-owner-tab="accounting"]').isVisible(),true,'explicit accountant permission exposes only Accounting');
    assert.equal(await mobile.page.locator('[data-owner-tab="leads"]').isVisible(),false,'accountant cannot open Leads');
    assert.equal(await mobile.page.locator('[data-owner-tab="payments"]').isVisible(),false,'accountant cannot open Payments separately');
    assert.equal(await mobile.page.locator('#owner-accounting').isVisible(),true);
    assert.equal(await mobile.page.locator('[data-plaid-connect]').isVisible(),false,'only owner can connect a Sandbox bank');
    assert.equal(await mobile.page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1),true,'mobile layout has no horizontal overflow');
    assert.equal(mobile.calls.filter(line=>line.startsWith('pageerror:')).length,0,mobile.calls.join('\n'));
    await openDeniedPage(browser);
    console.log('PASS owner tab, reused invoices/payments, category correction, expense entry, accountant-only navigation, customer denial, and iPhone-width layout');
    await desktop.context.close();await mobile.context.close();
  } finally {await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
