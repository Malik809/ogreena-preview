const { createClient } = window.supabase;
const safariSafeAuthLock = async (_name, _acquireTimeout, callback) => callback();
const SUPABASE_URL = 'https://mhhjzifeaofgskimvuom.supabase.co';
const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_13onHaeoGy3uEVnezcGZCQ_RtSzNOlM';
const OGREENA_LIVE_MERCHANT = 'acct_1UUtHREjIGxDre3j';
const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, storage: window.localStorage, storageKey: 'ogreena-auth-session', lock: safariSafeAuthLock } });
const $ = selector => document.querySelector(selector);
const escapeHtml = value => String(value ?? '').replace(/[&<>'"]/g, char => ({ '&':'&amp;','<':'&lt;','>':'&gt;',"'":'&#39;','"':'&quot;' }[char]));
const looksLikeGeneratedCustomerName = value => {
  const name=String(value||'').trim();
  if(!name||/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(name))return true;
  if(/^[A-Za-z0-9_-]{24,}$/.test(name))return true;
  if(!/^[A-Za-z]{16,}$/.test(name))return false;
  return (name.match(/[A-Z]/g)||[]).length>=4&&(name.match(/[a-z]/g)||[]).length>=4;
};
const customerDisplayName = value => {
  const name=String(value||'').trim().replace(/\s+/g,' ');
  return looksLikeGeneratedCustomerName(name)?'Name not provided':name;
};
const money = cents => new Intl.NumberFormat('en-US', { style:'currency', currency:'USD' }).format((Number(cents) || 0) / 100);
let operationView = 'requests';
let currentUserId = null;
let paymentView = 'product';
let paymentRows = [];
let paymentSettings = null;
let replacementConnectInstance = null;
let ownerMessageChannel = null;
let ownerDirectoryData = null;
let customerDirectoryFilter = 'all';
let requestDirectoryFilter = 'real';
let leadRows = [];
let currentUserRole = null;
let leadOnlyStaff = false;
let accountingOnlyUser = false;
let leadCategory = 'incoming';
const requestedOwnerConversation = new URLSearchParams(location.search).get('conversation');
const requestedOwnerApplication = new URLSearchParams(location.search).get('application') || '';
const loadedOwnerSections = new Set();
const OWNER_SESSION_HANDOFF_KEY = 'ogreena-owner-session-handoff';

async function loadOwnerOverview() {
  const countRole = async role => { const result=await supabase.from('user_roles').select('*',{count:'exact',head:true}).eq('role',role); return result.error?0:(result.count||0); };
  const [directory,employees,providers,appointments,unread] = await Promise.all([
    loadOwnerDirectory(), countRole('employee'), count('job_applications'), count('appointments'),
    supabase.from('messages').select('id',{count:'exact',head:true}).neq('sender_id',currentUserId).is('read_at',null)
  ]);
  $('#totalRegistrationCount').textContent=directory.metrics.totalRegistrations;$('#actualCustomerCount').textContent=directory.metrics.actualCustomers;$('#providerCount').textContent=providers;$('#requestCount').textContent=directory.metrics.realCustomerRequests;$('#testRequestCount').textContent=directory.metrics.validationTestRequests;$('#employeeCount').textContent=employees;$('#appointmentCount').textContent=appointments;setOwnerUnreadCount(unread.error?0:(unread.count||0));
  await loadBusiness();
}

async function loadOwnerDirectory(force=false){
  if(ownerDirectoryData&&!force)return ownerDirectoryData;
  const result=await supabase.functions.invoke('owner-customer-directory',{body:{}});
  const data=requireOk(result);
  if(!data||typeof data!=='object'||Array.isArray(data))throw new Error('Ogreena customer data returned an empty response. Refresh the dashboard and try again.');
  ownerDirectoryData=data;return ownerDirectoryData;
}

const ownerTestValuePattern=/(^|[+._\s-])(test|demo|sample|example|invalid|validation|playwright|mock)([+._@\s-]|$)/i;
function isValidationRequest(row){
  if(typeof row?.isValidationTest==='boolean')return row.isValidationTest;
  return String(row?.service_slug||'').toLowerCase().includes('validation')||[row?.customer_name,row?.customer_email,row?.summary,row?.details].some(value=>ownerTestValuePattern.test(String(value||''))||String(value||'').toLowerCase().endsWith('.invalid'));
}
function validationRequestIds(directory,fallbackRows=[]){
  const rows=new Map((Array.isArray(fallbackRows)?fallbackRows:[]).filter(row=>row?.id).map(row=>[row.id,row]));
  (Array.isArray(directory?.requests)?directory.requests:[]).filter(row=>row?.id).forEach(row=>rows.set(row.id,row));
  return new Set([...rows.values()].filter(isValidationRequest).map(row=>row.id));
}
function isValidationPhoneCall(row){
  if(row?.is_validation_test===true||row?.is_test===true)return true;
  return [row?.contact_name,row?.phone,row?.email,row?.service,row?.location,row?.notes]
    .some(value=>ownerTestValuePattern.test(String(value||''))||String(value||'').toLowerCase().endsWith('.invalid'));
}
function isServiceRequestLead(row,validationIds){
  const slug=String(row?.service_slug||'').trim().toLowerCase();
  return Boolean(row?.id&&slug&&!/^(general|general-inquiry|inquiry|contact|message|notification-test)$/.test(slug)&&!validationIds.has(row.id));
}
function dedupeIncomingLeadRows(rows){
  const seen=new Set();
  return rows.filter(row=>{
    const contact=String(row.phone||row.email||row.name||'').trim().toLowerCase();
    const key=[contact,String(row.service||'').trim().toLowerCase(),String(row.location||'').trim().toLowerCase(),String(row.createdAt||'')].join('|');
    if(seen.has(key))return false;
    seen.add(key);return true;
  });
}

async function ensureOwnerSectionLoaded(section) {
  if (loadedOwnerSections.has(section)) return;
  const loaders = {
    overview:loadOwnerOverview,
    website:async()=>{await refreshServiceProfileOptions();await Promise.all([loadServicePrices(),loadServicePictures(),loadContent()]);},
    products:loadProducts,
    services:loadServices,
    events:loadCommunityEventReview,
    calendar:loadJobCalendar,
    leads:loadBusinessLeads,
    operations:loadOperations,
    payments:loadPayments,
    accounting:()=>window.OgreenaAccounting.load({supabase,currentUserRole,currentUserId,setStatus}),
  };
  if (!loaders[section]) return;
  await loaders[section](); loadedOwnerSections.add(section);
}

function setStatus(message, error = false) { const node = $('#globalStatus'); node.textContent = message; node.classList.toggle('error', error); }
async function run(label, action) { setStatus(`${label}…`); try { const value = await action(); setStatus(`${label} complete`); return value; } catch (error) { setStatus(error.message || `${label} failed`, true); throw error; } }
function requireOk(result) { if (result.error) throw result.error; return result.data; }
async function count(table) { const result = await supabase.from(table).select('*', { count:'exact', head:true }); return result.error ? 0 : (result.count || 0); }
async function ownerEventFlyer(path){const result=await supabase.storage.from('community-event-flyers').createSignedUrl(path,900);return result.error?'':result.data.signedUrl;}
async function loadCommunityEventReview(){
  const target=$('#communityEventReviewList'),result=await supabase.from('community_events').select('*').order('created_at',{ascending:false});
  if(result.error)throw result.error;const rows=result.data||[];if(!rows.length){target.innerHTML='<p class="empty-state">No community events have been submitted.</p>';return;}
  const urls=await Promise.all(rows.map(row=>ownerEventFlyer(row.flyer_path)));
  target.innerHTML=rows.map((row,index)=>`<article class="owner-event-card">${urls[index]?`<img src="${escapeHtml(urls[index])}" alt="Flyer for ${escapeHtml(row.event_name)}">`:''}<div><span class="status-pill ${escapeHtml(row.moderation_status)}">${escapeHtml(row.moderation_status)}</span><h3>${escapeHtml(row.event_name)}</h3><p><strong>${escapeHtml(row.event_date)}</strong>${row.start_time?` · ${escapeHtml(row.start_time.slice(0,5))}`:''}</p><p>${escapeHtml(row.event_location)}</p><p>${escapeHtml(row.description)}</p><p class="muted">Organizer: ${escapeHtml(row.organizer_name)}${row.contact_information?` · ${escapeHtml(row.contact_information)}`:''}</p><label>Private moderation note<textarea data-event-note="${row.id}" rows="2" maxlength="500">${escapeHtml(row.moderation_note||'')}</textarea></label><div class="editor-actions"><button class="small-btn primary" type="button" data-event-decision="approved" data-event-id="${row.id}">Approve</button><button class="small-btn danger" type="button" data-event-decision="rejected" data-event-id="${row.id}">Reject</button></div></div></article>`).join('');
  target.querySelectorAll('[data-event-decision]').forEach(button=>button.addEventListener('click',()=>run(`${button.dataset.eventDecision==='approved'?'Approving':'Rejecting'} event`,async()=>{const note=target.querySelector(`[data-event-note="${button.dataset.eventId}"]`).value;requireOk(await supabase.rpc('moderate_community_event',{event_id:button.dataset.eventId,decision:button.dataset.eventDecision,note}));await loadCommunityEventReview();})));
}
function setOwnerUnreadCount(count) { $('#messageCount').textContent=count; const badge=$('#ownerMessengerUnread'); badge.textContent=count; badge.hidden=count===0; }

function syncLeadCategoryUi(){
  document.querySelectorAll('[data-lead-category]').forEach(button=>{
    const active=button.dataset.leadCategory===leadCategory;
    button.classList.toggle('active',active);button.setAttribute('aria-selected',String(active));
  });
  $('#incomingCustomerLeads').hidden=leadCategory!=='incoming'||leadOnlyStaff;
  const externalCategory=leadCategory==='residential'||leadCategory==='commercial';
  $('#businessOpportunityPanel').hidden=!externalCategory;
  $('[data-opportunity-actions]').hidden=!externalCategory;
  const categoryTitle=leadCategory==='commercial'?'Commercial Leads':'Residential Leads';
  $('#leadsCategoryHeading').textContent=categoryTitle;
  $('#leadsCategoryDescription').textContent=leadCategory==='commercial'
    ?'Commercial opportunities qualify with a verified business name, publicly verified business phone and email, service, location, and a current active opportunity.'
    :'Residential opportunities qualify with a customer name, verified phone and email, service, location, an active service request, and documented public or consent-based contact permission. A business name is not required.';
}
function applyLeadOnlyStaffMode(){
  if(!leadOnlyStaff)return;
  $('#ownerDashboard').classList.add('lead-staff-mode');
  $('.owner-heading h1').textContent='Ogreena Business Leads';
  $('.owner-heading .tag').textContent='Authorized office staff';
  document.querySelectorAll('[data-owner-tab]').forEach(button=>{button.hidden=button.dataset.ownerTab!=='leads';});
  $('[data-owner-messenger]').hidden=true;
  document.querySelectorAll('.owner-panel').forEach(panel=>{if(panel.id!=='owner-leads')panel.hidden=true;});
  document.querySelector('[data-lead-category="incoming"]').hidden=true;
  leadCategory='residential';
  syncLeadCategoryUi();
}
function applyAccountingOnlyMode(){
  if(!accountingOnlyUser)return;
  $('#ownerDashboard').classList.add('accounting-only-mode');
  $('.owner-heading h1').textContent='Ogreena Accounting';
  $('.owner-heading .tag').textContent='Authorized accountant';
  document.querySelectorAll('[data-owner-tab]').forEach(button=>{button.hidden=button.dataset.ownerTab!=='accounting';});
  $('[data-owner-messenger]').hidden=true;
  document.querySelectorAll('.owner-panel').forEach(panel=>{panel.hidden=panel.id!=='owner-accounting';panel.classList.toggle('active',panel.id==='owner-accounting');});
}
function selectLeadCategory(category){
  leadCategory=['residential','commercial'].includes(category)?category:'incoming';
  syncLeadCategoryUi();
  if(leadCategory==='incoming'&&currentUserRole==='owner')loadIncomingCustomerLeads().catch(error=>setStatus(error.message||'Incoming customer leads could not be loaded',true));
  if(leadCategory==='residential'||leadCategory==='commercial')loadBusinessLeads().catch(error=>setStatus(error.message||'Service opportunities could not be loaded',true));
}
document.querySelectorAll('[data-lead-category]').forEach(button=>button.addEventListener('click',()=>selectLeadCategory(button.dataset.leadCategory)));
function incomingLeadCard(row){
  const contactLinks=[row.phone?`<a class="small-btn" href="tel:${escapeHtml(row.phone.replace(/[^+\d]/g,''))}">Call ${escapeHtml(row.phone)}</a>`:'',row.email?`<a class="small-btn" href="mailto:${escapeHtml(row.email)}">Email ${escapeHtml(row.email)}</a>`:''].filter(Boolean).join('');
  const requestLink=row.requestId?`<button class="small-btn" type="button" data-incoming-request="${escapeHtml(row.requestId)}">View Service Requests</button>`:'';
  const options=row.statusOptions.map(([value,label])=>`<option value="${escapeHtml(value)}" ${row.status===value?'selected':''}>${escapeHtml(label)}</option>`).join('');
  return `<article class="card business-lead-card incoming-customer-card"><div class="lead-card-head"><div><span class="status-pill paid">Incoming · ${escapeHtml(row.sourceLabel)}</span><h3>${escapeHtml(row.name||'Name not provided')}</h3><p><b>${escapeHtml(row.service||'Service not specified')}</b> · ${escapeHtml(row.location||'Location not available')}</p></div><time datetime="${escapeHtml(row.createdAt)}">${escapeHtml(new Date(row.createdAt).toLocaleString())}</time></div><dl class="lead-details"><div><dt>Received</dt><dd>${escapeHtml(new Date(row.createdAt).toLocaleString())}</dd></div><div><dt>Service</dt><dd>${escapeHtml(row.service||'Not available')}</dd></div><div><dt>Location</dt><dd>${escapeHtml(row.location||'Not available')}</dd></div><div><dt>Phone</dt><dd>${escapeHtml(row.phone||'Not available')}</dd></div><div><dt>Email</dt><dd>${escapeHtml(row.email||'Not available')}</dd></div><div><dt>Status</dt><dd>${escapeHtml(row.statusOptions.find(([value])=>value===row.status)?.[1]||row.status||'New')}</dd></div></dl><div class="editor-actions lead-contact-actions">${contactLinks||'<span class="muted">No contact information was provided.</span>'}${requestLink}<label class="incoming-status-control">Update status<select data-incoming-status-table="${escapeHtml(row.table)}" data-id="${escapeHtml(row.recordId)}">${options}</select></label></div></article>`;
}
async function loadIncomingCustomerLeads(){
  if(currentUserRole!=='owner')throw new Error('Incoming customer inquiries are restricted to authorized owners.');
  const target=$('#incomingCustomerLeadsList');target.innerHTML='<p class="empty-state">Loading incoming customer inquiries…</p>';
  const [directoryResult,requestsResult,callsResult]=await Promise.all([
    loadOwnerDirectory(true).catch(()=>null),
    supabase.from('service_requests').select('id,customer_id,customer_name,customer_email,customer_phone,service_slug,summary,details,service_address,preferred_date,status,created_at').order('created_at',{ascending:false}).limit(1000),
    supabase.from('incoming_customer_phone_calls').select('*').order('received_at',{ascending:false}).limit(500)
  ]);
  const directory=directoryResult&&typeof directoryResult==='object'?directoryResult:{},allRequests=requireOk(requestsResult)||[],calls=requireOk(callsResult)||[];
  const validation=validationRequestIds(directory,allRequests);
  const customerMap=Object.fromEntries((Array.isArray(directory.customers)?directory.customers:[]).map(row=>[row.id,row]));
  const testCustomerIds=new Set((Array.isArray(directory.customers)?directory.customers:[]).filter(row=>row.isTestAccount===true||row.is_test_account===true).map(row=>row.id));
  const requestStatuses=[['submitted','New'],['reviewing','Contacted'],['estimate_ready','Estimate sent'],['scheduled','Walkthrough scheduled'],['in_progress','Job in progress'],['completed','Completed'],['cancelled','Cancelled']];
  const callStatuses=[['new','New'],['contacted','Contacted'],['awaiting_response','Awaiting response'],['walkthrough_scheduled','Walkthrough scheduled'],['estimate_sent','Estimate sent'],['job_won','Job won'],['job_lost','Job lost'],['payment_received','Payment received']];
  const requests=allRequests.filter(row=>isServiceRequestLead(row,validation)&&!testCustomerIds.has(row.customer_id)).map(row=>({id:`request:${row.id}`,recordId:row.id,table:'service_requests',statusOptions:requestStatuses,requestId:row.id,name:row.customer_name||customerMap[row.customer_id]?.name||'Name not provided',phone:row.customer_phone||customerMap[row.customer_id]?.phone||'',email:row.customer_email||customerMap[row.customer_id]?.email||'',service:(row.service_slug||'').replaceAll('-',' '),location:row.service_address||'',status:row.status||'submitted',sourceLabel:'Service request',createdAt:row.created_at}));
  const phoneCalls=calls.filter(row=>!isValidationPhoneCall(row)).map(row=>({id:`call:${row.id}`,recordId:row.id,table:'incoming_customer_phone_calls',statusOptions:callStatuses,name:row.contact_name||'Name not provided',phone:row.phone||'',email:row.email||'',service:row.service||'',location:row.location||'',status:row.status||'new',sourceLabel:'Phone call',createdAt:row.received_at}));
  const rows=dedupeIncomingLeadRows([...requests,...phoneCalls]).sort((a,b)=>new Date(b.createdAt)-new Date(a.createdAt));
  const newCount=rows.filter(row=>row.status==='new'||row.status==='submitted').length;
  $('#incomingLeadCount').textContent=String(newCount);$('#incomingLeadMetrics').innerHTML=[['New leads',newCount],['Service requests',requests.length],['Phone inquiries',phoneCalls.length]].map(([label,value])=>`<article class="card lead-metric"><span>${escapeHtml(label)}</span><strong>${escapeHtml(value)}</strong></article>`).join('');
  target.innerHTML=rows.map(incomingLeadCard).join('')||'<p class="empty-state">0 new service leads. New customer requests and logged service calls will appear here.</p>';
  target.querySelectorAll('[data-incoming-request]').forEach(button=>button.addEventListener('click',()=>{location.hash='#operations:requests';openOperationView('requests');}));
  target.querySelectorAll('[data-incoming-status-table]').forEach(select=>select.addEventListener('change',()=>run('Updating incoming lead status',async()=>{requireOk(await supabase.from(select.dataset.incomingStatusTable).update({status:select.value}).eq('id',select.dataset.id));await loadIncomingCustomerLeads();})));
}

document.querySelector('#signOut').addEventListener('click', async () => { await supabase.auth.signOut(); location.href = '../auth/?mode=signin'; });
document.querySelectorAll('[data-owner-tab]').forEach(button => button.addEventListener('click', () => {
  const returningFromMessenger=button.dataset.ownerTab==='operations'&&operationView==='messages';
  if(returningFromMessenger){operationView='requests';requestDirectoryFilter='all';document.querySelectorAll('[data-operation]').forEach(item=>item.classList.toggle('active',item.dataset.operation==='requests'));}
  document.querySelectorAll('[data-owner-tab]').forEach(item => item.classList.toggle('active', item === button));
  $('[data-owner-messenger]').classList.remove('active');
  document.querySelectorAll('.owner-panel').forEach(panel => panel.classList.toggle('active', panel.id === `owner-${button.dataset.ownerTab}`));
  if (location.hash.startsWith('#operations:')) history.replaceState(null, '', `${location.pathname}${location.search}`);
  if(button.dataset.ownerTab==='leads'&&location.hash!=='#leads')history.replaceState(null,'',`${location.pathname}${location.search}#leads`);
  if(button.dataset.ownerTab==='accounting'&&location.hash!=='#accounting')history.replaceState(null,'',`${location.pathname}${location.search}#accounting`);
  if(returningFromMessenger&&loadedOwnerSections.has('operations'))loadOperations().catch(error=>setStatus(error.message||'Business operations failed to load',true));
  else ensureOwnerSectionLoaded(button.dataset.ownerTab).catch(error=>setStatus(error.message||'Dashboard section failed to load',true));
}));
document.querySelectorAll('[data-operation]').forEach(button => button.addEventListener('click', () => {
  operationView = button.dataset.operation;
  if(operationView==='requests')requestDirectoryFilter='all';
  if(operationView==='customers')customerDirectoryFilter='all';
  document.querySelectorAll('[data-operation]').forEach(item => item.classList.toggle('active', item === button));
  loadOperations();
}));
function openOperationView(view){
  document.querySelectorAll('[data-owner-tab]').forEach(button=>button.classList.toggle('active',button.dataset.ownerTab==='operations'));
  $('[data-owner-messenger]').classList.remove('active');
  document.querySelectorAll('.owner-panel').forEach(panel=>panel.classList.toggle('active',panel.id==='owner-operations'));
  operationView=view;document.querySelectorAll('[data-operation]').forEach(button=>button.classList.toggle('active',button.dataset.operation===view));
  loadOperations().catch(error=>setStatus(error.message||'Private records could not be loaded',true));
}
document.querySelectorAll('[data-metric-route]').forEach(button=>button.addEventListener('click',()=>{
  if(button.dataset.customerFilter)customerDirectoryFilter=button.dataset.customerFilter;
  if(button.dataset.requestFilter)requestDirectoryFilter=button.dataset.requestFilter;
  openOperationView(button.dataset.metricRoute);
}));

function openOwnerMessenger({ updateHash = true, load = true } = {}) {
  document.querySelectorAll('[data-owner-tab]').forEach(button => button.classList.remove('active'));
  $('[data-owner-messenger]').classList.add('active');
  document.querySelectorAll('.owner-panel').forEach(panel => panel.classList.toggle('active', panel.id === 'owner-operations'));
  operationView = 'messages';
  document.querySelectorAll('[data-operation]').forEach(button => button.classList.toggle('active', button.dataset.operation === 'messages'));
  if (updateHash && location.hash !== '#operations:messages') history.replaceState(null, '', '#operations:messages');
  if (load && currentUserId) loadOperations();
}

$('[data-owner-messenger]').addEventListener('click', () => openOwnerMessenger());

function applyOwnerRoute() {
  if(location.hash==='#accounting'){
    document.querySelectorAll('[data-owner-tab]').forEach(button=>button.classList.toggle('active',button.dataset.ownerTab==='accounting'));
    document.querySelectorAll('.owner-panel').forEach(panel=>panel.classList.toggle('active',panel.id==='owner-accounting'));
    return;
  }
  if(location.hash==='#leads'){
    document.querySelectorAll('[data-owner-tab]').forEach(button=>button.classList.toggle('active',button.dataset.ownerTab==='leads'));
    document.querySelectorAll('.owner-panel').forEach(panel=>panel.classList.toggle('active',panel.id==='owner-leads'));
    return;
  }
  if(requestedOwnerApplication&&currentUserRole==='owner'&&location.hash==='#operations:providers'){
    document.querySelectorAll('[data-owner-tab]').forEach(button=>button.classList.toggle('active',button.dataset.ownerTab==='operations'));
    document.querySelectorAll('.owner-panel').forEach(panel=>panel.classList.toggle('active',panel.id==='owner-operations'));
    operationView='providers';
    document.querySelectorAll('[data-operation]').forEach(button=>button.classList.toggle('active',button.dataset.operation==='providers'));
    return;
  }
  if (location.hash === '#operations:messages') { openOwnerMessenger({ updateHash:false, load:false }); return; }
  if (location.hash !== '#operations:requests') return;
  document.querySelectorAll('[data-owner-tab]').forEach(button=>button.classList.toggle('active',button.dataset.ownerTab==='operations'));
  document.querySelectorAll('.owner-panel').forEach(panel=>panel.classList.toggle('active',panel.id==='owner-operations'));
  operationView='requests';
  document.querySelectorAll('[data-operation]').forEach(button=>button.classList.toggle('active',button.dataset.operation==='requests'));
}

const JOB_TIME_ZONE='America/Los_Angeles';
let calendarView='month';
let calendarCursor=new Date();
let calendarData={appointments:[],requests:[],items:[],profiles:[],employees:[]};
let calendarAutoRefreshTimer=null;
const LEAD_STATUSES=['new','contacted','awaiting_response','walkthrough_scheduled','estimate_sent','job_won','job_lost','payment_received'];
const LEAD_STATUS_LABELS={new:'New',contacted:'Contacted',awaiting_response:'Awaiting Response',walkthrough_scheduled:'Walkthrough Scheduled',estimate_sent:'Estimate Sent',job_won:'Job Won',job_lost:'Job Lost',payment_received:'Payment Received'};
const todayLocal=()=>new Date().toLocaleDateString('en-CA');
const formatLeadDate=value=>value?new Date(`${value}T12:00:00`).toLocaleDateString():'—';
function safeListingUrl(value){try{const url=new URL(value);if(url.protocol!=='https:'||url.username||url.password)return null;url.hash='';return url.toString();}catch{return null;}}
function parseLeadCsv(text){
  const rows=[];let row=[],cell='',quoted=false;
  for(let i=0;i<text.length;i++){const ch=text[i];if(quoted){if(ch==='"'&&text[i+1]==='"'){cell+='"';i++;}else if(ch==='"')quoted=false;else cell+=ch;}else if(ch==='"')quoted=true;else if(ch===','){row.push(cell);cell='';}else if(ch==='\n'){row.push(cell);rows.push(row);row=[];cell='';}else if(ch!=='\r')cell+=ch;}
  if(cell.length||row.length){row.push(cell);rows.push(row);}if(rows.length<2)return[];
  const headers=rows.shift().map(value=>value.trim().toLowerCase());
  return rows.filter(values=>values.some(value=>value.trim())).map(values=>Object.fromEntries(headers.map((header,index)=>[header,(values[index]||'').trim()])));
}
function leadCsvRecord(row){
  const note=row.notes||'';const urlCandidate=(row['direct listing link']||row['original website and listing link']||row['original url']||row.url||note.match(/https?:\/\/[^\s<>\"']+/i)?.[0]||'').replace(/[),.;]+$/,'');
  const original_url=safeListingUrl(urlCandidate);if(!original_url)return null;
  const lead_type=(row['residential/commercial']||row['lead type']||'').toLowerCase().startsWith('commercial')?'commercial':'residential';
  const amountText=(row['job value']||'').replace(/[^\d.]/g,'');const amount=Number(amountText);const cents=amountText&&Number.isFinite(amount)&&amount>=0?Math.round(amount*100):null;
  const quoteText=String(row.quote||'').match(/[\d,]+(?:\.\d{1,2})?/g)?.join('').replace(/,/g,'')||'';const quoteAmount=Number(quoteText);const quoteCents=quoteText&&Number.isFinite(quoteAmount)&&quoteAmount>=0?Math.round(quoteAmount*100):null;
  const paid=/^(yes|true|paid)$/i.test(row.paid||'');const contacted=/^(yes|true)$/i.test(row.contacted||'');
  const cadence=note.match(/twice monthly|every two weeks|biweekly|monthly/i)?.[0]||note.match(/recurring/i)?.[0]||'';const frequency=row.frequency||cadence;
  const walkthrough=String(row['walkthrough/estimate']||'').toLowerCase(),quote=String(row.quote||'').trim(),outcome=String(row['won/lost']||'').trim().toLowerCase();
  const quoteActuallySent=quoteCents!==null||/^(yes|sent|estimate sent|quote sent)$/i.test(quote);
  let status='new';if(contacted)status='contacted';if(String(row.response||'').trim())status='awaiting_response';if(walkthrough.includes('scheduled'))status='walkthrough_scheduled';if(quoteActuallySent)status='estimate_sent';if(outcome==='won')status='job_won';if(outcome==='lost')status='job_lost';if(paid)status='payment_received';
  const availabilityText=String(row['availability status']||'').toLowerCase();const explicitVerification=String(row['verification status']||'').toLowerCase();const inferredVerification=/^(verified|unverified|expired|paid_access)$/.test(explicitVerification)?explicitVerification:/expired|deadline passed|not actionable/.test(availabilityText)?'expired':/verified\s+(on|dec)|verified$/.test(availabilityText)?'verified':'unverified';const verificationStatus=inferredVerification;const accessRequirement=['free','paid','unknown'].includes(String(row['access requirement']||'').toLowerCase())?String(row['access requirement']).toLowerCase():'unknown';
  const opportunityTypes=['service_request','vendor_registration','public_solicitation','discussion','employment','unverified'];const opportunityType=opportunityTypes.includes(String(row['opportunity type']||'').toLowerCase())?String(row['opportunity type']).toLowerCase():'service_request';
  const verified=value=>/^(yes|true|verified)$/i.test(String(value||''));
  const permission=String(row['contact permission']||'unknown').toLowerCase();
  const contact_permission=['public_service_inquiry','shared_with_consent','platform_only','unknown'].includes(permission)?permission:'unknown';
  return {source:row.source||'Imported lead tracker',lead_type,opportunity_type:opportunityType,customer_name:row['customer or company name']||row.customer||row.company||'',service:row['service requested']||row.service||'Service not specified',location:row.location||row.city||'Not specified',phone:String(row['phone number']||row.phone||'').trim()||null,email:String(row['email address']||row.email||'').trim().toLowerCase()||null,phone_verified:verified(row['phone verified']),email_verified:verified(row['email verified']),business_name_verified:verified(row['business name verified']),contact_permission,original_url,contact_method:row['contact method']||'',posted_at:/^\d{4}-\d{2}-\d{2}$/.test(row['date posted']||'')?row['date posted']:null,availability_status:row['availability status']||'Unverified',last_verified_at:/^\d{4}-\d{2}-\d{2}$/.test(row['last verified date']||'')?row['last verified date']:null,discovered_at:row['date found']||todayLocal(),deadline:row['application deadline']||row.deadline||null,frequency:frequency||row.frequency||'',status,response:row.response||'',notes:note,quote_cents:quoteCents,job_value_cents:['job_won','payment_received'].includes(status)?cents:null,won_amount_cents:['job_won','payment_received'].includes(status)?cents:null,amount_paid_cents:paid?cents||0:0,verification_status:verificationStatus,access_requirement:accessRequirement};
}
function qualificationForLead(row,today=todayLocal()){
  const name=String(row.customer_name||'').trim();
  const residential=row.lead_type==='residential';
  if(!name||/\b(?:reddit|care\.com|craigslist|nextdoor|unknown|unidentified|household poster|poster|requester|multiple commenters)\b/i.test(name))return{qualified:false,reason:residential?'Customer name is missing or is only a platform identifier':'Business name is missing or is only a platform identifier'};
  if(!residential&&!row.business_name_verified)return{qualified:false,reason:'Business identity has not been verified'};
  if(!row.phone||!row.phone_verified)return{qualified:false,reason:residential?'Verified customer phone is missing':'Verified public business phone is missing'};
  if(!row.email||!row.email_verified)return{qualified:false,reason:residential?'Verified customer email is missing':'Verified public business email is missing'};
  if(residential&&!['public_service_inquiry','shared_with_consent'].includes(row.contact_permission))return{qualified:false,reason:'Residential contact details are not documented as public for this inquiry or shared with consent'};
  if(residential&&row.opportunity_type!=='service_request')return{qualified:false,reason:'Residential lead is not an active service request'};
  if(!residential&&!['service_request','vendor_registration','public_solicitation'].includes(row.opportunity_type))return{qualified:false,reason:'Not an eligible commercial opportunity'};
  if(row.verification_status!=='verified')return{qualified:false,reason:'Opportunity availability is not verified'};
  if(!row.last_verified_at)return{qualified:false,reason:'No recent verification date'};
  if(!String(row.service||'').trim()||/^(service not specified|unknown|not available)$/i.test(String(row.service||'').trim()))return{qualified:false,reason:'Specific service is missing'};
  if(!String(row.location||'').trim()||/^(not specified|unknown|not available)$/i.test(String(row.location||'').trim()))return{qualified:false,reason:'Service location is missing'};
  const verificationAge=(Date.parse(today)-Date.parse(row.last_verified_at))/86400000;
  if(!Number.isFinite(verificationAge)||verificationAge<0||verificationAge>7)return{qualified:false,reason:'Last verification is older than 7 days'};
  if(row.deadline&&row.deadline<today)return{qualified:false,reason:'Application deadline has passed'};
  if(/expired|stale|unconfirmed|not actionable|not active|unavailable|cancelled|closed|deadline passed/i.test(String(row.availability_status||'')))return{qualified:false,reason:'Listing is stale, expired, or not confirmed open'};
  if(!/(active|open|taking requests|accepting requests|available|currently seeking|ongoing)/i.test(String(row.availability_status||'')))return{qualified:false,reason:'Current active status is not confirmed'};
  if(!/(clean|housekeep|janitorial|carpet|upholstery|floor|turnover|maintenance|landscap|water restoration|water damage|window|handyman|pressure wash|tile|grout|electri|hvac|heat pump|mini.?split|heating|air.?conditioning|haul|junk)/i.test(String(row.service||'')))return{qualified:false,reason:'Service is outside Ogreena’s tracked categories'};
  return{qualified:true,reason:residential?'Named customer, verified contact details, active service request, and documented contact permission':'Verified business identity, public business contacts, and active opportunity'};
}
function qualifiedLeadGroups(rows,today=todayLocal()){
  const qualified=[],incomplete=[],seen=new Set();
  for(const row of rows){
    const assessment=qualificationForLead(row,today);
    if(!assessment.qualified){incomplete.push({row,reason:assessment.reason});continue;}
    const name=String(row.customer_name||'').toLowerCase().replace(/[^a-z0-9]/g,'');
    const phone=String(row.phone||'').replace(/\D/g,'');const email=String(row.email||'').trim().toLowerCase();
    const keys=[name&&`name:${name}`,phone&&`phone:${phone}`,email&&`email:${email}`].filter(Boolean);
    if(keys.some(key=>seen.has(key))){incomplete.push({row,reason:'Duplicate qualified business; counted once'});continue;}
    keys.forEach(key=>seen.add(key));qualified.push(row);
  }
  return{qualified,incomplete};
}
function leadCard(row,activity,employees,isOwner,qualification){
  const residentialContactAllowed=row.lead_type!=='residential'||['public_service_inquiry','shared_with_consent'].includes(row.contact_permission);
  const phone=row.phone_verified&&row.phone&&residentialContactAllowed?`<a class="small-btn" href="tel:${escapeHtml(row.phone.replace(/[^+\d]/g,''))}">Call ${escapeHtml(row.phone)}</a>`:'';
  const email=row.email_verified&&row.email&&residentialContactAllowed?`<a class="small-btn" href="mailto:${escapeHtml(row.email)}">Email ${escapeHtml(row.email)}</a>`:'';
  const copyPhone=row.phone&&residentialContactAllowed?`<button class="small-btn" type="button" data-copy-lead-contact="phone" data-copy-value="${escapeHtml(row.phone)}">Copy Phone Number${row.phone_verified?'':' · verify first'}</button>`:'';
  const copyEmail=row.email&&residentialContactAllowed?`<button class="small-btn" type="button" data-copy-lead-contact="email" data-copy-value="${escapeHtml(row.email)}">Copy Email${row.email_verified?'':' · verify first'}</button>`:'';
  const deadlinePassed=Boolean(row.deadline&&row.deadline<todayLocal());
  const availability=String(row.availability_status||'').toLowerCase(),needsRecheck=/stale|recheck|unconfirmed|not actionable/.test(availability),expired=row.verification_status==='expired'||deadlinePassed||/expired/.test(availability);
  const reviewBadge=expired?'<span class="status-pill failed">Expired — do not pursue</span>':needsRecheck||row.verification_status==='unverified'?'<span class="status-pill pending">Needs verification</span>':'';
  const assignedOptions=`<option value="">Unassigned</option>${employees.map(person=>`<option value="${person.user_id}" ${person.user_id===row.assigned_employee_id?'selected':''}>${escapeHtml(person.display_name||'Ogreena staff')}</option>`).join('')}`;
  return `<article class="card business-lead-card" data-lead-card="${row.id}"><div class="lead-card-head"><div><span class="status-pill ${escapeHtml(row.status)}">${escapeHtml(LEAD_STATUS_LABELS[row.status]||row.status)}</span><span class="status-pill ${row.verification_status==='verified'?'paid':'pending'}">${escapeHtml(row.verification_status||'unverified')}</span>${reviewBadge}<h3>${escapeHtml(row.customer_name||'Name not provided')}</h3><p><b>${escapeHtml(row.service)}</b> · ${escapeHtml(row.location)}</p><small class="muted">Qualification: ${escapeHtml(qualification?.reason||'Not assessed')}</small><br><small class="muted">Source: ${escapeHtml(row.source||'Not recorded')}</small></div><a class="small-btn" href="${escapeHtml(row.original_url)}" target="_blank" rel="noopener noreferrer">View Lead</a></div>
  <dl class="lead-details"><div><dt>Lead type</dt><dd>${row.lead_type==='commercial'?'Commercial':'Residential'} · ${escapeHtml(row.opportunity_type||'service_request').replaceAll('_',' ')}</dd></div><div><dt>Contact permission</dt><dd>${escapeHtml((row.contact_permission||'unknown').replaceAll('_',' '))}</dd></div><div><dt>Found</dt><dd>${formatLeadDate(row.discovered_at)}</dd></div><div><dt>Date posted</dt><dd>${formatLeadDate(row.posted_at)}</dd></div><div><dt>Availability</dt><dd>${escapeHtml(row.availability_status||'Unverified')}</dd></div><div><dt>Last verified</dt><dd>${formatLeadDate(row.last_verified_at)}</dd></div><div><dt>Deadline</dt><dd>${formatLeadDate(row.deadline)}</dd></div><div><dt>Frequency</dt><dd>${escapeHtml(row.frequency||'Not specified')}</dd></div><div><dt>Access</dt><dd>${escapeHtml(row.access_requirement||'unknown')}</dd></div><div><dt>Follow-up</dt><dd>${formatLeadDate(row.follow_up_at)}</dd></div>${row.quote_cents!==null?`<div><dt>Estimate</dt><dd>${money(row.quote_cents)}</dd></div>`:''}${row.job_value_cents!==null?`<div><dt>Job value</dt><dd>${money(row.job_value_cents)}</dd></div>`:''}${row.won_amount_cents!==null?`<div><dt>Won value</dt><dd>${money(row.won_amount_cents)}</dd></div>`:''}${row.amount_paid_cents?`<div><dt>Confirmed paid</dt><dd>${money(row.amount_paid_cents)}</dd></div>`:''}</dl>
  ${row.response?`<p><strong>Response:</strong> ${escapeHtml(row.response)}</p>`:''}<div class="editor-actions lead-contact-actions">${phone}${email}${copyPhone}${copyEmail}<span>${row.phone?(residentialContactAllowed?`Public phone: ${escapeHtml(row.phone)}${row.phone_verified?' · verified':' · unverified'}`:'Phone withheld until public or consent-based contact permission is recorded'):'No public phone listed'}</span><span>${row.email?(residentialContactAllowed?`Public email: ${escapeHtml(row.email)}${row.email_verified?' · verified':' · unverified'}`:'Email withheld until public or consent-based contact permission is recorded'):'No public email listed'}</span><div><strong>Contact method:</strong> ${escapeHtml(row.contact_method||'Use original listing')}</div><button class="small-btn primary" type="button" data-lead-contacted="${row.id}">Mark as Contacted</button></div>
  <details class="lead-edit-details"><summary>Update lead, follow-up, and notes</summary><form class="lead-edit-form"><label>Status<select name="status">${LEAD_STATUSES.map(status=>`<option value="${status}" ${row.status===status?'selected':''}>${LEAD_STATUS_LABELS[status]}</option>`).join('')}</select></label><label>Assigned employee<select name="assigned_employee_id">${assignedOptions}</select></label><label>Follow-up date<input name="follow_up_at" type="date" value="${escapeHtml(row.follow_up_at||'')}"></label><label class="lead-notes-label">Response or outcome<textarea name="response" rows="2" maxlength="2000">${escapeHtml(row.response||'')}</textarea></label><label>Phone number<input name="phone" type="tel" maxlength="40" value="${escapeHtml(row.phone||'')}"></label><label>Email address<input name="email" type="email" maxlength="320" value="${escapeHtml(row.email||'')}"></label><label>Residential contact permission<select name="contact_permission"><option value="unknown" ${!row.contact_permission||row.contact_permission==='unknown'?'selected':''}>Not established</option><option value="public_service_inquiry" ${row.contact_permission==='public_service_inquiry'?'selected':''}>Publicly provided for this service inquiry</option><option value="shared_with_consent" ${row.contact_permission==='shared_with_consent'?'selected':''}>Shared with consent</option><option value="platform_only" ${row.contact_permission==='platform_only'?'selected':''}>Platform-only contact; use original listing</option></select></label><label>Direct listing link<input name="original_url" type="url" value="${escapeHtml(row.original_url||'')}"></label><label>Contact method<input name="contact_method" maxlength="1000" value="${escapeHtml(row.contact_method||'')}"></label><label>Opportunity type<select name="opportunity_type">${[['service_request','Service request'],['vendor_registration','Vendor registration'],['public_solicitation','Public solicitation'],['discussion','General discussion'],['employment','Employment listing'],['unverified','Unverified listing']].map(([value,label])=>`<option value="${value}" ${row.opportunity_type===value?'selected':''}>${label}</option>`).join('')}</select></label><label>Date posted<input name="posted_at" type="date" value="${escapeHtml(row.posted_at||'')}"></label><label>Availability status<input name="availability_status" maxlength="240" value="${escapeHtml(row.availability_status||'')}"></label><label>Last verified date<input name="last_verified_at" type="date" value="${escapeHtml(row.last_verified_at||'')}"></label><label>Application deadline<input name="deadline" type="date" value="${escapeHtml(row.deadline||'')}"></label><label>Verification<select name="verification_status"><option value="unverified" ${row.verification_status==='unverified'?'selected':''}>Unverified</option><option value="verified" ${row.verification_status==='verified'?'selected':''}>Verified</option><option value="expired" ${row.verification_status==='expired'?'selected':''}>Expired listing</option><option value="paid_access" ${row.verification_status==='paid_access'?'selected':''}>Paid access required</option></select></label><label>Access requirement<select name="access_requirement"><option value="unknown" ${row.access_requirement==='unknown'?'selected':''}>Unknown</option><option value="free" ${row.access_requirement==='free'?'selected':''}>Free</option><option value="paid" ${row.access_requirement==='paid'?'selected':''}>Paid</option></select></label><label>Estimate sent ($)<input name="quote_dollars" type="number" min="0" step="0.01" value="${row.quote_cents===null?'':(row.quote_cents/100).toFixed(2)}"></label><label>Job value ($)<input name="job_value_dollars" type="number" min="0" step="0.01" value="${row.job_value_cents===null?'':(row.job_value_cents/100).toFixed(2)}"></label><label>Job won value ($)<input name="won_dollars" type="number" min="0" step="0.01" value="${row.won_amount_cents===null?'':(row.won_amount_cents/100).toFixed(2)}"></label><label>Confirmed paid ($)<input name="paid_dollars" type="number" min="0" step="0.01" value="${(row.amount_paid_cents/100).toFixed(2)}"></label><label class="lead-notes-label">Notes<textarea name="notes" rows="3" maxlength="4000">${escapeHtml(row.notes||'')}</textarea></label><label>Contact history entry<textarea name="activity_note" rows="2" maxlength="1000" placeholder="Record a call, email, response, or follow-up"></textarea></label><div class="editor-actions"><button class="small-btn" type="submit">Save Updates</button><button class="small-btn" type="button" data-schedule-followup="${row.id}">Schedule Follow-Up</button><button class="small-btn" type="button" data-add-lead-note="${row.id}">Add Note to History</button></div></form></details>
  <details class="lead-history"><summary>Contact history (${activity.length})</summary><ol>${activity.map(event=>`<li><time>${escapeHtml(new Date(event.created_at).toLocaleString())}</time> · ${escapeHtml(event.event_type.replaceAll('_',' '))}${event.summary?`: ${escapeHtml(event.summary)}`:''}</li>`).join('')||'<li>No activity recorded yet.</li>'}</ol></details>
  ${isOwner?`${row.lead_type==='commercial'?`<label class="lead-verify"><input type="checkbox" data-lead-business-name-verified="${row.id}" ${row.business_name_verified?'checked':''} ${row.customer_name?'':'disabled'}> Confirm business name was verified</label>`:''}<label class="lead-verify"><input type="checkbox" data-lead-phone-verified="${row.id}" ${row.phone_verified?'checked':''} ${row.phone?'':'disabled'}> Confirm phone was verified</label><label class="lead-verify"><input type="checkbox" data-lead-email-verified="${row.id}" ${row.email_verified?'checked':''} ${row.email?'':'disabled'}> Confirm email was verified</label>`:''}
  </article>`;
}
async function loadBusinessLeads(){
  const list=$('#businessLeadsList');list.innerHTML='<p class="empty-state">Loading private leads…</p>';
  const [leadsResult,activityResult,employeesResult,ownerResult,runsResult]=await Promise.all([
    supabase.from('business_leads').select('*').order('discovered_at',{ascending:false}).order('created_at',{ascending:false}),
    supabase.from('business_lead_activity').select('*').order('created_at',{ascending:false}).limit(500),
    supabase.from('user_roles').select('user_id').eq('role','employee'),
    supabase.rpc('is_ogreena_owner'),
    supabase.from('business_lead_sync_runs').select('created_at,source,inserted_count,duplicate_count,error_count,last_error,status').order('created_at',{ascending:false}).limit(1)
  ]);
  leadRows=requireOk(leadsResult)||[];const activity=requireOk(activityResult)||[],employeeIds=requireOk(employeesResult)||[],isOwner=Boolean(requireOk(ownerResult));
  const profiles=employeeIds.length?requireOk(await supabase.from('profiles').select('id,display_name').in('id',employeeIds.map(row=>row.user_id)))||[]:[];const profileMap=Object.fromEntries(profiles.map(person=>[person.id,person.display_name]));const employees=employeeIds.map(person=>({user_id:person.user_id,display_name:profileMap[person.user_id]}));
  const grouped=activity.reduce((map,event)=>{(map[event.lead_id]||=[]).push(event);return map;},{});
  const today=todayLocal(),soon=new Date();soon.setDate(soon.getDate()+7);const soonDay=soon.toLocaleDateString('en-CA');
  const residentialRows=leadRows.filter(row=>row.lead_type==='residential'),commercialRows=leadRows.filter(row=>row.lead_type==='commercial');
  const residentialGroups=qualifiedLeadGroups(residentialRows,today),commercialGroups=qualifiedLeadGroups(commercialRows,today);
  $('#residentialLeadCount').textContent=String(residentialGroups.qualified.length);
  $('#commercialLeadCount').textContent=String(commercialGroups.qualified.length);
  const activeGroups=leadCategory==='commercial'?commercialGroups:residentialGroups;
  const {qualified,incomplete}=activeGroups;const count=(predicate)=>qualified.filter(predicate).length;
  const stats=[['Qualified '+(leadCategory==='commercial'?'commercial':'residential')+' leads',qualified.length],['New qualified today',count(row=>row.discovered_at===today&&row.status==='new')],['Incomplete / excluded listings',incomplete.length],['Contacted qualified',count(row=>row.status!=='new')],['Upcoming qualified follow-ups',count(row=>row.follow_up_at&&row.follow_up_at>=today&&row.follow_up_at<=soonDay)],['Estimates actually sent',count(row=>row.status==='estimate_sent')],['Jobs won',count(row=>['job_won','payment_received'].includes(row.status))],['Confirmed revenue',money(qualified.filter(row=>row.status==='payment_received').reduce((sum,row)=>sum+Number(row.amount_paid_cents||0),0))]];
  $('#leadMetrics').innerHTML=stats.map(([label,value])=>`<article class="card lead-metric"><span>${escapeHtml(label)}</span><strong>${escapeHtml(value)}</strong></article>`).join('');
  const lastRun=requireOk(runsResult)?.[0];$('#leadSyncStatus').textContent=lastRun?`Last lead update: ${new Date(lastRun.created_at).toLocaleString()} · ${lastRun.source} · ${lastRun.inserted_count} added · ${lastRun.duplicate_count} existing leads refreshed or duplicates ignored · ${lastRun.error_count} errors${lastRun.last_error?` · ${lastRun.last_error}`:''}${lastRun.status==='error'?' · Sync failed':''}`:'No lead import has run yet. Daily source discovery is not connected.';
  if(isOwner)await loadLeadStaffAccess();
  const filterForm=$('[data-lead-filters]'),filters=new FormData(filterForm),query=String(filters.get('search')||'').toLowerCase(),status=filters.get('status'),followup=filters.get('followup');
  const matches=row=>{const haystack=[row.customer_name,row.service,row.location,row.source].join(' ').toLowerCase();if(query&&!haystack.includes(query))return false;if(status&&row.status!==status)return false;if(followup==='upcoming'&&!(row.follow_up_at>=today&&row.follow_up_at<=soonDay))return false;if(followup==='overdue'&&!(row.follow_up_at&&row.follow_up_at<today&&!['job_won','job_lost','payment_received'].includes(row.status)))return false;return true;};
  const order=(a,b)=>(a.status==='new'?0:1)-(b.status==='new'?0:1)||String(b.discovered_at||'').localeCompare(String(a.discovered_at||''))||String(b.created_at||'').localeCompare(String(a.created_at||''));
  const qualifiedRows=qualified.filter(matches).sort(order),incompleteRows=incomplete.filter(entry=>matches(entry.row)).sort((a,b)=>order(a.row,b.row));
  const cards=items=>items.map(entry=>{const row=entry.row||entry;return leadCard(row,(grouped[row.id]||[]).slice(0,10).reverse(),employees,isOwner,entry.row?entry:null);}).join('');
  const categoryName=leadCategory==='commercial'?'commercial':'residential';
  list.innerHTML=`<section aria-labelledby="qualifiedLeadsHeading"><h3 id="qualifiedLeadsHeading">Qualified ${categoryName} leads (${qualified.length})</h3><p class="muted">${categoryName==='residential'?'Requires a named customer, verified phone and email, active service request, location, and documented public or consent-based contact permission. No business name is required.':'Requires a verified business name, verified public phone and email, service, location, and an active opportunity.'} Duplicate listings count once.</p>${cards(qualifiedRows)||'<p class="empty-state">No qualified '+categoryName+' leads match these filters.</p>'}</section><details class="incomplete-leads"><summary>Incomplete / excluded '+categoryName+' opportunities ('+incomplete.length+')</summary><p class="muted">Retained for reference but excluded from qualified totals.</p>${cards(incompleteRows)||'<p class="empty-state">No incomplete opportunities match these filters.</p>'}</details>`;
  bindLeadCardActions(list);
  if(isOwner&&leadCategory==='incoming')await loadIncomingCustomerLeads();
}
async function loadLeadStaffAccess(){
  const card=$('[data-lead-staff-access]');card.hidden=false;const target=$('#leadStaffList');target.innerHTML='<p class="muted">Loading employee access…</p>';
  const [rolesResult,profilesResult,accessResult]=await Promise.all([supabase.from('user_roles').select('user_id').eq('role','employee'),supabase.from('profiles').select('id,display_name'),supabase.from('business_lead_staff_access').select('employee_id,active')]);
  const roles=requireOk(rolesResult)||[],profiles=Object.fromEntries((requireOk(profilesResult)||[]).map(row=>[row.id,row.display_name])),access=Object.fromEntries((requireOk(accessResult)||[]).map(row=>[row.employee_id,row.active]));
  target.innerHTML=table(['Employee','Lead access'],roles.map(role=>`<tr><td>${escapeHtml(profiles[role.user_id]||'Ogreena worker')}</td><td><label><input type="checkbox" data-lead-staff="${role.user_id}" ${access[role.user_id]?'checked':''}> Authorized for Leads</label></td></tr>`));
  target.querySelectorAll('[data-lead-staff]').forEach(input=>input.addEventListener('change',()=>run('Updating private leads access',async()=>{requireOk(await supabase.rpc('set_business_lead_staff_access',{target_employee_id:input.dataset.leadStaff,allow_access:input.checked}));setStatus('Lead access updated');})));
}
function bindLeadCardActions(root){
  root.querySelectorAll('[data-copy-lead-contact]').forEach(button=>button.addEventListener('click',async()=>{try{await navigator.clipboard.writeText(button.dataset.copyValue);setStatus(`${button.dataset.copyLeadContact==='phone'?'Phone number':'Email address'} copied`);}catch{setStatus('Copy failed. Select and copy the contact details shown on the lead.',true);}}));
  root.querySelectorAll('[data-lead-contacted]').forEach(button=>button.addEventListener('click',()=>run('Recording prospect contact',async()=>{const id=button.dataset.leadContacted;requireOk(await supabase.from('business_leads').update({status:'contacted',updated_at:new Date().toISOString()}).eq('id',id));requireOk(await supabase.from('business_lead_activity').insert({lead_id:id,event_type:'contacted',summary:'Marked as contacted by staff'}));await loadBusinessLeads();})));
  root.querySelectorAll('[data-lead-business-name-verified],[data-lead-phone-verified],[data-lead-email-verified]').forEach(input=>input.addEventListener('change',()=>run('Updating lead verification',async()=>{const id=input.dataset.leadPhoneVerified||input.dataset.leadEmailVerified||input.dataset.leadBusinessNameVerified;const changes=input.dataset.leadPhoneVerified?{phone_verified:input.checked}:input.dataset.leadEmailVerified?{email_verified:input.checked}:{business_name_verified:input.checked};requireOk(await supabase.from('business_leads').update({...changes,updated_at:new Date().toISOString()}).eq('id',id));await loadBusinessLeads();})));
  root.querySelectorAll('.lead-edit-form').forEach(form=>form.addEventListener('submit',event=>{event.preventDefault();const id=form.closest('[data-lead-card]').dataset.leadCard;run('Saving lead updates',async()=>{const values=new FormData(form),dollars=(key)=>{const value=values.get(key);return value===''?null:Math.round(Number(value)*100);},summary=String(values.get('activity_note')||'').trim(),prior=leadRows.find(row=>row.id===id),followup=values.get('follow_up_at')||null;const changes={status:values.get('status'),assigned_employee_id:values.get('assigned_employee_id')||null,follow_up_at:followup,response:String(values.get('response')||'').trim(),verification_status:values.get('verification_status'),access_requirement:values.get('access_requirement'),contact_permission:values.get('contact_permission')||'unknown',phone:String(values.get('phone')||'').trim()||null,email:String(values.get('email')||'').trim().toLowerCase()||null,original_url:safeListingUrl(values.get('original_url'))||prior.original_url,contact_method:String(values.get('contact_method')||'').trim(),opportunity_type:values.get('opportunity_type'),posted_at:values.get('posted_at')||null,availability_status:String(values.get('availability_status')||'').trim(),last_verified_at:values.get('last_verified_at')||null,deadline:values.get('deadline')||null,quote_cents:dollars('quote_dollars'),job_value_cents:dollars('job_value_dollars'),won_amount_cents:dollars('won_dollars'),amount_paid_cents:dollars('paid_dollars')||0,notes:String(values.get('notes')||'').trim(),updated_at:new Date().toISOString()};requireOk(await supabase.from('business_leads').update(changes).eq('id',id));if(summary)requireOk(await supabase.from('business_lead_activity').insert({lead_id:id,event_type:'note',summary}));if(followup&&followup!==prior?.follow_up_at)requireOk(await supabase.from('business_lead_activity').insert({lead_id:id,event_type:'follow_up_scheduled',summary:`Follow-up scheduled for ${followup}`}));await loadBusinessLeads();});}));
  root.querySelectorAll('[data-schedule-followup]').forEach(button=>button.addEventListener('click',()=>{const form=button.closest('form'),input=form.elements.follow_up_at;if(!input.value){input.focus();setStatus('Choose a follow-up date first',true);return;}form.requestSubmit();}));
  root.querySelectorAll('[data-add-lead-note]').forEach(button=>button.addEventListener('click',()=>{const form=button.closest('form'),input=form.elements.activity_note;if(!input.value.trim()){input.focus();setStatus('Enter a contact-history note first',true);return;}form.requestSubmit();}));
}
document.querySelector('[data-lead-filters]').addEventListener('input',()=>loadBusinessLeads().catch(error=>setStatus(error.message,true)));
document.querySelector('[data-import-leads]').addEventListener('click',()=>document.querySelector('[data-lead-csv]').click());
document.querySelector('[data-lead-csv]').addEventListener('change',event=>{const file=event.target.files?.[0];if(!file)return;run('Importing lead tracker',async()=>{let logged=false;try{if(file.size>2*1024*1024)throw new Error('Lead CSV must be 2 MB or smaller');const parsed=parseLeadCsv(await file.text()),records=parsed.map(leadCsvRecord).filter(Boolean),skipped=parsed.length-records.length;if(!records.length)throw new Error('No CSV rows with valid HTTPS original listing links were found');const unique=new Map(records.map(row=>[row.original_url.toLowerCase(),row]));const deduped=[...unique.values()];const existing=requireOk(await supabase.from('business_leads').select('id,original_url').in('original_url',deduped.map(row=>row.original_url)))||[];const existingMap=Object.fromEntries(existing.map(row=>[row.original_url.toLowerCase(),row]));const existingRows=deduped.filter(row=>existingMap[row.original_url.toLowerCase()]);const refreshFields=['customer_name','service','location','phone','email','phone_verified','email_verified','business_name_verified','contact_method','opportunity_type','posted_at','availability_status','last_verified_at','deadline'];await Promise.all(existingRows.map(row=>{const changes={};for(const key of refreshFields){if(row[key]!==null&&row[key]!==undefined&&row[key]!=='')changes[key]=row[key];}if(!Object.keys(changes).length)return Promise.resolve();return supabase.from('business_leads').update({...changes,updated_at:new Date().toISOString()}).eq('id',existingMap[row.original_url.toLowerCase()].id).then(requireOk);}));const newRows=deduped.filter(row=>!existingMap[row.original_url.toLowerCase()]);const upsertResult=requireOk(await supabase.from('business_leads').upsert(newRows,{onConflict:'source_key',ignoreDuplicates:true}).select('id'))||[];const insertedCount=upsertResult.length,duplicateCount=records.length-insertedCount;requireOk(await supabase.from('business_lead_sync_runs').insert({source:file.name,inserted_count:insertedCount,duplicate_count:duplicateCount,error_count:skipped,status:skipped?'partial':'complete',last_error:skipped?skipped+' rows skipped because listing URLs were missing or invalid':null}));logged=true;event.target.value='';await loadBusinessLeads();}catch(error){if(!logged){try{await supabase.from('business_lead_sync_runs').insert({source:file.name,inserted_count:0,duplicate_count:0,error_count:1,status:'error',last_error:String(error.message||error).slice(0,1000)});}catch{}}throw error;}});});
document.querySelector('[data-new-lead]').addEventListener('click',()=>{const dialog=$('[data-lead-dialog]'),form=$('[data-lead-form]');form.reset();form.elements.discovered_at.value=todayLocal();dialog.showModal();});
document.querySelector('[data-close-lead-dialog]').addEventListener('click',()=> $('[data-lead-dialog]').close());
document.querySelector('[data-log-incoming-call]').addEventListener('click',()=>{const form=$('[data-incoming-call-form]');form.reset();$('[data-incoming-call-dialog]').showModal();});
document.querySelector('[data-close-incoming-call]').addEventListener('click',()=> $('[data-incoming-call-dialog]').close());
document.querySelector('[data-incoming-call-form]').addEventListener('submit',event=>{event.preventDefault();run('Saving incoming phone inquiry',async()=>{if(currentUserRole!=='owner')throw new Error('Only an authorized owner can log incoming phone inquiries.');const form=event.currentTarget,values=new FormData(form),phone=String(values.get('phone')||'').trim(),email=String(values.get('email')||'').trim().toLowerCase();if(!phone&&!email)throw new Error('Enter a phone number or email provided by the caller.');requireOk(await supabase.from('incoming_customer_phone_calls').insert({contact_name:String(values.get('contact_name')||'').trim()||'Name not provided',phone:phone||null,email:email||null,service:String(values.get('service')||'').trim(),location:String(values.get('location')||'').trim(),notes:String(values.get('notes')||'').trim(),follow_up_at:values.get('follow_up_at')||null,created_by:currentUserId}));$('[data-incoming-call-dialog]').close();await loadIncomingCustomerLeads();});});
document.querySelector('[data-lead-form]').addEventListener('submit',event=>{event.preventDefault();run('Saving business lead',async()=>{const values=new FormData(event.currentTarget),original_url=safeListingUrl(values.get('original_url'));if(!original_url)throw new Error('Use a valid HTTPS listing URL');const row={customer_name:String(values.get('customer_name')||'').trim(),lead_type:values.get('lead_type'),opportunity_type:values.get('opportunity_type'),service:String(values.get('service')||'').trim(),location:String(values.get('location')||'').trim(),phone:String(values.get('phone')||'').trim()||null,email:String(values.get('email')||'').trim().toLowerCase()||null,contact_permission:String(values.get('contact_permission')||'unknown'),original_url,contact_method:String(values.get('contact_method')||'').trim(),posted_at:values.get('posted_at')||null,availability_status:String(values.get('availability_status')||'').trim()||'Unverified',last_verified_at:values.get('last_verified_at')||null,discovered_at:values.get('discovered_at'),deadline:values.get('deadline')||null,frequency:String(values.get('frequency')||'').trim(),follow_up_at:values.get('follow_up_at')||null,notes:String(values.get('notes')||'').trim(),source:'Owner dashboard',status:'new',verification_status:'unverified',access_requirement:'unknown'};requireOk(await supabase.from('business_leads').insert(row));$('[data-lead-dialog]').close();await loadBusinessLeads();});});

const laDateFormatter=new Intl.DateTimeFormat('en-CA',{timeZone:JOB_TIME_ZONE,year:'numeric',month:'2-digit',day:'2-digit'});
const laTimeFormatter=new Intl.DateTimeFormat('en-US',{timeZone:JOB_TIME_ZONE,hour:'numeric',minute:'2-digit'});
const laFullFormatter=new Intl.DateTimeFormat('en-US',{timeZone:JOB_TIME_ZONE,weekday:'short',month:'short',day:'numeric',year:'numeric'});
function laDateKey(value){const parts=Object.fromEntries(laDateFormatter.formatToParts(new Date(value)).filter(part=>part.type!=='literal').map(part=>[part.type,part.value]));return `${parts.year}-${parts.month}-${parts.day}`;}
function dateKey(date){return date.toISOString().slice(0,10);}
function addDays(date,days){const copy=new Date(date);copy.setUTCDate(copy.getUTCDate()+days);return copy;}
function calendarDate(key){return new Date(`${key}T12:00:00Z`);}
function startOfWeek(date){const copy=calendarDate(dateKey(date));const weekday=copy.getUTCDay();return addDays(copy,-weekday);}
function laLocalToIso(value){
  const match=/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(value||'');if(!match)throw new Error('Choose a valid date and time.');
  const desired=Date.UTC(+match[1],+match[2]-1,+match[3],+match[4],+match[5]);let instant=desired;
  const formatter=new Intl.DateTimeFormat('en-US',{timeZone:JOB_TIME_ZONE,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
  for(let i=0;i<3;i++){const parts=Object.fromEntries(formatter.formatToParts(new Date(instant)).filter(part=>part.type!=='literal').map(part=>[part.type,part.value]));const shown=Date.UTC(+parts.year,+parts.month-1,+parts.day,+parts.hour,+parts.minute);instant+=desired-shown;}
  return new Date(instant).toISOString();
}
function toDateTimeLocal(value){if(!value)return'';const parts=Object.fromEntries(new Intl.DateTimeFormat('en-US',{timeZone:JOB_TIME_ZONE,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(new Date(value)).filter(part=>part.type!=='literal').map(part=>[part.type,part.value]));return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}`;}
function calendarRange(){
  if(calendarView==='day'){const start=calendarDate(dateKey(calendarCursor));return{start,end:addDays(start,1),days:[start]};}
  if(calendarView==='week'){const start=startOfWeek(calendarCursor);return{start,end:addDays(start,7),days:Array.from({length:7},(_,i)=>addDays(start,i))};}
  const first=new Date(Date.UTC(calendarCursor.getUTCFullYear(),calendarCursor.getUTCMonth(),1,12));const start=addDays(first,-first.getUTCDay());return{start,end:addDays(start,42),days:Array.from({length:42},(_,i)=>addDays(start,i))};
}
function calendarJobCard(appointment,request,items,names){
  const services=items.map(item=>item.item_name||item.service_name).join(', ')||request?.service_slug?.replaceAll('-',' ')||'Ogreena service';
  const worker=appointment.employee_id?names[appointment.employee_id]||'Assigned worker':'Unassigned';
  const label=`${laTimeFormatter.format(new Date(appointment.starts_at))}, ${services}, ${request?.customer_name||'Customer'}, ${worker}, ${appointment.status}`;
  return `<button class="calendar-job status-${escapeHtml(appointment.status)}" type="button" data-calendar-job="${appointment.id}" aria-label="${escapeHtml(label)}"><strong><time>${escapeHtml(laTimeFormatter.format(new Date(appointment.starts_at)))}</time><span class="calendar-service">${escapeHtml(services)}</span></strong><span>${escapeHtml(request?.customer_name||'Customer')} · ${escapeHtml(request?.customer_phone||'No phone')}</span><span>${escapeHtml(request?.service_address||'Address unavailable')}</span><span>${escapeHtml(worker)} · ${escapeHtml(appointment.status)}</span></button>`;
}
function renderJobCalendar(){
  const {start,end,days}=calendarRange(),visibleDates=new Set(days.map(dateKey)),appointments=calendarData.appointments.filter(item=>visibleDates.has(laDateKey(item.starts_at))),requestMap=Object.fromEntries(calendarData.requests.map(row=>[row.id,row])),names=Object.fromEntries(calendarData.profiles.map(row=>[row.id,row.display_name||'Ogreena worker'])),itemsByRequest=calendarData.items.reduce((groups,row)=>{(groups[row.request_id]||=[]).push(row);return groups;},{});
  const grouped=appointments.reduce((groups,row)=>{(groups[laDateKey(row.starts_at)]||=[]).push(row);return groups;},{});
  $('#calendarTitle').textContent=calendarView==='month'?new Intl.DateTimeFormat('en-US',{timeZone:JOB_TIME_ZONE,month:'long',year:'numeric'}).format(calendarCursor):calendarView==='day'?laFullFormatter.format(calendarCursor):`${new Intl.DateTimeFormat('en-US',{timeZone:JOB_TIME_ZONE,month:'short',day:'numeric'}).format(start)} – ${new Intl.DateTimeFormat('en-US',{timeZone:JOB_TIME_ZONE,month:'short',day:'numeric',year:'numeric'}).format(addDays(end,-1))}`;
  $('#jobCalendarGrid').className=`job-calendar-grid ${calendarView}`;
  const activeRequests=new Set(calendarData.appointments.filter(row=>row.status!=='cancelled').map(row=>row.request_id));
  const pending=calendarData.requests.filter(row=>!activeRequests.has(row.id)&&!['completed','cancelled'].includes(row.status));
  const weekdayHeaders=calendarView==='month'?['Sun','Mon','Tue','Wed','Thu','Fri','Sat'].map(day=>`<div class="calendar-weekday" aria-hidden="true">${day}</div>`).join(''):'';
  $('#jobCalendarGrid').innerHTML=weekdayHeaders+days.map(day=>{const key=dateKey(day),jobs=(grouped[key]||[]).sort((a,b)=>new Date(a.starts_at)-new Date(b.starts_at)),outside=calendarView==='month'&&day.getUTCMonth()!==calendarCursor.getUTCMonth();return `<section class="calendar-day ${key===laDateKey(new Date())?'today':''} ${outside?'outside-month':''}" data-calendar-date="${key}"><h4><span class="calendar-long-date">${new Intl.DateTimeFormat('en-US',{timeZone:'UTC',weekday:calendarView==='month'?undefined:'short',month:calendarView==='month'?undefined:'short',day:'numeric'}).format(day)}</span></h4>${jobs.map(job=>calendarJobCard(job,requestMap[job.request_id],itemsByRequest[job.request_id]||[],names)).join('')}${!jobs.length&&calendarView!=='month'?'<p class="muted">No jobs</p>':''}${pending.length&&!outside?`<button class="calendar-add-job" type="button" data-calendar-empty-date="${key}" aria-label="Schedule a pending request on ${key}">+</button>`:''}</section>`;}).join('');
  $('#pendingJobList').innerHTML=pending.map(row=>`<article class="pending-job"><div><strong>${escapeHtml(row.customer_name||'Customer')} · ${escapeHtml(row.service_slug.replaceAll('-',' '))}</strong><span>${escapeHtml(row.customer_phone||'No phone')} · ${escapeHtml(row.service_address||'Address unavailable')}</span><small>${escapeHtml((itemsByRequest[row.id]||[]).map(item=>item.item_name).join(', ')||row.summary)}</small></div><button class="small-btn primary" type="button" data-schedule-pending="${row.id}">Schedule</button></article>`).join('')||'<p class="muted">No pending requests.</p>';
  document.querySelectorAll('[data-calendar-job]').forEach(button=>button.addEventListener('click',()=>openJobSchedule(calendarData.appointments.find(row=>row.id===button.dataset.calendarJob))));
  document.querySelectorAll('[data-calendar-empty-date]').forEach(button=>button.addEventListener('click',()=>openJobSchedule(null,null,button.dataset.calendarEmptyDate)));
  document.querySelectorAll('[data-schedule-pending]').forEach(button=>button.addEventListener('click',()=>openJobSchedule(null,button.dataset.schedulePending)));
}
async function loadJobCalendar(){
  const [appointments,requests,items,profiles,employees]=await Promise.all([supabase.from('appointments').select('*').order('starts_at'),supabase.from('service_requests').select('*').order('created_at',{ascending:false}),supabase.from('service_request_items').select('*').order('created_at'),supabase.from('profiles').select('id,display_name'),supabase.from('user_roles').select('user_id').eq('role','employee')]);
  calendarData={appointments:requireOk(appointments)||[],requests:requireOk(requests)||[],items:requireOk(items)||[],profiles:requireOk(profiles)||[],employees:requireOk(employees)||[]};renderJobCalendar();
  if(!calendarAutoRefreshTimer)calendarAutoRefreshTimer=setInterval(()=>{if(!document.hidden&&$('#owner-calendar').classList.contains('active')&&!$('#jobScheduleDialog').open)loadJobCalendar().catch(()=>{});},30000);
}
function openJobSchedule(appointment,requestId,dateKeyValue){
  const form=$('#jobScheduleForm'),activeRequests=new Set(calendarData.appointments.filter(row=>row.status!=='cancelled'&&row.id!==appointment?.id).map(row=>row.request_id)),available=appointment?calendarData.requests.filter(row=>row.id===appointment.request_id):calendarData.requests.filter(row=>!activeRequests.has(row.id)&&!['completed','cancelled'].includes(row.status)),selectedId=requestId||appointment?.request_id||available[0]?.id||'',names=Object.fromEntries(calendarData.profiles.map(row=>[row.id,row.display_name||'Ogreena worker']));
  form.elements.schedule_id.value=appointment?.id||'';form.elements.request_id.innerHTML=available.map(row=>`<option value="${row.id}" ${row.id===selectedId?'selected':''}>${escapeHtml(row.customer_name||'Customer')} — ${escapeHtml(row.service_slug.replaceAll('-',' '))}</option>`).join('');
  const startValue=appointment?.starts_at?toDateTimeLocal(appointment.starts_at):dateKeyValue?`${dateKeyValue}T09:00`:'';const endValue=appointment?.ends_at?toDateTimeLocal(appointment.ends_at):dateKeyValue?`${dateKeyValue}T10:00`:'';
  form.elements.starts_at.value=startValue;form.elements.ends_at.value=endValue;form.elements.status.value=appointment?.status||'confirmed';form.elements.employee_id.innerHTML='<option value="">Unassigned</option>'+calendarData.employees.map(row=>`<option value="${row.user_id}" ${row.user_id===appointment?.employee_id?'selected':''}>${escapeHtml(names[row.user_id]||'Employee')}</option>`).join('');
  const updateDetails=()=>{const request=calendarData.requests.find(row=>row.id===form.elements.request_id.value),items=calendarData.items.filter(row=>row.request_id===request?.id),worker=appointment?.employee_id?names[appointment.employee_id]||'Assigned worker':'Unassigned';$('#jobScheduleSummary').innerHTML=request?`<dl><div><dt>Customer</dt><dd>${escapeHtml(request.customer_name||'Customer')}</dd></div><div><dt>Phone</dt><dd>${escapeHtml(request.customer_phone||'No phone saved')}</dd></div><div><dt>Property</dt><dd>${escapeHtml(request.service_address||'Address unavailable')}</dd></div><div><dt>Services</dt><dd>${escapeHtml(items.map(item=>item.item_name||item.service_name).join(', ')||request.summary||request.service_slug.replaceAll('-',' '))}</dd></div><div><dt>Assigned worker</dt><dd>${escapeHtml(worker)}</dd></div><div><dt>Status</dt><dd>${escapeHtml(appointment?.status||request.status||'submitted')}</dd></div></dl>`:'<p>No pending customer request is available for this date.</p>';};
  form.elements.request_id.onchange=updateDetails;updateDetails();$('#jobScheduleStatus').textContent='';$('#jobScheduleDialog').showModal();
}
document.querySelectorAll('[data-calendar-view]').forEach(button=>button.addEventListener('click',()=>{calendarView=button.dataset.calendarView;document.querySelectorAll('[data-calendar-view]').forEach(item=>item.classList.toggle('active',item===button));renderJobCalendar();}));
document.querySelectorAll('[data-calendar-move]').forEach(button=>button.addEventListener('click',()=>{const direction=button.dataset.calendarMove==='next'?1:-1;calendarCursor=calendarView==='month'?new Date(Date.UTC(calendarCursor.getUTCFullYear(),calendarCursor.getUTCMonth()+direction,1,12)):addDays(calendarCursor,direction*(calendarView==='week'?7:1));renderJobCalendar();}));
$('[data-calendar-today]').addEventListener('click',()=>{calendarCursor=new Date();renderJobCalendar();});
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&$('#owner-calendar').classList.contains('active')&&!$('#jobScheduleDialog').open)loadJobCalendar().catch(()=>{});});
$('[data-close-job-dialog]').addEventListener('click',()=>$('#jobScheduleDialog').close());
$('#jobScheduleForm').addEventListener('submit',event=>{event.preventDefault();const form=event.currentTarget,values=Object.fromEntries(new FormData(form)),status=$('#jobScheduleStatus');status.textContent='Saving job…';run('Saving scheduled job',async()=>{const result=await supabase.rpc('manage_job_schedule',{schedule_id:values.schedule_id||null,target_request_id:values.request_id,assigned_worker_id:values.employee_id||null,scheduled_start:laLocalToIso(values.starts_at),scheduled_end:laLocalToIso(values.ends_at),schedule_status:values.status});requireOk(result);$('#jobScheduleDialog').close();loadedOwnerSections.delete('operations');await loadJobCalendar();}).catch(error=>{status.textContent=error.message||'The job could not be scheduled.';});});

function productRow(product) {
  const draft = product.draft_data || {};
  return `<form class="editor-row" data-product="${escapeHtml(product.id)}"><label>Name<input name="name" value="${escapeHtml(draft.name ?? product.name)}" required></label><label>Size<input name="size" value="${escapeHtml(draft.size ?? product.size)}" required></label><label>Price<input name="price" type="number" min="0" step="0.01" value="${((draft.price_cents ?? product.price_cents) / 100).toFixed(2)}" required></label><label>Order<input name="order" type="number" min="1" value="${Number(product.display_order) || 1}" required></label><label class="wide">Photo path<input name="image_path" value="${escapeHtml(draft.image_path ?? product.image_path)}" required></label><label>Available<select name="visible"><option value="true" ${(draft.visible ?? product.visible) ? 'selected':''}>Yes</option><option value="false" ${!(draft.visible ?? product.visible) ? 'selected':''}>No</option></select></label><label class="wide">Description<textarea name="description" rows="2">${escapeHtml(draft.description ?? product.description ?? '')}</textarea></label><fieldset class="wide square-link-editor"><legend>Square Checkout</legend><label>Square Payment Link<input name="square_payment_link" type="url" inputmode="url" autocomplete="off" placeholder="https://square.link/u/..." value="${escapeHtml(product.square_payment_link || '')}"></label><div class="editor-actions"><button class="small-btn" type="button" data-save-square-link>Save Payment Link</button><button class="small-btn" type="button" data-preview-square-link>Preview Link</button><span class="muted">Saving this link does not activate public Buy Now.</span></div></fieldset><div class="wide editor-actions"><button class="small-btn" type="submit">Save Draft</button><button class="small-btn primary" type="button" data-publish-product>Publish</button><button class="small-btn danger" type="button" data-remove-product>Remove</button><span class="muted">${draft.name !== undefined ? 'Draft saved' : 'Published'}</span></div></form>`;
}

function validatedSquarePaymentLink(value) {
  let url;
  try { url = new URL(String(value || '').trim()); } catch { throw new Error('Enter a valid Square HTTPS payment link.'); }
  const shortLink = url.hostname === 'square.link' && /^\/u\/[A-Za-z0-9]+\/?$/.test(url.pathname);
  const hostedCheckout = url.hostname === 'checkout.square.site' && /^\/merchant\/[A-Za-z0-9_-]+\/order\/[A-Za-z0-9_-]+\/?$/.test(url.pathname);
  if (url.protocol !== 'https:' || url.username || url.password || url.hash || (!shortLink && !hostedCheckout)) throw new Error('Use a legitimate HTTPS Square payment link.');
  return url.href;
}

async function loadProducts() {
  const data = requireOk(await supabase.from('products').select('*').order('display_order')) || [];
  $('#productList').innerHTML = data.map(productRow).join('') || '<p class="empty-state">No products configured.</p>';
  $('#productCount').textContent = data.length;
  $('#productList').querySelectorAll('[data-product]').forEach(form => {
    form.addEventListener('submit', event => { event.preventDefault(); run('Saving product draft', async () => { const values = new FormData(form); const requestedOrder=Number(values.get('order')) || 1; const current=requireOk(await supabase.from('products').select('display_order').eq('id',form.dataset.product).single()); if(current.display_order!==requestedOrder){const occupant=requireOk(await supabase.from('products').select('id').eq('display_order',requestedOrder).maybeSingle());requireOk(await supabase.from('products').update({display_order:-current.display_order}).eq('id',form.dataset.product));if(occupant)requireOk(await supabase.from('products').update({display_order:current.display_order}).eq('id',occupant.id));requireOk(await supabase.from('products').update({display_order:requestedOrder}).eq('id',form.dataset.product));} requireOk(await supabase.from('products').update({ draft_data:{ name:values.get('name').trim(), size:values.get('size').trim(), price_cents:Math.round(Number(values.get('price')) * 100), image_path:values.get('image_path').trim(), description:values.get('description').trim(), visible:values.get('visible') === 'true' } }).eq('id', form.dataset.product)); await loadProducts(); }); });
    form.querySelector('[data-save-square-link]').addEventListener('click', () => run('Saving Square payment link', async () => { const square_payment_link=validatedSquarePaymentLink(form.elements.square_payment_link.value); requireOk(await supabase.from('products').update({ square_payment_link }).eq('id', form.dataset.product)); await loadProducts(); }));
    form.querySelector('[data-preview-square-link]').addEventListener('click', () => { try { const link=validatedSquarePaymentLink(form.elements.square_payment_link.value); window.open(link, '_blank', 'noopener,noreferrer'); } catch (error) { setStatus(error.message, true); } });
    form.querySelector('[data-publish-product]').addEventListener('click', () => run('Publishing product', async () => { requireOk(await supabase.rpc('publish_product', { product_id:form.dataset.product })); await loadProducts(); }));
    form.querySelector('[data-remove-product]').addEventListener('click', () => { if (confirm('Remove this product from the public catalog? Existing orders are preserved.')) run('Removing product', async () => { requireOk(await supabase.from('products').update({ visible:false, draft_data:null }).eq('id', form.dataset.product)); await loadProducts(); }); });
  });
}

$('#newProduct').addEventListener('click', async () => {
  const name = prompt('Product name'); if (!name) return;
  const id = `og-${name.toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}-${Date.now()}`;
  await run('Adding product', async () => {
    const existing = requireOk(await supabase.from('products').select('display_order').order('display_order', { ascending:false }).limit(1)) || [];
    requireOk(await supabase.from('products').insert({ id, name, size:'', price_cents:0, image_path:'assets/products/', display_order:(existing[0]?.display_order || 0) + 1, visible:false }));
    await loadProducts();
  });
});

function serviceRow(service) {
  const draft = service.draft_data || {};
  return `<form class="editor-row" data-service="${escapeHtml(service.id)}"><label>Name<input name="name" value="${escapeHtml(draft.name ?? service.name)}" required></label><label>Order<input name="order" type="number" min="0" value="${service.display_order}"></label><label>Available<select name="visible"><option value="true" ${(draft.visible ?? service.visible) ? 'selected':''}>Yes</option><option value="false" ${!(draft.visible ?? service.visible) ? 'selected':''}>No</option></select></label><div></div><label class="wide">Summary<input name="summary" value="${escapeHtml(draft.summary ?? service.summary ?? '')}"></label><label class="wide">Description<textarea name="description" rows="3">${escapeHtml(draft.description ?? service.description ?? '')}</textarea></label><div class="wide editor-actions"><button class="small-btn" type="submit">Save Draft</button><button class="small-btn primary" type="button" data-publish-service>Publish</button><button class="small-btn danger" type="button" data-remove-service>Remove</button><span class="muted">${draft.name !== undefined ? 'Draft saved' : 'Published'}</span></div></form>`;
}

async function loadServices() {
  const data = requireOk(await supabase.from('services').select('*').order('display_order')) || [];
  $('#serviceList').innerHTML = data.map(serviceRow).join('') || '<p class="empty-state">No services configured.</p>';
  $('#serviceList').querySelectorAll('[data-service]').forEach(form => {
    form.addEventListener('submit', event => { event.preventDefault(); run('Saving service draft', async () => { const values = new FormData(form); requireOk(await supabase.from('services').update({ display_order:Number(values.get('order')) || 0, draft_data:{ name:values.get('name').trim(), summary:values.get('summary').trim(), description:values.get('description').trim(), visible:values.get('visible') === 'true' } }).eq('id', form.dataset.service)); await loadServices(); }); });
    form.querySelector('[data-publish-service]').addEventListener('click', () => run('Publishing service', async () => { requireOk(await supabase.rpc('publish_service', { service_id:form.dataset.service })); await loadServices(); }));
    form.querySelector('[data-remove-service]').addEventListener('click', () => { if (confirm('Remove this service from the managed catalog? Existing customer requests are preserved.')) run('Removing service', async () => { requireOk(await supabase.from('services').delete().eq('id', form.dataset.service)); await loadServices(); }); });
  });
}

let serviceProfileOptions = [
  ['carpet-cleaning','Carpet Cleaning'], ['house-cleaning','House Cleaning'],
  ['deep-cleaning','Deep Cleaning'], ['window-cleaning','Window Cleaning'],
  ['mattress-cleaning','Mattress Cleaning'], ['upholstery-cleaning','Upholstery Cleaning'],
  ['tile-grout-cleaning','Tile & Grout Cleaning'], ['floor-polishing','Floor Polishing'],
  ['move-in-move-out-cleaning','Move-In / Move-Out'], ['pressure-washing','Pressure Washing'],
  ['commercial-cleaning','Commercial Cleaning'], ['janitorial-services','Janitorial Services'],
  ['facilities-maintenance','Facilities Maintenance'], ['electrical-services','Electrical Services'],
  ['landscaping','Landscaping'], ['hauling','Hauling & Junk Removal']
];
let pricePageOptions = serviceProfileOptions.map(([value,label]) => `<option value="${value}">${label}</option>`).join('');
const serviceLabel = slug => serviceProfileOptions.find(([value]) => value === slug)?.[1] || slug.replaceAll('-', ' ');
let selectedWebsiteService = 'carpet-cleaning';
const priceCategoryForSlug = slug => ({
  'carpet-cleaning':'carpet-cleaning', 'house-cleaning':'housekeeping', 'deep-cleaning':'housekeeping',
  'window-cleaning':'housekeeping', 'mattress-cleaning':'mattress-cleaning',
  'upholstery-cleaning':'upholstery-cleaning', 'tile-grout-cleaning':'floor-cleaning',
  'floor-polishing':'floor-cleaning'
}[slug] || 'housekeeping');

function priceRow(item) {
  return `<form class="editor-row price-editor" data-price-item="${escapeHtml(item.id)}"><div class="wide price-assignment"><strong>${escapeHtml(item.name)}</strong><span class="tag">Assigned to ${escapeHtml(serviceLabel(item.service_slug))}</span></div><label>Service name<input name="name" value="${escapeHtml(item.name)}" required maxlength="150"></label><label>Price<input name="price" type="number" min="0" step="0.01" value="${(item.price_cents / 100).toFixed(2)}" required></label><label>Rate type<select name="pricing_type"><option value="fixed" ${item.pricing_type === 'fixed' ? 'selected' : ''}>Fixed price</option><option value="hourly" ${item.pricing_type === 'hourly' ? 'selected' : ''}>Hourly rate</option><option value="per_square_foot" ${item.pricing_type === 'per_square_foot' ? 'selected' : ''}>Per square foot</option><option value="per_unit" ${item.pricing_type === 'per_unit' ? 'selected' : ''}>Per item / unit</option></select></label><label>Unit label<input name="unit_label" value="${escapeHtml(item.unit_label || '')}" placeholder="per hour, per sq. ft., or each"></label><label>Order<input name="display_order" type="number" min="0" value="${Number(item.display_order) || 0}"></label><label>Published<select name="active"><option value="true" ${item.active ? 'selected' : ''}>Yes</option><option value="false" ${!item.active ? 'selected' : ''}>No</option></select></label><label class="wide">Description<textarea name="description" maxlength="500" rows="2">${escapeHtml(item.description || '')}</textarea></label><details class="wide price-advanced"><summary>Move to another service page</summary><label>Public service page<select name="service_slug">${pricePageOptions}</select></label></details><div class="wide editor-actions"><button class="small-btn primary" type="submit">Save Price</button><button class="small-btn danger" type="button" data-delete-price>Delete Price</button></div></form>`;
}

async function loadServicePrices() {
  const result = await supabase.from('service_price_items').select('*').order('display_order');
  if (result.error) {
    $('#servicePriceList').innerHTML = '<p class="empty-state">The residential price catalog migration has not been applied yet.</p>';
    return;
  }
  const selectedItems=(result.data || []).filter(item => item.service_slug === selectedWebsiteService);
  $('#servicePriceList').innerHTML = `<section class="catalog-category"><h3>${escapeHtml(serviceLabel(selectedWebsiteService))} Prices</h3>${selectedItems.map(priceRow).join('') || '<p class="empty-state">No prices assigned to this service. Use Add Price to create one.</p>'}</section>`;
  $('#servicePriceList').querySelectorAll('[data-price-item]').forEach(form => {
    const item = (result.data || []).find(row => row.id === form.dataset.priceItem);
    form.querySelector('[name="service_slug"]').value = item.service_slug;
    form.addEventListener('submit', event => { event.preventDefault(); run('Saving service price', async () => {
      const values = new FormData(form);
      const pricingType=values.get('pricing_type');
      const defaultUnit=pricingType==='hourly'?'per hour':pricingType==='per_square_foot'?'per sq. ft.':'';
      requireOk(await supabase.from('service_price_items').update({ category:priceCategoryForSlug(values.get('service_slug')), service_slug:values.get('service_slug'), name:values.get('name').trim(), description:values.get('description').trim(), price_cents:Math.round(Number(values.get('price')) * 100), pricing_type:pricingType, unit_label:values.get('unit_label').trim() || defaultUnit, display_order:Number(values.get('display_order')) || 0, active:values.get('active') === 'true', updated_at:new Date().toISOString() }).eq('id', form.dataset.priceItem));
      await loadServicePrices();
    }); });
    form.querySelector('[data-delete-price]').addEventListener('click', () => { if (confirm(`Permanently delete “${item.name}”? Existing requests remain, but this price cannot be restored.`)) run('Deleting service price', async () => { requireOk(await supabase.from('service_price_items').delete().eq('id',form.dataset.priceItem)); await loadServicePrices(); }); });
  });
}

$('#newPriceItem').addEventListener('click', () => {
  const name = prompt('Service price name'); if (!name) return;
  const serviceSlug = selectedWebsiteService;
  const price = prompt('Price in dollars', '0'); if (price === null || !Number.isFinite(Number(price)) || Number(price) < 0) return;
  const id = `${serviceSlug}-${name.toLowerCase().trim().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'')}-${Date.now()}`;
  run('Adding service price', async () => { requireOk(await supabase.from('service_price_items').insert({ id, category:priceCategoryForSlug(serviceSlug), service_slug:serviceSlug, name:name.trim(), description:'', price_cents:Math.round(Number(price) * 100), pricing_type:'fixed', unit_label:'', active:false, display_order:999 })); await loadServicePrices(); });
});

const SERVICE_IMAGE_BUCKET = 'service-images';
const allowedServiceImageTypes = new Set(['image/jpeg','image/png','image/webp']);
function serviceImageUrl(path) {
  if (!path) return '';
  if (/^https:\/\//.test(path)) return path;
  if (path.startsWith('assets/')) return `../${path}`;
  return `${SUPABASE_URL}/storage/v1/object/public/${SERVICE_IMAGE_BUCKET}/${path.split('/').map(encodeURIComponent).join('/')}`;
}
function pictureRow(item) {
  const previewPath=item.draft_path || item.current_path;
  const x=item.draft_position_x ?? item.position_x ?? 50;
  const y=item.draft_position_y ?? item.position_y ?? 50;
  return `<article class="picture-editor-card" data-picture-service="${escapeHtml(item.service_slug)}"><div><h3>${escapeHtml(serviceLabel(item.service_slug))}</h3><p class="muted">Large service-page cover picture · ${item.draft_path ? 'Draft not published' : 'Currently published'}</p></div><div class="picture-preview" role="img" aria-label="${escapeHtml(serviceLabel(item.service_slug))} cover preview" style="background-image:url('${escapeHtml(serviceImageUrl(previewPath))}');background-position:${x}% ${y}%"></div><input class="visually-hidden" type="file" data-picture-file accept="image/jpeg,image/png,image/webp"><button class="small-btn picture-change-button" type="button" data-change-picture>Change Cover Picture</button><p class="muted" data-picture-selection>No replacement selected. The current picture will stay unchanged.</p><label>Horizontal position <output data-x-output>${x}%</output><input type="range" data-picture-x min="0" max="100" value="${x}"></label><label>Vertical position <output data-y-output>${y}%</output><input type="range" data-picture-y min="0" max="100" value="${y}"></label><div class="editor-actions"><button class="small-btn" type="button" data-save-picture>Save Draft</button><button class="small-btn primary" type="button" data-publish-picture ${item.draft_path?'':'disabled'}>Publish Picture</button><button class="small-btn" type="button" data-restore-picture ${item.previous_path?'':'disabled'}>Restore Previous</button></div></article>`;
}
async function loadServicePictures() {
  const data=requireOk(await supabase.from('service_profile_media').select('*').order('service_slug')) || [];
  const selected=data.find(item => item.service_slug === selectedWebsiteService);
  $('#servicePictureList').innerHTML=selected ? pictureRow(selected) : '<p class="empty-state">Picture controls are not configured for this service yet.</p>';
  $('#servicePictureList').querySelectorAll('[data-picture-service]').forEach(card => {
    const slug=card.dataset.pictureService;
    const preview=card.querySelector('.picture-preview');
    const x=card.querySelector('[data-picture-x]'), y=card.querySelector('[data-picture-y]');
    const updatePreview=()=>{preview.style.backgroundPosition=`${x.value}% ${y.value}%`;card.querySelector('[data-x-output]').textContent=`${x.value}%`;card.querySelector('[data-y-output]').textContent=`${y.value}%`;};
    x.addEventListener('input',updatePreview); y.addEventListener('input',updatePreview);
    let uploadedDraftPath=null;
    const fileInput=card.querySelector('[data-picture-file]');
    card.querySelector('[data-change-picture]').addEventListener('click',()=>fileInput.click());
    fileInput.addEventListener('change',event=>{
      const file=event.target.files?.[0]; if(!file)return;
      if(!allowedServiceImageTypes.has(file.type)){event.target.value='';return setStatus('Use a JPEG, PNG, or WebP image',true);}
      if(file.size>5*1024*1024){event.target.value='';return setStatus('Service pictures must be 5 MB or smaller',true);}
      URL.revokeObjectURL(card.dataset.previewObjectUrl || '');
      const objectUrl=URL.createObjectURL(file); card.dataset.previewObjectUrl=objectUrl; preview.style.backgroundImage=`url('${objectUrl}')`; card.querySelector('[data-picture-selection]').textContent=`Previewing ${file.name}. Adjust the crop, then Save Draft.`; setStatus('Picture preview ready. Save Draft when the crop looks right.');
    });
    card.querySelector('[data-save-picture]').addEventListener('click',()=>run('Saving picture draft',async()=>{
      const file=card.querySelector('[data-picture-file]').files?.[0];
      if(file){const extension={ 'image/jpeg':'jpg','image/png':'png','image/webp':'webp' }[file.type];uploadedDraftPath=`${slug}/${Date.now()}-${crypto.randomUUID()}.${extension}`;requireOk(await supabase.storage.from(SERVICE_IMAGE_BUCKET).upload(uploadedDraftPath,file,{cacheControl:'3600',contentType:file.type,upsert:false}));}
      const changes={draft_position_x:Number(x.value),draft_position_y:Number(y.value),updated_by:currentUserId,updated_at:new Date().toISOString()};
      if(uploadedDraftPath)changes.draft_path=uploadedDraftPath;
      requireOk(await supabase.from('service_profile_media').update(changes).eq('service_slug',slug));
      await loadServicePictures();
    }));
    card.querySelector('[data-publish-picture]').addEventListener('click',()=>{if(confirm(`Publish this replacement picture for ${serviceLabel(slug)}?`))run('Publishing service picture',async()=>{requireOk(await supabase.rpc('publish_service_picture',{target_slug:slug}));await loadServicePictures();});});
    card.querySelector('[data-restore-picture]').addEventListener('click',()=>{if(confirm(`Restore the previous ${serviceLabel(slug)} picture?`))run('Restoring previous service picture',async()=>{requireOk(await supabase.rpc('restore_service_picture',{target_slug:slug}));await loadServicePictures();});});
  });
}

const websiteServiceSelector=$('#websiteServiceSelector');
websiteServiceSelector.innerHTML=pricePageOptions;
websiteServiceSelector.value=selectedWebsiteService;
websiteServiceSelector.addEventListener('change',()=>{selectedWebsiteService=websiteServiceSelector.value;loadServicePrices();loadServicePictures();});
async function refreshServiceProfileOptions() {
  const [servicesResult,mediaResult]=await Promise.all([supabase.from('services').select('id,name'),supabase.from('service_profile_media').select('service_slug')]);
  const known=new Map(serviceProfileOptions);
  for(const service of requireOk(servicesResult)||[])if(service.id)known.set(service.id,service.name||serviceLabel(service.id));
  for(const media of requireOk(mediaResult)||[])if(media.service_slug&&!known.has(media.service_slug))known.set(media.service_slug,serviceLabel(media.service_slug));
  serviceProfileOptions=[...known.entries()].sort((a,b)=>a[1].localeCompare(b[1]));
  pricePageOptions=serviceProfileOptions.map(([value,label])=>`<option value="${escapeHtml(value)}">${escapeHtml(label)}</option>`).join('');
  websiteServiceSelector.innerHTML=pricePageOptions;
  if(!known.has(selectedWebsiteService))selectedWebsiteService=serviceProfileOptions[0]?.[0]||'';
  websiteServiceSelector.value=selectedWebsiteService;
}
document.querySelectorAll('[data-website-editor-tab]').forEach(button=>button.addEventListener('click',()=>{
  const view=button.dataset.websiteEditorTab;
  if(view==='products') { document.querySelector('[data-owner-tab="products"]').click(); return; }
  document.querySelectorAll('[data-website-editor-tab]').forEach(tab=>{const active=tab===button;tab.classList.toggle('active',active);tab.setAttribute('aria-selected',String(active));});
  document.querySelectorAll('[data-website-editor-view]').forEach(panel=>{panel.hidden=panel.dataset.websiteEditorView!==view;});
  websiteServiceSelector.closest('label').hidden=view==='content';
}));

async function addService() {
  const name = prompt('Service name'); if (!name) return;
  const id = name.toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  await run('Adding service', async () => { requireOk(await supabase.from('services').insert({ id, name, visible:false, display_order:999 })); await loadServices(); });
}
$('#newService').addEventListener('click', addService);

function contentRow(item) {
  const value = item.draft_value ?? item.content_value ?? {};
  return `<form class="editor-row" data-content="${escapeHtml(item.content_key)}"><div class="wide content-fields"><label>Section name<input name="label" value="${escapeHtml(value.label || item.content_key)}" required></label><label>Page selector<input name="selector" value="${escapeHtml(value.selector || '')}" placeholder="#panel-about p" required></label><label class="wide">Text<textarea name="text" rows="4">${escapeHtml(value.text || '')}</textarea></label><label>Image path (optional)<input name="image" value="${escapeHtml(value.image || '')}" placeholder="/assets/image.jpg"></label><label>Display order<input name="order" type="number" value="${Number(item.display_order) || 0}"></label><label>Visible<select name="visible"><option value="true" ${(item.draft_visible ?? item.visible) !== false ? 'selected':''}>Yes</option><option value="false" ${(item.draft_visible ?? item.visible) === false ? 'selected':''}>No</option></select></label></div><div class="wide editor-actions"><button class="small-btn" type="submit">Save Draft</button><button class="small-btn" type="button" data-preview-content>Preview</button><button class="small-btn primary" type="button" data-publish-content>Publish</button><button class="small-btn" type="button" data-undo-content>Undo</button><button class="small-btn danger" type="button" data-hide-content>Hide</button><span class="muted">${item.draft_value ? 'Draft saved' : (item.published ? 'Published' : 'Not published')}</span></div></form>`;
}
function contentPayload(form) { const values=new FormData(form); return { label:values.get('label').trim(), selector:values.get('selector').trim(), text:values.get('text').trim(), ...(values.get('image').trim()?{image:values.get('image').trim()}:{}) }; }
function previewContent(form) { const value=contentPayload(form); $('#contentPreview').innerHTML=`<article class="site-preview-card">${value.image?`<img src="${escapeHtml(value.image)}" alt="">`:''}<h3>${escapeHtml(value.label)}</h3><p>${escapeHtml(value.text)}</p><small class="muted">${escapeHtml(value.selector)}</small></article>`; }
async function loadContent() {
  const data = requireOk(await supabase.from('website_content').select('*').is('archived_at', null).order('display_order')) || [];
  $('#contentList').innerHTML = data.map(contentRow).join('') || '<p class="empty-state">The managed content migration has not been applied yet.</p>';
  $('#contentList').querySelectorAll('[data-content]').forEach(form => {
    form.addEventListener('input', () => previewContent(form));
    form.addEventListener('submit', event => { event.preventDefault(); run('Saving website draft', async () => { const values=new FormData(form); requireOk(await supabase.from('website_content').update({ draft_value:contentPayload(form), draft_visible:values.get('visible')==='true', display_order:Number(values.get('order'))||0 }).eq('content_key', form.dataset.content)); await loadContent(); }); });
    form.querySelector('[data-preview-content]').addEventListener('click', () => previewContent(form));
    form.querySelector('[data-publish-content]').addEventListener('click', () => run('Publishing website section', async () => { requireOk(await supabase.rpc('publish_website_content', { target_key:form.dataset.content })); await loadContent(); }));
    form.querySelector('[data-undo-content]').addEventListener('click', () => loadContent());
    form.querySelector('[data-hide-content]').addEventListener('click', () => run('Hiding website section', async () => { requireOk(await supabase.from('website_content').update({ draft_visible:false }).eq('content_key',form.dataset.content)); requireOk(await supabase.rpc('publish_website_content',{target_key:form.dataset.content})); await loadContent(); }));
  });
}
$('#newContent').addEventListener('click', async () => { const label=prompt('Section name'); if(!label)return; const key=`custom-${Date.now()}`; await run('Adding website section',async()=>{requireOk(await supabase.from('website_content').insert({content_key:key,content_value:{label,selector:`[data-managed-section="${key}"]`,text:''},draft_value:{label,selector:`[data-managed-section="${key}"]`,text:''},published:false,display_order:999,visible:false}));await loadContent();});});
document.querySelectorAll('[data-preview-size]').forEach(button=>button.addEventListener('click',()=>{document.querySelectorAll('[data-preview-size]').forEach(item=>item.classList.toggle('active',item===button));document.querySelector('[data-preview-frame]').classList.toggle('mobile',button.dataset.previewSize==='mobile');}));
$('#restoreContent').addEventListener('click',()=>run('Restoring previous website version',async()=>{const versions=requireOk(await supabase.from('website_content_versions').select('id,content_key,created_at').order('created_at',{ascending:false}).limit(20))||[];if(!versions.length)throw new Error('No previous published version is available yet');const choices=versions.map((v,i)=>`${i+1}. ${v.content_key} — ${new Date(v.created_at).toLocaleString()}`).join('\n');const selected=Number(prompt(`Choose a version to restore as a draft:\n${choices}`));if(!selected||!versions[selected-1])throw new Error('Restore cancelled');requireOk(await supabase.rpc('restore_website_content',{version_id:versions[selected-1].id}));await loadContent();}));

function table(headers, rows) { return rows.length ? `<table class="record-table"><thead><tr>${headers.map(h => `<th>${escapeHtml(h)}</th>`).join('')}</tr></thead><tbody>${rows.join('')}</tbody></table>` : '<p class="empty-state">No records yet.</p>'; }
function renderCustomerDirectory(target,directory){
  directory=directory&&typeof directory==='object'?directory:{};
  const customers=Array.isArray(directory.customers)?directory.customers:[];
  target.innerHTML=`<div class="customer-directory-tools"><label>Search customers<input type="search" data-customer-search autocomplete="off" placeholder="Name, email, phone, or address"></label><div class="editor-actions" role="group" aria-label="Customer filter"><button class="small-btn" type="button" data-customer-directory-filter="all">All customers</button><button class="small-btn" type="button" data-customer-directory-filter="actual">Active customers</button></div></div><p class="private-data-note" data-customer-directory-count></p><div data-customer-directory-results></div>`;
  const update=()=>{
    const search=(target.querySelector('[data-customer-search]').value||'').trim().toLowerCase();
    const rows=customers.filter(customer=>(customerDirectoryFilter==='all'||(customerDirectoryFilter==='actual'&&customer.actualCustomer))&&(!search||[customerDisplayName(customer.name),customer.email,customer.phone,customer.propertyAddress].some(value=>String(value||'').toLowerCase().includes(search))));
    const activityFor=customer=>{const activity=customer.activity||{};return{activity,labels:[activity.hasLegitimateRequest?'Legitimate request':null,activity.hasScheduledJob?'Scheduled/completed job':null,activity.hasCompletedPurchase?'Completed product purchase':null].filter(Boolean)};};
    const historyFor=customer=>{const history=customer.requestHistory||[];return history.length?`<ul class="customer-history">${history.map(request=>`<li><b>${escapeHtml(request.service_slug.replaceAll('-',' '))}</b> · ${escapeHtml(request.status)} · ${escapeHtml(new Date(request.created_at).toLocaleDateString())}${request.isValidationTest?' · validation/test':''}</li>`).join('')}</ul>`:'';};
    const customerRows=rows.map(customer=>{
      const {activity,labels}=activityFor(customer);
      return `<tr><td><b>${escapeHtml(customerDisplayName(customer.name))}</b><br>${escapeHtml(customer.email)}</td><td>${escapeHtml(customer.phone||'—')}<br>${escapeHtml(customer.propertyAddress||'No property address saved')}${customer.propertyType?`<br><small>${escapeHtml(customer.propertyType)}</small>`:''}</td><td>${escapeHtml(new Date(customer.registeredAt).toLocaleString())}<br><small>Last sign-in: ${customer.lastSignInAt?escapeHtml(new Date(customer.lastSignInAt).toLocaleString()):'Never'}</small><br><small>${escapeHtml(customer.accountSource||'Registered account')}</small></td><td>${labels.length?labels.map(label=>`<span class="status-pill paid">${escapeHtml(label)}</span>`).join(' '):'No documented customer activity'}<br><small>${activity.appointmentCount||0} appointments · ${activity.completedPurchaseCount||0} completed purchases</small>${historyFor(customer)}</td></tr>`;
    });
    const customerCards=rows.map(customer=>{
      const {activity,labels}=activityFor(customer);
      return `<article class="customer-registration-card"><header><div><h3>${escapeHtml(customerDisplayName(customer.name))}</h3><a class="customer-registration-email" href="mailto:${escapeHtml(customer.email)}">${escapeHtml(customer.email)}</a></div></header><dl><div><dt>Signup date</dt><dd>${escapeHtml(new Date(customer.registeredAt).toLocaleString())}</dd></div><div><dt>Last sign-in</dt><dd>${customer.lastSignInAt?escapeHtml(new Date(customer.lastSignInAt).toLocaleString()):'Never'}</dd></div><div><dt>Phone</dt><dd>${escapeHtml(customer.phone||'Not provided')}</dd></div><div><dt>Property</dt><dd>${escapeHtml(customer.propertyAddress||'No property address saved')}${customer.propertyType?` · ${escapeHtml(customer.propertyType)}`:''}</dd></div><div><dt>Account source</dt><dd>${escapeHtml(customer.accountSource||'Registered account')}</dd></div></dl><section><h4>Documented activity</h4><p>${labels.length?labels.map(label=>`<span class="status-pill paid">${escapeHtml(label)}</span>`).join(' '):'No documented customer activity'}</p><small>${activity.appointmentCount||0} appointments · ${activity.completedPurchaseCount||0} completed purchases</small>${historyFor(customer)}</section></article>`;
    });
    target.querySelector('[data-customer-directory-count]').textContent=`Owner-only registration information. ${rows.length} of ${customers.length} registrations shown. “Actual customer” requires documented legitimate service activity or a completed product purchase; external phone calls are not inferred.`;
    target.querySelector('[data-customer-directory-results]').innerHTML=`<div class="customer-directory-table">${table(['Customer','Contact / property','Signup / activity','Documented activity'],customerRows)}</div><div class="customer-directory-cards">${customerCards.join('')||'<p class="empty-state">No records yet.</p>'}</div>`;
    target.querySelectorAll('[data-customer-directory-filter]').forEach(button=>button.classList.toggle('active',button.dataset.customerDirectoryFilter===customerDirectoryFilter));
  };
  target.querySelector('[data-customer-search]').addEventListener('input',update);
  target.querySelectorAll('[data-customer-directory-filter]').forEach(button=>button.addEventListener('click',()=>{customerDirectoryFilter=button.dataset.customerDirectoryFilter;update();}));
  update();
}
function ownerInvoiceForm(conversation, prices) {
  const available=prices.filter(price=>price.active&&price.service_slug===conversation.service_slug);
  if (!available.length) return '<div class="owner-invoice-form"><h4>Send approved service invoice</h4><p class="muted">Publish a price for this service in Edit Website before creating a payable invoice.</p></div>';
  const lines=available.map(price=>`<div class="invoice-line"><label><input type="checkbox" name="invoice_item" value="${escapeHtml(price.id)}" data-price-cents="${Number(price.price_cents)}"> ${escapeHtml(price.name)} — ${escapeHtml(window.OgreenaServiceCatalog.priceLabel(price))}</label><input aria-label="${escapeHtml(price.name)} quantity" data-invoice-quantity="${escapeHtml(price.id)}" type="number" min="0.01" step="0.01" value="1" disabled></div>`).join('');
  return `<form class="owner-invoice-form"><h4>Send approved service invoice</h4><fieldset><legend>Owner-approved services</legend>${lines}</fieldset><p><strong>Invoice total: <output data-invoice-total></output></strong></p><label>Description<input name="description" maxlength="500" required></label><label>Tax treatment<select name="tax_treatment" required><option value="review_required">Requires tax review (blocked)</option><option value="service_only_nontaxable">Service-only labor; no transferred taxable goods</option><option value="materials_or_products">Includes products or materials (blocked)</option></select></label><label><input name="confirm_service_only" type="checkbox"> I confirm this invoice contains service-only labor and no transferred taxable goods.</label><button class="small-btn primary" type="submit">Send Payable Invoice</button></form>`;
}
function updateInvoiceTotal(form) {
  const total=[...form.querySelectorAll('input[name="invoice_item"]:checked')].reduce((sum,item)=>sum+Math.round(Number(item.dataset.priceCents)*Number(form.querySelector(`[data-invoice-quantity="${CSS.escape(item.value)}"]`).value||0)),0);
  const output = form.querySelector('[data-invoice-total]');
  if (output) output.textContent = Number.isFinite(total) && total > 0 ? money(total) : '—';
}
async function loadOperations() {
  const target = $('#operationList'); target.innerHTML = '<p class="empty-state">Loading…</p>';
  if (operationView === 'requests') {
    const [requestsResult, rolesResult, profilesResult, pricesResult, itemsResult, directory] = await Promise.all([supabase.from('service_requests').select('*').order('created_at', { ascending:false }), supabase.from('user_roles').select('*').eq('role','employee'), supabase.from('profiles').select('*'), supabase.from('service_price_items').select('*').eq('active',true), supabase.from('service_request_items').select('*').order('created_at'),loadOwnerDirectory().catch(()=>null)]);
    const allData = requireOk(requestsResult) || [], validation=validationRequestIds(directory,allData), data=allData.filter(row=>requestDirectoryFilter==='all'||(requestDirectoryFilter==='test'&&validation.has(row.id))||(requestDirectoryFilter==='real'&&!validation.has(row.id))), employees = requireOk(rolesResult) || [], profiles = requireOk(profilesResult) || [], prices = requireOk(pricesResult) || [], requestItems=requireOk(itemsResult)||[]; const names = Object.fromEntries(profiles.map(profile => [profile.id, profile.display_name || 'Employee'])); const priceById=Object.fromEntries(prices.map(item=>[item.id,item])); const itemsByRequest=requestItems.reduce((groups,item)=>{(groups[item.request_id]||=[]).push(item);return groups;},{});
    const requestTable=table(['Customer','Service / details','Preferred date','Notification','Status / employee','Actions'], data.map(row => { const isTest=validation.has(row.id),price=priceById[row.service_price_item_id]; const quantity=Number(row.approved_quantity || row.requested_quantity || 1); const quantityBased=price && price.pricing_type!=='fixed'; const selected=itemsByRequest[row.id]||[]; const selectedHtml=selected.length?`<ul>${selected.map(item=>`<li><b>${escapeHtml(item.service_name)}</b> — ${escapeHtml(item.item_name)}${item.price_cents===null?' · estimate requested':` · ${money(item.price_cents)}${item.pricing_type!=='fixed'?` × ${escapeHtml(item.requested_quantity)} ${escapeHtml(item.unit_label)}`:''}`}</li>`).join('')}</ul>`:''; return `<tr><td><b>${escapeHtml(row.customer_name || names[row.customer_id] || row.summary)}</b><br>${escapeHtml(row.customer_phone || '—')}<br>${escapeHtml(row.customer_email || 'Account customer')}<br>${escapeHtml(row.service_address || '—')}</td><td><span class="status-pill ${isTest?'failed':'paid'}">${isTest?'Validation/test':'Real request'}</span><br><b>${escapeHtml(selected.length?`${selected.length} selected services`:price?.name || row.service_slug.replaceAll('-',' '))}</b>${selectedHtml}<br>${price ? `${escapeHtml(window.OgreenaServiceCatalog.priceLabel(price))}${quantityBased?` · requested ${escapeHtml(row.requested_quantity || '—')} · approved ${escapeHtml(row.approved_quantity || 'pending')}`:''}<br>`:''}${escapeHtml(row.details || row.summary)}</td><td>${escapeHtml(row.preferred_date || new Date(row.created_at).toLocaleDateString())}</td><td><span class="tag">${escapeHtml(row.notification_status || 'not required')}</span>${row.notification_status === 'failed' ? '<br><small>Email queued for retry</small>' : ''}</td><td><select data-status-table="service_requests" data-id="${row.id}">${['submitted','reviewing','estimate_ready','scheduled','in_progress','completed','cancelled'].map(status => `<option ${row.status===status?'selected':''}>${status}</option>`).join('')}</select><select data-request-assignment data-id="${row.id}"><option value="">Unassigned</option>${employees.map(employee => `<option value="${employee.user_id}" ${row.assigned_employee_id===employee.user_id?'selected':''}>${escapeHtml(names[employee.user_id])}</option>`).join('')}</select></td><td>${quantityBased?`<button class="small-btn" data-approve-quantity="${row.id}" data-requested="${row.requested_quantity || 1}">Approve Quantity</button> `:''}<button class="small-btn" data-respond-request="${row.id}">Respond</button> ${price?`<button class="small-btn" data-create-estimate="${row.id}" data-customer="${row.customer_id || ''}" data-price-item="${escapeHtml(price.id)}" data-quantity="${quantity}">Create Estimate</button>`:'<span class="muted">Review selected services before preparing an estimate.</span>'} <button class="small-btn" data-schedule-request="${row.id}" data-customer="${row.customer_id || ''}" data-employee="${row.assigned_employee_id || ''}">Schedule</button></td></tr>`; }));
    target.innerHTML=`<div class="editor-actions" role="group" aria-label="Request classification filter"><button class="small-btn ${requestDirectoryFilter==='all'?'active':''}" type="button" data-request-directory-filter="all">All</button><button class="small-btn ${requestDirectoryFilter==='real'?'active':''}" type="button" data-request-directory-filter="real">Real requests</button><button class="small-btn ${requestDirectoryFilter==='test'?'active':''}" type="button" data-request-directory-filter="test">Validation/test</button></div><p class="private-data-note">Owner-only request information. ${data.length} of ${allData.length} records shown.${directory?'':' Validation labels are using request details while customer-directory data is unavailable.'}</p>${requestTable}`;
  } else if (operationView === 'notifications') {
    const deliveries=requireOk(await supabase.from('business_notification_deliveries').select('*').order('created_at',{ascending:false}).limit(100))||[];
    target.innerHTML=table(['Created','Customer / type','Recipient','Delivery','Failure'],deliveries.map(row=>`<tr><td>${escapeHtml(new Date(row.created_at).toLocaleString())}</td><td><b>${escapeHtml(row.customer_name)}</b><br>${escapeHtml(row.request_type)}<br>${escapeHtml(row.summary)}</td><td>${escapeHtml(row.recipient_email)}</td><td><span class="status-pill ${escapeHtml(row.status)}">${escapeHtml(row.status)}</span><br>${escapeHtml(row.provider||'Provider pending')} · attempt ${escapeHtml(row.attempt_count)}</td><td>${escapeHtml(row.last_error||'—')}</td></tr>`));
  } else if (operationView === 'businesses') {
    const data = requireOk(await supabase.from('business_registration_requests').select('id,business_id,authority_description,status,created_at,businesses!inner(display_name)').order('created_at', { ascending:false })) || [];
    target.innerHTML = table(['Business','Authority statement','Requested','Status','Action'], data.map(row => `<tr><td><b>${escapeHtml(row.businesses?.display_name || 'Business')}</b></td><td>${escapeHtml(row.authority_description)}</td><td>${escapeHtml(new Date(row.created_at).toLocaleDateString())}</td><td>${escapeHtml(row.status)}</td><td>${row.status === 'pending' ? `<button class="small-btn primary" data-review-business="${row.id}" data-decision="approved">Approve</button> <button class="small-btn danger" data-review-business="${row.id}" data-decision="rejected">Reject</button>` : 'Reviewed'}</td></tr>`));
  } else if (operationView === 'employee-access') {
    const [requestsResult, profilesResult] = await Promise.all([supabase.from('employee_access_requests').select('*').order('created_at',{ascending:false}),supabase.from('profiles').select('id,display_name,phone')]);
    const requests=requireOk(requestsResult)||[],profiles=requireOk(profilesResult)||[],profileMap=Object.fromEntries(profiles.map(row=>[row.id,row]));
    target.innerHTML=`<div class="editor-actions"><button class="small-btn primary" data-invite-employee>Invite Existing Employee</button></div>`+table(['Employee','Phone','Status','Action'],requests.map(row=>`<tr><td>${escapeHtml(profileMap[row.user_id]?.display_name||'Account holder')}</td><td>${escapeHtml(row.contact_phone)}</td><td>${escapeHtml(row.status)}</td><td>${row.status==='pending'?`<button class="small-btn primary" data-review-employee="${row.id}" data-decision="approved">Approve</button> <button class="small-btn danger" data-review-employee="${row.id}" data-decision="rejected">Reject</button>`:'Reviewed'}</td></tr>`));
  } else if (operationView === 'providers') {
    const data=requireOk(await supabase.from('job_applications').select('*').order('created_at',{ascending:false}))||[];
    const specialties=[...new Set(data.flatMap(row=>[...(row.service_categories||[]),...(row.specialties||[])]))].sort();
    const responseLabels={home_address:'Home address',driver_license_status:'Driver license',vehicle_access:'Vehicle access',vehicle_insurance:'Vehicle insurance',languages:'Languages',availability_details:'Availability details',team_motivation:'Why Ogreena',equipment_lifting:'Equipment handling',prior_cleaning_experience:'Previous cleaning or related experience',available_start_date:'Available start date',environmental_interests:'Environmental interests',additional_information:'Additional information'};
    const answerDetails=row=>{const responses=row.form_responses&&typeof row.form_responses==='object'?row.form_responses:{};const answers=Object.entries(responseLabels).filter(([key])=>responses[key]!==undefined&&responses[key]!==''&&!(Array.isArray(responses[key])&&!responses[key].length)).map(([key,label])=>{const raw=responses[key],value=Array.isArray(raw)?raw.join(', '):String(raw);return `<div><dt>${escapeHtml(label)}</dt><dd>${escapeHtml(value)}</dd></div>`;}).join('');return `<details class="application-answers"><summary>Additional answers</summary><dl>${answers||'<div><dd>No extra answers.</dd></div>'}</dl><p><strong>Experience:</strong> ${escapeHtml(row.experience||'Not provided')}</p><p><strong>License details:</strong> ${escapeHtml(row.license_details||'Not provided')}</p></details>`;};
    target.innerHTML=`<div class="customer-directory-tools"><label>Search applicants<input type="search" data-provider-search autocomplete="off" placeholder="Name, position, service area, or license"></label><label>Filter by service<select data-provider-specialty><option value="">All services</option>${specialties.map(value=>`<option value="${escapeHtml(value)}">${escapeHtml(serviceLabel(value))}</option>`).join('')}</select></label></div><p class="private-data-note">Private job applications. Only the owner and staff explicitly granted provider-directory access can review them. Approving an application does not grant employee access.</p>`+table(['Applicant / contact','Position / services','Area / availability','Application answers','Status / action'],data.map(row=>{const search=[row.full_name,row.contact_email,row.phone,row.position_interest,row.service_area,row.license_details,row.experience,...Object.values(row.form_responses||{}).flat(),...(row.service_categories||[]),...(row.specialties||[])].join(' ').toLowerCase();return `<tr data-provider-row data-application-id="${escapeHtml(row.id)}" data-provider-search-value="${escapeHtml(search)}" data-provider-specialties="${escapeHtml([...(row.service_categories||[]),...(row.specialties||[])].join(','))}"><td><b>${escapeHtml(row.full_name)}</b><br><a href="mailto:${escapeHtml(row.contact_email||'')}">${escapeHtml(row.contact_email||'Email unavailable')}</a><br><a href="tel:${escapeHtml(row.phone)}">${escapeHtml(row.phone)}</a><br><small>Submitted ${escapeHtml(new Date(row.created_at).toLocaleString())}</small></td><td>${escapeHtml(row.position_interest)}${row.service_categories?.length?`<br><small>${row.service_categories.map(serviceLabel).map(escapeHtml).join(', ')}</small>`:''}${row.specialties?.includes('hvac-installation')?'<br><small>HVAC / Heat Pump &amp; Mini-Split Installation</small>':''}</td><td>${escapeHtml(row.service_area||'Not provided')}<br><small>${escapeHtml(row.availability)}</small></td><td>${answerDetails(row)}</td><td>${escapeHtml(row.status)}<br>${['submitted','reviewing','approved'].includes(row.status)?`<button class="small-btn" data-review-applicant="${row.id}" data-decision="reviewing">Reviewing</button> <button class="small-btn primary" data-review-applicant="${row.id}" data-decision="approved">Approve Application</button> <button class="small-btn" data-review-applicant="${row.id}" data-decision="hired">Hire as Worker</button> <button class="small-btn danger" data-review-applicant="${row.id}" data-decision="rejected">Reject</button>`:'Reviewed'}</td></tr>`;}));
    if(requestedOwnerApplication){const applicantRow=target.querySelector(`[data-application-id="${CSS.escape(requestedOwnerApplication)}"]`);if(applicantRow){applicantRow.scrollIntoView({block:'center'});applicantRow.classList.add('application-highlight');}}
  } else if (operationView === 'appointments') {
    const [appointmentsResult, rolesResult, profilesResult] = await Promise.all([supabase.from('appointments').select('*').order('starts_at', { ascending:false }), supabase.from('user_roles').select('*').eq('role','employee'), supabase.from('profiles').select('*')]);
    const data = requireOk(appointmentsResult) || [], employees = requireOk(rolesResult) || [], profiles = requireOk(profilesResult) || []; const names = Object.fromEntries(profiles.map(profile => [profile.id,profile.display_name || 'Employee']));
    target.innerHTML = table(['Starts','Ends','Employee assignment','Status'], data.map(row => `<tr><td>${escapeHtml(row.starts_at || '—')}</td><td>${escapeHtml(row.ends_at || '—')}</td><td><select data-assignment data-id="${row.id}"><option value="">Unassigned</option>${employees.map(employee => `<option value="${employee.user_id}" ${row.employee_id===employee.user_id?'selected':''}>${escapeHtml(names[employee.user_id])}</option>`).join('')}</select></td><td><select data-status-table="appointments" data-id="${row.id}">${['requested','confirmed','completed','cancelled'].map(status => `<option ${row.status===status?'selected':''}>${status}</option>`).join('')}</select></td></tr>`));
  } else if (operationView === 'estimates') {
    const data = requireOk(await supabase.from('estimates').select('*').order('created_at', { ascending:false })) || [];
    target.innerHTML = table(['Amount','Service / description','Tax treatment','Status','Expires'], data.map(row => `<tr><td>${money(row.amount_cents)}</td><td>${row.catalog_item_name?`<b>${escapeHtml(serviceLabel(row.service_slug))}: ${escapeHtml(row.catalog_item_name)}</b><br><small>${escapeHtml(row.quantity)} ${escapeHtml(row.catalog_unit_label || 'service')} at ${money(row.catalog_unit_price_cents)}</small><br>`:''}${escapeHtml(row.description)}</td><td><select data-estimate-tax="${row.id}"><option value="review_required" ${row.tax_treatment==='review_required'?'selected':''}>Requires tax review</option><option value="service_only_nontaxable" ${row.tax_treatment==='service_only_nontaxable'?'selected':''}>Service-only labor; no transferred taxable goods</option><option value="materials_or_products" ${row.tax_treatment==='materials_or_products'?'selected':''}>Includes products or materials</option></select><button class="small-btn" data-confirm-estimate-tax="${row.id}">Confirm classification</button><small>${row.tax_confirmed_at?'Owner confirmed '+escapeHtml(new Date(row.tax_confirmed_at).toLocaleString()):'Not confirmed'}</small></td><td><select data-status-table="estimates" data-id="${row.id}">${['draft','sent','accepted','declined','expired'].map(status => `<option ${row.status===status?'selected':''}>${status}</option>`).join('')}</select></td><td>${escapeHtml(row.expires_at || '—')}</td></tr>`));
  } else if (operationView === 'messages') {
    const [conversationResult,profileResult,messageResult,guestResult,employeeRoleResult,pricesResult]=await Promise.all([
      supabase.from('service_conversations').select('*').order('last_message_at',{ascending:false}),
      supabase.from('profiles').select('id,display_name,phone'),
      supabase.from('messages').select('*').not('conversation_id','is',null).order('created_at'),
      supabase.from('messenger_guest_identities').select('user_id,verified_email,display_name'),
      supabase.from('user_roles').select('user_id').eq('role','employee'),
      supabase.from('service_price_items').select('id,service_slug,name,price_cents,pricing_type,unit_label,active').eq('active',true).order('display_order')
    ]);
    const conversations=requireOk(conversationResult)||[],profiles=requireOk(profileResult)||[],messages=requireOk(messageResult)||[],guests=requireOk(guestResult)||[],employeeRoles=requireOk(employeeRoleResult)||[],prices=requireOk(pricesResult)||[];
    const profileMap=Object.fromEntries(profiles.map(row=>[row.id,row]));
    const guestMap=Object.fromEntries(guests.map(row=>[row.user_id,row]));
    const messengerEmployees=employeeRoles.map(row=>({id:row.user_id,name:profileMap[row.user_id]?.display_name||'Employee'}));
    const rowsByConversation=messages.reduce((groups,row)=>{(groups[row.conversation_id] ||= []).push(row);return groups;},{});
    const photoRows=messages.filter(row=>row.attachment_path);
    const signedPhotos=Object.fromEntries((await Promise.all(photoRows.map(async row=>{const signed=await supabase.storage.from('message-photos').createSignedUrl(row.attachment_path,600);return[row.id,signed.data?.signedUrl||''];}))).filter(([,url])=>url));
    target.innerHTML=`<div class="owner-messenger">${conversations.map(conversation=>{const rows=rowsByConversation[conversation.id]||[],customer=profileMap[conversation.customer_id],unread=rows.filter(row=>row.sender_id!==currentUserId&&!row.read_at).length;return `<article class="owner-thread" data-owner-conversation="${conversation.id}" data-customer="${conversation.customer_id}" data-service="${escapeHtml(conversation.service_slug)}"><div class="owner-thread-summary"><div><h3>${escapeHtml(conversation.service_slug.replaceAll('-',' '))}</h3><p>${escapeHtml(customerDisplayName(customer?.display_name))} · ${escapeHtml(customer?.phone||'No phone saved')}</p></div>${unread?`<span class="tag">${unread} new</span>`:''}</div><div class="message-list">${rows.map(row=>`<div class="message-bubble ${row.sender_id===currentUserId?'mine':''}">${row.message_type!=='text'?`<span class="message-type">${escapeHtml(row.message_type)}</span>`:''}<div>${escapeHtml(row.body)}</div>${signedPhotos[row.id]?`<a class="message-photo-link" href="${escapeHtml(signedPhotos[row.id])}" target="_blank" rel="noopener">View private job photo</a>`:''}<small>${escapeHtml(new Date(row.created_at).toLocaleString())}</small></div>`).join('')||'<p class="muted">No messages yet.</p>'}</div>${ownerInvoiceForm(conversation,prices)}<form class="owner-message-form"><label>Reply<textarea name="body" maxlength="5000" required></textarea></label><label>Message type<select name="message_type"><option value="text">Message</option><option value="estimate">Estimate details</option><option value="appointment">Appointment details</option></select></label><label>Photo (optional)<input name="photo" type="file" accept="image/jpeg,image/png,image/webp,image/heic,image/heif"></label><button class="small-btn primary" type="submit">Send Reply</button></form></article>`;}).join('')||'<p class="empty-state">No customer conversations yet.</p>'}</div>`;
    conversations.forEach(conversation=>{
      const thread=target.querySelector('[data-owner-conversation="'+conversation.id+'"]');
      if(!thread)return;
      const guest=guestMap[conversation.customer_id],customer=profileMap[conversation.customer_id];
      const summary=thread.querySelector('.owner-thread-summary p');
      if(summary)summary.textContent=(guest?.display_name||customer?.display_name||'Customer')+' · '+(guest?.verified_email||customer?.phone||'No phone saved');
      const assignment=document.createElement('label');
      assignment.textContent='Assigned employee ';
      assignment.innerHTML+=' <select data-conversation-assignment="'+conversation.id+'"><option value="">Owner only</option>'+messengerEmployees.map(employee=>'<option value="'+employee.id+'" '+(conversation.assigned_employee_id===employee.id?'selected':'')+'>'+escapeHtml(employee.name)+'</option>').join('')+'</select>';
      thread.querySelector('.owner-thread-summary')?.append(assignment);
    });
    if(requestedOwnerConversation){
      const requestedThread=target.querySelector('[data-owner-conversation="'+CSS.escape(requestedOwnerConversation)+'"]');
      if(requestedThread){requestedThread.dataset.emailTarget='true';requestedThread.scrollIntoView({block:'start'});requestedThread.querySelector('.owner-thread-summary')?.focus?.();}
    }
    const unreadIds=messages.filter(row=>row.sender_id!==currentUserId&&!row.read_at).map(row=>row.id);if(unreadIds.length){requireOk(await supabase.from('messages').update({read_at:new Date().toISOString()}).in('id',unreadIds));setOwnerUnreadCount(0);}
    if(!ownerMessageChannel)ownerMessageChannel=supabase.channel('owner-service-messenger').on('postgres_changes',{event:'*',schema:'public',table:'messages'},async()=>{const unreadResult=await supabase.from('messages').select('id',{count:'exact',head:true}).neq('sender_id',currentUserId).is('read_at',null);if(!unreadResult.error)setOwnerUnreadCount(unreadResult.count||0);if(operationView==='messages')loadOperations();}).on('postgres_changes',{event:'*',schema:'public',table:'service_conversations'},()=>{if(operationView==='messages')loadOperations();}).subscribe();
  } else if(operationView==='customers'){
    renderCustomerDirectory(target,await loadOwnerDirectory());
  } else {
    const [rolesResult, profilesResult, employeesResult] = await Promise.all([supabase.from('user_roles').select('*'), supabase.from('profiles').select('*'), supabase.from('employee_profiles').select('*')]);
    const roles = requireOk(rolesResult) || [], profiles = requireOk(profilesResult) || [], employees = requireOk(employeesResult) || [];
    const profileMap = Object.fromEntries(profiles.map(profile => [profile.id, profile])); const employeeMap = Object.fromEntries(employees.map(profile => [profile.user_id, profile]));
    const wanted = roles.filter(row => row.role === 'employee');
    target.innerHTML = table(['Name','Phone','Role / job','Action'], wanted.map(row=>`<tr><td>${escapeHtml(profileMap[row.user_id]?.display_name || 'Account holder')}</td><td>${escapeHtml(profileMap[row.user_id]?.phone || '—')}</td><td><input data-job-role="${row.user_id}" value="${escapeHtml(employeeMap[row.user_id]?.job_role || 'Employee')}"></td><td><button class="small-btn" data-save-employee="${row.user_id}">Save</button></td></tr>`));
  }
  target.querySelectorAll('[data-request-directory-filter]').forEach(button=>button.addEventListener('click',()=>{requestDirectoryFilter=button.dataset.requestDirectoryFilter;loadOperations();}));
  target.querySelectorAll('[data-status-table]').forEach(select => select.addEventListener('change', () => run('Updating status', async () => { requireOk(await supabase.from(select.dataset.statusTable).update({ status:select.value }).eq('id', select.dataset.id)); })));
  target.querySelectorAll('[data-confirm-estimate-tax]').forEach(button=>button.addEventListener('click',()=>run('Confirming invoice tax treatment',async()=>{const treatment=target.querySelector(`[data-estimate-tax="${button.dataset.confirmEstimateTax}"]`).value;const payable=treatment==='service_only_nontaxable';requireOk(await supabase.from('estimates').update({tax_treatment:treatment,tax_confirmed_at:payable?new Date().toISOString():null,tax_confirmed_by:payable?currentUserId:null,...(!payable?{status:'draft'}:{})}).eq('id',button.dataset.confirmEstimateTax));await loadOperations();})));
  target.querySelectorAll('[data-review-business]').forEach(button => button.addEventListener('click', () => {
    const decision = button.dataset.decision;
    if (!confirm(`${decision === 'approved' ? 'Approve' : 'Reject'} this business ownership request? This does not create a Stripe account.`)) return;
    run(`${decision === 'approved' ? 'Approving' : 'Rejecting'} business ownership`, async () => {
      requireOk(await supabase.rpc('review_business_registration', { request_id:button.dataset.reviewBusiness, decision }));
      await loadOperations();
    });
  }));
  target.querySelector('[data-invite-employee]')?.addEventListener('click',()=>{const email=prompt('Existing employee email');if(!email)return;const jobRole=prompt('Employee job role','Employee');if(!jobRole)return;run('Creating employee invitation',async()=>{requireOk(await supabase.rpc('create_employee_invite',{invited_email:email,invited_job_role:jobRole}));setStatus('Invitation recorded. Send the Existing Employee Sign Up link to the employee.');});});
  target.querySelectorAll('[data-review-employee]').forEach(button=>button.addEventListener('click',()=>{const decision=button.dataset.decision;const jobRole=decision==='approved'?prompt('Employee job role','Employee'):'Employee';if(decision==='approved'&&!jobRole)return;if(!confirm(`${decision==='approved'?'Approve':'Reject'} this existing-employee access request?`))return;run('Reviewing employee access',async()=>{requireOk(await supabase.rpc('review_employee_access',{request_id:button.dataset.reviewEmployee,decision,approved_job_role:jobRole}));await loadOperations();});}));
  const filterProviders=()=>{const search=(target.querySelector('[data-provider-search]')?.value||'').trim().toLowerCase(),specialty=target.querySelector('[data-provider-specialty]')?.value||'';target.querySelectorAll('[data-provider-row]').forEach(row=>{const matchesSearch=!search||row.dataset.providerSearchValue.includes(search),matchesSpecialty=!specialty||row.dataset.providerSpecialties.split(',').includes(specialty);row.hidden=!(matchesSearch&&matchesSpecialty);});};
  target.querySelector('[data-provider-search]')?.addEventListener('input',filterProviders);
  target.querySelector('[data-provider-specialty]')?.addEventListener('change',filterProviders);
  target.querySelectorAll('[data-review-applicant]').forEach(button=>button.addEventListener('click',()=>{const decision=button.dataset.decision;const jobRole=decision==='hired'?prompt('Ogreena worker job role','Employee'):'Employee';if(decision==='hired'&&!jobRole)return;const label=decision==='hired'?'Hire this provider as an Ogreena worker':decision==='approved'?'Approve this private provider profile':decision==='rejected'?'Reject this provider':'Mark this provider as reviewing';if(!confirm(`${label}?`))return;run('Reviewing service provider',async()=>{requireOk(await supabase.rpc('review_job_application',{application_id:button.dataset.reviewApplicant,decision,approved_job_role:jobRole}));await loadOperations();});}));
  target.querySelectorAll('[data-assignment]').forEach(select => select.addEventListener('change', () => run('Saving employee assignment', async () => { requireOk(await supabase.from('appointments').update({ employee_id:select.value || null }).eq('id', select.dataset.id)); })));
  target.querySelectorAll('[data-request-assignment]').forEach(select => select.addEventListener('change', () => run('Saving request assignment', async () => { requireOk(await supabase.from('service_requests').update({ assigned_employee_id:select.value || null }).eq('id', select.dataset.id)); })));
  target.querySelectorAll('[data-conversation-assignment]').forEach(select=>select.addEventListener('change',()=>run('Assigning private conversation',async()=>{requireOk(await supabase.from('service_conversations').update({assigned_employee_id:select.value||null}).eq('id',select.dataset.conversationAssignment));await loadOperations();})));
  target.querySelectorAll('[data-approve-quantity]').forEach(button => button.addEventListener('click', () => { const quantity=prompt('Owner-approved quantity',button.dataset.requested); if(quantity===null)return; if(!Number.isFinite(Number(quantity))||Number(quantity)<=0)return setStatus('Enter a valid approved quantity',true); run('Approving service quantity',async()=>{requireOk(await supabase.from('service_requests').update({approved_quantity:Number(quantity)}).eq('id',button.dataset.approveQuantity));await loadOperations();}); }));
  target.querySelectorAll('[data-create-estimate]').forEach(button => button.addEventListener('click', () => { const description = prompt('Estimate description') || ''; run('Creating catalog-backed estimate', async () => { requireOk(await supabase.from('estimates').insert({ request_id:button.dataset.createEstimate, customer_id:button.dataset.customer || null, service_price_item_id:button.dataset.priceItem, quantity:Number(button.dataset.quantity || 1), amount_cents:0, description, status:'draft', tax_treatment:'review_required' })); await loadOperations(); }); }));
  target.querySelectorAll('.owner-invoice-form').forEach(form=>{updateInvoiceTotal(form);form.querySelectorAll('input[name="invoice_item"]').forEach(item=>item.addEventListener('change',()=>{const quantity=form.querySelector(`[data-invoice-quantity="${CSS.escape(item.value)}"]`);quantity.disabled=!item.checked;updateInvoiceTotal(form);}));form.querySelectorAll('[data-invoice-quantity]').forEach(input=>input.addEventListener('input',()=>updateInvoiceTotal(form)));form.addEventListener('submit',event=>{event.preventDefault();const thread=form.closest('[data-owner-conversation]'),selected=[...form.querySelectorAll('input[name="invoice_item"]:checked')],description=form.elements.description.value.trim(),treatment=form.elements.tax_treatment.value,confirmed=form.elements.confirm_service_only.checked;if(!selected.length)return setStatus('Select at least one owner-approved service',true);const requested=selected.map(item=>({service_price_item_id:item.value,quantity:Number(form.querySelector(`[data-invoice-quantity="${CSS.escape(item.value)}"]`).value)}));if(requested.some(line=>!Number.isFinite(line.quantity)||line.quantity<=0))return setStatus('Enter an owner-approved quantity greater than zero',true);if(treatment!=='service_only_nontaxable'||!confirmed)return setStatus('Invoices with materials or unresolved tax treatment cannot be made payable.',true);run('Sending catalog-backed service invoice',async()=>{const ids=requested.map(line=>line.service_price_item_id),prices=requireOk(await supabase.from('service_price_items').select('id,service_slug,name,price_cents,active').in('id',ids).eq('service_slug',thread.dataset.service).eq('active',true));if(prices.length!==ids.length)throw new Error('One or more published service prices are unavailable');const priceById=Object.fromEntries(prices.map(price=>[price.id,price])),first=requested[0],firstPrice=priceById[first.service_price_item_id];const estimate=requireOk(await supabase.from('estimates').insert({conversation_id:thread.dataset.ownerConversation,customer_id:thread.dataset.customer,service_price_item_id:firstPrice.id,quantity:first.quantity,amount_cents:0,description,status:'draft',tax_treatment:'review_required'}).select('id').single());requireOk(await supabase.from('estimate_line_items').insert(requested.map(line=>({estimate_id:estimate.id,service_price_item_id:line.service_price_item_id,quantity:line.quantity}))));const amount=requested.reduce((sum,line)=>sum+Math.round(Number(priceById[line.service_price_item_id].price_cents)*line.quantity),0);requireOk(await supabase.from('estimates').update({description,status:'accepted',tax_treatment:treatment,tax_confirmed_at:new Date().toISOString(),tax_confirmed_by:currentUserId}).eq('id',estimate.id));requireOk(await supabase.from('messages').insert({conversation_id:thread.dataset.ownerConversation,sender_id:currentUserId,recipient_id:thread.dataset.customer,body:`Approved service invoice: ${requested.length} service${requested.length===1?'':'s'} — ${description} — ${money(amount)}. Open this conversation to pay securely.`,message_type:'estimate'}));form.reset();form.querySelectorAll('[data-invoice-quantity]').forEach(input=>input.disabled=true);updateInvoiceTotal(form);await loadOperations();});});});
  target.querySelectorAll('[data-schedule-request]').forEach(button => button.addEventListener('click', async () => { await loadJobCalendar(); openJobSchedule(null,button.dataset.scheduleRequest); }));
  target.querySelectorAll('[data-respond-request]').forEach(button => button.addEventListener('click', () => { const message = prompt('Response to the customer'); if (!message) return; run('Sending customer response', async () => { const result = await supabase.functions.invoke('respond-service-request', { body:{ requestId:button.dataset.respondRequest, message } }); requireOk(result); await loadOperations(); }); }));
  target.querySelectorAll('[data-reply-to]').forEach(button => button.addEventListener('click', () => { const body = prompt('Reply message'); if (!body) return; run('Sending message', async () => { requireOk(await supabase.from('messages').insert({ request_id:button.dataset.request || null, sender_id:currentUserId, recipient_id:button.dataset.replyTo, body })); await loadOperations(); }); }));
  target.querySelectorAll('.owner-message-form').forEach(form=>form.addEventListener('submit',event=>{event.preventDefault();const thread=form.closest('[data-owner-conversation]'),body=form.elements.body.value.trim(),file=form.elements.photo.files?.[0],allowed=new Set(['image/jpeg','image/png','image/webp','image/heic','image/heif']);if(!body)return setStatus('Write a reply first',true);if(file&&!allowed.has(file.type))return setStatus('Use a JPEG, PNG, WebP, HEIC, or HEIF photo',true);if(file&&file.size>8*1024*1024)return setStatus('Photos must be 8 MB or smaller',true);run('Sending private reply',async()=>{let attachmentPath=null;if(file){const ext=(file.name.split('.').pop()||'jpg').toLowerCase();attachmentPath=`${thread.dataset.ownerConversation}/${currentUserId}/${crypto.randomUUID()}.${ext}`;requireOk(await supabase.storage.from('message-photos').upload(attachmentPath,file,{contentType:file.type,upsert:false}));}requireOk(await supabase.from('messages').insert({conversation_id:thread.dataset.ownerConversation,sender_id:currentUserId,recipient_id:thread.dataset.customer,body,message_type:form.elements.message_type.value,attachment_path:attachmentPath,attachment_name:file?.name||null}));await loadOperations();});}));
  target.querySelectorAll('[data-save-employee]').forEach(button => button.addEventListener('click', () => run('Saving employee', async () => { const jobRole = target.querySelector(`[data-job-role="${button.dataset.saveEmployee}"]`).value.trim(); requireOk(await supabase.from('employee_profiles').upsert({ user_id:button.dataset.saveEmployee, job_role:jobRole, active:true })); })));
}

async function loadBusiness() { const data = requireOk(await supabase.from('business_settings').select('*').eq('id', true).single()); if (!data) return; for (const key of ['business_name','phone','service_area','contact_email']) $('#businessForm').elements[key].value = data[key] || ''; }
$('#businessForm').addEventListener('submit', event => { event.preventDefault(); run('Saving business settings', async () => { const values = Object.fromEntries(new FormData(event.currentTarget)); requireOk(await supabase.from('business_settings').update({ ...values, updated_at:new Date().toISOString() }).eq('id', true)); }); });

const SHIPPING_CONTENT_KEY = 'product-shipping-settings';
const BUILT_IN_SHIPPING_CARRIERS = ['USPS','UPS','FedEx'];
const PROVISIONAL_PACKAGE_SPECS = {
  spray_bottle:{ weight_lb:3, length_in:6, width_in:6, height_in:12 },
  gallon:{ weight_lb:10, length_in:8, width_in:8, height_in:14 }
};
let loadedProductShippingSettings = {};
function normalizedCarrierNames(value) {
  const names = String(value || '').split(',').map(name => name.trim()).filter(Boolean);
  if (names.some(name => name.length > 60 || !/^[A-Za-z0-9][A-Za-z0-9 .&'()/-]*$/.test(name))) throw new Error('Carrier names may use letters, numbers, spaces, and standard business-name punctuation');
  return [...new Map(names.map(name => [name.toLowerCase(), name])).values()];
}
function productShippingPayload(form) {
  const values = new FormData(form);
  const categoryRates = { spray_bottle:Math.round(Number(values.get('spray_bottle_rate_dollars')) * 100), gallon:Math.round(Number(values.get('gallon_rate_dollars')) * 100) };
  const selectedCarriers = ['carrier_usps','carrier_ups','carrier_fedex'].filter(name => values.get(name)).map(name => ({carrier_usps:'USPS',carrier_ups:'UPS',carrier_fedex:'FedEx'})[name]);
  const carriers = [...new Map([...selectedCarriers, ...normalizedCarrierNames(values.get('other_carriers'))].map(name => [name.toLowerCase(), name])).values()];
  const packageSpecs = Object.fromEntries([['spray_bottle','spray'],['gallon','gallon']].map(([category,prefix]) => [category,Object.fromEntries(['weight_lb','length_in','width_in','height_in'].map(field => [field,Number(values.get(`${prefix}_${field}`))]))]));
  const packageFieldStatus = structuredClone(loadedProductShippingSettings.package_specs_field_status || {});
  const sprayStatus = packageFieldStatus.spray_bottle;
  if (sprayStatus?.dimensions_verified === true && ['length_in','width_in','height_in'].some(field => Number(sprayStatus[field]) !== packageSpecs.spray_bottle[field])) {
    packageFieldStatus.spray_bottle = { ...sprayStatus, dimensions_verified:false, dimensions_source:'owner_edited_after_verification', dimensions_verified_at:null };
  }
  if (sprayStatus?.weight_verified === true && Number(sprayStatus.weight_lb) !== packageSpecs.spray_bottle.weight_lb) {
    packageFieldStatus.spray_bottle = { ...packageFieldStatus.spray_bottle, weight_verified:false, weight_status:'owner_edited_after_verification', weight_verified_at:null };
  }
  const coverage = String(values.get('coverage') || 'us_contiguous_48');
  const settings = { mode:'category_flat_rate', coverage, includes_alaska_hawaii:coverage === 'us_50_states_dc', physical_street_addresses_only:values.get('po_boxes') === 'not_supported', category_rates_cents:categoryRates, rates_approved:true, origin_zip:String(values.get('origin_zip') || '').trim() || null, carrier_preferences_version:1, carriers, package_specs:packageSpecs, package_specs_field_status:packageFieldStatus, eligible_product_ids:loadedProductShippingSettings.eligible_product_ids || [], product_eligibility:loadedProductShippingSettings.product_eligibility || {}, initial_shipping_service:loadedProductShippingSettings.initial_shipping_service || null, po_boxes:values.get('po_boxes'), territories:values.get('territories'), email_provider:String(values.get('email_provider') || '').trim() || null, sender_email:String(values.get('sender_email') || '').trim() || null };
  return { settings, confirmActualMeasurements:values.get('confirm_actual_measurements') === 'on', confirmCarrierEligibility:values.get('confirm_carrier_eligibility') === 'on' };
}
async function loadProductShipping() {
  const form = $('#productShippingForm'); if (!form) return;
  const result = await supabase.from('website_content').select('content_value,draft_value').eq('content_key', SHIPPING_CONTENT_KEY).maybeSingle();
  if (result.error) throw result.error;
  const settings = result.data?.draft_value || result.data?.content_value || {};
  loadedProductShippingSettings = settings;
  const categoryRates = settings.category_rates_cents || {};
  form.elements.coverage.value = settings.coverage || 'us_contiguous_48';
  form.elements.spray_bottle_rate_dollars.value = Number.isInteger(categoryRates.spray_bottle) ? (categoryRates.spray_bottle / 100).toFixed(2) : '4.00';
  form.elements.gallon_rate_dollars.value = Number.isInteger(categoryRates.gallon) ? (categoryRates.gallon / 100).toFixed(2) : '8.00';
  form.elements.origin_zip.value = settings.origin_zip || '94609';
  form.elements.email_provider.value = settings.email_provider || '';
  form.elements.sender_email.value = settings.sender_email || '';
  form.elements.po_boxes.value = settings.po_boxes || 'pending';
  form.elements.territories.value = settings.territories || 'pending';
  const carriers = settings.carrier_preferences_version === 1 ? (settings.carriers || []) : ['USPS','UPS'];
  form.elements.carrier_usps.checked = carriers.includes('USPS');
  form.elements.carrier_ups.checked = carriers.includes('UPS');
  form.elements.carrier_fedex.checked = carriers.includes('FedEx');
  form.elements.other_carriers.value = carriers.filter(name => !BUILT_IN_SHIPPING_CARRIERS.includes(name)).join(', ');
  const packageSpecs = settings.package_specs || PROVISIONAL_PACKAGE_SPECS;
  for (const [category, prefix] of [['spray_bottle','spray'],['gallon','gallon']]) {
    for (const field of ['weight_lb','length_in','width_in','height_in']) form.elements[`${prefix}_${field}`].value = packageSpecs[category]?.[field] ?? PROVISIONAL_PACKAGE_SPECS[category][field];
  }
  $('#productShippingStatus').textContent = settings.owner_approved === true ? 'Owner-approved shipping configuration saved.' : 'Draft only — product charging remains disabled.';
}
$('#productShippingForm')?.addEventListener('submit', event => { event.preventDefault(); run('Saving shipping draft', async () => {
  const result = await supabase.functions.invoke('manage-product-shipping', { body:{ action:'save_draft', ...productShippingPayload(event.currentTarget) } });
  requireOk(result); await loadProductShipping();
}); });
document.querySelector('[data-publish-shipping]')?.addEventListener('click', () => {
  const form = $('#productShippingForm');
  run('Publishing verified shipping settings', async () => {
    const payload = productShippingPayload(form);
    if (!payload.confirmActualMeasurements) throw new Error('Confirm the actual packaged measurements before publishing');
    const result = await supabase.functions.invoke('manage-product-shipping', { body:{ action:'publish', ...payload } });
    requireOk(result); await loadProductShipping();
  });
});

const servicePaymentKinds = new Set(['service_deposit','service_full','invoice']);
const completedPaymentStatuses = new Set(['paid','refunded','partially_refunded']);
function paymentGroup(row) { return row.payment_kind === 'product' ? 'product' : (servicePaymentKinds.has(row.payment_kind) ? 'service' : 'other'); }
function paymentTotal(rows) { return rows.filter(row => completedPaymentStatuses.has(row.status)).reduce((sum,row) => sum + Number(row.amount_cents || 0) - Number(row.refunded_amount_cents || 0), 0); }
function referenceCell(row) {
  const reference = row.stripe_payment_intent_id || row.stripe_checkout_session_id || 'Pending';
  return `<span class="payment-reference" title="${escapeHtml(reference)}">${escapeHtml(reference)}</span>`;
}
function renderPaymentTransactions() {
  const rows = paymentRows.filter(row => paymentGroup(row) === paymentView);
  $('#paymentTransactions').innerHTML = table(['Date','Environment','Type','Amount','Refunded','Status','Stripe reference','Action'], rows.map(row => {
    const refundable = paymentSettings?.live_activation_approved && ['paid','partially_refunded'].includes(row.status);
    const environmentLabel = row.livemode === true ? 'LIVE' : 'TEST';
    return `<tr><td>${escapeHtml(new Date(row.created_at).toLocaleString())}</td><td><span class="status-pill">${environmentLabel}</span></td><td>${escapeHtml(row.payment_kind.replaceAll('_',' '))}</td><td>${money(row.amount_cents)}</td><td>${money(row.refunded_amount_cents)}</td><td><span class="status-pill ${escapeHtml(row.status)}">${escapeHtml(row.status.replaceAll('_',' '))}</span></td><td>${referenceCell(row)}</td><td>${refundable && row.livemode === true ? `<button class="small-btn" data-refund="${row.id}" data-amount="${Number(row.amount_cents || 0) - Number(row.refunded_amount_cents || 0)}">Refund</button>` : 'Locked pending validation'}</td></tr>`;
  }));
  $('#paymentTransactions').querySelectorAll('[data-refund]').forEach(button => button.addEventListener('click', () => {
    if (!confirm(`Issue a live refund of ${money(button.dataset.amount)}? This moves real money and cannot be undone.`)) return;
    run('Creating authorized refund', async () => { const result = await supabase.functions.invoke('create-refund', { body:{ transactionId:button.dataset.refund } }); requireOk(result); await loadPayments(); });
  }));
}
document.querySelectorAll('[data-payment-view]').forEach(button => button.addEventListener('click', () => {
  paymentView = button.dataset.paymentView;
  document.querySelectorAll('[data-payment-view]').forEach(item => { item.classList.toggle('active', item === button); item.setAttribute('aria-selected', String(item === button)); });
  renderPaymentTransactions();
}));

async function loadPayments() {
  const [settingsResult, transactionResult, statusResult, payoutStatusResult, payoutScheduleResult, replacementConsentResult, replacementCandidateResult] = await Promise.all([
    supabase.from('payment_settings').select('provider,payments_enabled,product_payments_enabled,service_payments_enabled,live_activation_approved,stripe_account_id').single(),
    supabase.from('payment_transactions').select('id,payment_kind,amount_cents,refunded_amount_cents,status,currency,stripe_checkout_session_id,stripe_payment_intent_id,order_id,service_request_id,estimate_id,livemode,created_at').order('created_at', { ascending:false }).limit(200),
    supabase.functions.invoke('payment-status'),
    supabase.functions.invoke('create-connect-account-session', { body:{ statusOnly:true } }),
    supabase.functions.invoke('manage-payout-schedule', { body:{} }),
    supabase.from('ogreena_replacement_connect_consents').select('consented_at,revoked_at').eq('id', true).maybeSingle(),
    supabase.from('ogreena_replacement_connect_candidates').select('status').eq('id', true).maybeSingle()
  ]);
  if (settingsResult.error) throw settingsResult.error;
  if (transactionResult.error) throw transactionResult.error;
  paymentSettings = settingsResult.data;
  paymentRows = transactionResult.data || [];
  await loadProductShipping();
  const livePaymentRows = paymentRows.filter(row => row.livemode === true);
  const productRows = livePaymentRows.filter(row => paymentGroup(row) === 'product');
  const serviceRows = livePaymentRows.filter(row => paymentGroup(row) === 'service');
  const refunded = livePaymentRows.reduce((sum,row) => sum + Number(row.refunded_amount_cents || 0), 0);
  $('#productSales').textContent = money(paymentTotal(productRows));
  $('#serviceSales').textContent = money(paymentTotal(serviceRows));
  $('#refundedTotal').textContent = money(refunded);
  const testTransactionCount = paymentRows.length - livePaymentRows.length;
  $('#productSalesMeta').textContent = `${productRows.length} LIVE transaction${productRows.length === 1 ? '' : 's'} recorded; refunds deducted.${testTransactionCount ? ` ${testTransactionCount} test transaction${testTransactionCount === 1 ? '' : 's'} excluded.` : ''}`;
  $('#serviceSalesMeta').textContent = `${serviceRows.length} LIVE transaction${serviceRows.length === 1 ? '' : 's'} recorded; refunds deducted.`;
  const merchantMatches = paymentSettings?.stripe_account_id === OGREENA_LIVE_MERCHANT;
  const stripePayoutMatches = payoutStatusResult.data?.accountId === OGREENA_LIVE_MERCHANT && payoutStatusResult.data?.livemode === true;
  const payoutStatus = stripePayoutMatches ? payoutStatusResult.data?.payoutStatus : null;
  $('#paymentState').textContent = merchantMatches
    ? 'Ogreena LLC’s existing live Stripe merchant is connected. Bank and identity details remain secured by Stripe.'
    : 'The live Stripe merchant mapping does not match Ogreena LLC. Checkout remains disabled.';
  $('#dashboardPayoutDestination').textContent = payoutStatus?.connected && payoutStatus.destination
    ? [payoutStatus.destination.label, payoutStatus.destination.last4 ? `•••• ${payoutStatus.destination.last4}` : ''].filter(Boolean).join(' ')
    : (payoutStatusResult.error ? 'Check in Stripe' : 'Not connected');
  $('#dashboardPayoutRequirements').textContent = payoutStatus?.pastDue
    ? 'Past due'
    : (payoutStatus?.informationRequired ? 'Information required' : (payoutStatus ? 'Current' : 'Check in Stripe'));
  const payoutSchedule = payoutScheduleResult.data;
  const payoutScheduleMatches = payoutSchedule?.accountId === 'acct_1UUtHREjIGxDre3j' && payoutSchedule?.livemode === true;
  $('#dashboardPayoutSchedule').textContent = payoutScheduleMatches
    ? (payoutSchedule.dailyEnabled ? 'Daily automatic payouts enabled' : `${payoutSchedule.updatedSchedule?.interval || 'Unknown'} schedule`)
    : 'Check in Stripe';
  const nextPayout = payoutScheduleMatches ? payoutSchedule.nextAutomaticPayout : null;
  $('#dashboardNextPayout').textContent = nextPayout
    ? `${money(nextPayout.amount)} ${String(nextPayout.currency || '').toUpperCase()} · expected ${new Date(nextPayout.arrivalDate * 1000).toLocaleDateString()}`
    : 'No pending automatic payout; eligible available funds follow Stripe’s schedule.';
  const dailyButton = document.querySelector('[data-enable-daily-payouts]');
  dailyButton.hidden = Boolean(payoutScheduleMatches && payoutSchedule.dailyEnabled);
  const allPublicGatesOpen = Boolean(paymentSettings?.payments_enabled && paymentSettings?.product_payments_enabled && paymentSettings?.service_payments_enabled && paymentSettings?.live_activation_approved);
  $('#paymentDetails').innerHTML = `<div><dt>Product checkout</dt><dd>${paymentSettings?.product_payments_enabled ? 'Configured' : 'Disabled'}</dd></div><div><dt>Service checkout</dt><dd>${paymentSettings?.service_payments_enabled ? 'Configured' : 'Disabled'}</dd></div><div><dt>Signed payment backend</dt><dd>${statusResult.data?.configured ? 'Connected' : 'Check required'}</dd></div><div><dt>Public charging</dt><dd>${allPublicGatesOpen ? 'Enabled' : 'Disabled'}</dd></div>`;
  const replacementConsent = replacementConsentResult.data;
  const replacementCandidate = replacementCandidateResult.data;
  const consented = Boolean(replacementConsent?.consented_at && !replacementConsent?.revoked_at);
  const consentCard = document.querySelector('.replacement-consent-card');
  consentCard.dataset.consented = String(consented);
  $('#startReplacementOnboarding').hidden = !consented;
  $('#startReplacementOnboarding').textContent = replacementCandidate ? 'Continue Embedded Onboarding' : 'Create Account & Start Embedded Onboarding';
  $('#replacementConsentStatus').textContent = replacementCandidate
    ? `Owner consent recorded. Replacement candidate status: ${replacementCandidate.status.replaceAll('_',' ')}.`
    : (consented ? 'Owner consent recorded. No replacement Stripe account has been created.' : 'Owner consent has not been recorded. No replacement Stripe account can be created.');
  renderPaymentTransactions();
}
document.querySelector('[data-enable-daily-payouts]')?.addEventListener('click', () => run('Enabling daily automatic payouts', async () => {
  const result = await supabase.functions.invoke('manage-payout-schedule', { body:{ action:'enable_daily' } });
  const data = requireOk(result);
  if (data.accountId !== 'acct_1UUtHREjIGxDre3j' || data.livemode !== true || data.dailyEnabled !== true) {
    throw new Error('Stripe did not verify daily automatic payouts for Ogreena.');
  }
  await loadPayments();
}));
$('#recordReplacementConsent')?.addEventListener('click',()=>run('Recording replacement-account consent',async()=>{
  if (!$('#replacementConsent').checked) throw new Error('Check the consent box before continuing.');
  const { data:{ user }, error:userError } = await supabase.auth.getUser();
  if (userError || !user) throw new Error('Authenticated owner access is required.');
  requireOk(await supabase.from('ogreena_replacement_connect_consents').insert({
    id:true,
    owner_id:user.id,
    existing_merchant_account_id:OGREENA_LIVE_MERCHANT,
    terms_version:'ogreena-replacement-live-v1',
  }));
  await loadPayments();
}));
async function openReplacementOnboarding(){
  const button = $('#startReplacementOnboarding');
  button.disabled = true;
  $('#replacementOnboardingPanel').hidden = false;
  $('#replacementOnboardingStatus').textContent = 'Opening Stripe’s secure live onboarding form…';
  try {
    const { data, error } = await supabase.functions.invoke('create-ogreena-replacement-onboarding', { body:{} });
    if (error) throw new Error(await readFunctionError(error, data, 'The secure onboarding request was rejected.'));
    if (data?.livemode !== true || data?.mode !== 'onboarding') throw new Error('The onboarding session returned an unsafe Stripe environment.');
    const { loadConnectAndInitialize } = await import('https://cdn.jsdelivr.net/npm/@stripe/connect-js@3.3.1/+esm');
    let initialSecret = data.clientSecret;
    replacementConnectInstance = loadConnectAndInitialize({
      publishableKey:data.publishableKey,
      fetchClientSecret:async()=>{
        if (initialSecret) { const secret = initialSecret; initialSecret = undefined; return secret; }
        const refreshed = await supabase.functions.invoke('create-ogreena-replacement-onboarding', { body:{} });
        if (refreshed.error || refreshed.data?.livemode !== true || refreshed.data?.mode !== 'onboarding') {
          throw new Error(await readFunctionError(refreshed.error, refreshed.data, 'Unable to refresh the secure Stripe onboarding session.'));
        }
        return refreshed.data.clientSecret;
      },
      appearance:{ overlays:'dialog', variables:{ colorPrimary:'#0f6943', colorBackground:'#fffdf6', colorText:'#163e2d', borderRadius:'12px' } },
    });
    const banner = replacementConnectInstance.create('notification-banner');
    const onboarding = replacementConnectInstance.create('account-onboarding');
    $('#replacementStripeNotification').replaceChildren(banner);
    $('#replacementStripeOnboarding').replaceChildren(onboarding);
    $('#replacementOnboardingStatus').textContent = 'Stripe-secured business verification and payout setup';
    await loadPayments();
  } catch (error) {
    $('#replacementOnboardingStatus').textContent = error.message || 'The secure Stripe onboarding form could not be opened.';
  } finally {
    button.disabled = false;
  }
}
async function readFunctionError(error, data, fallback){
  if (data?.error) return data.error;
  const response = error?.context;
  if (response?.clone) {
    try {
      const payload = await response.clone().json();
      if (payload?.error) return payload.error;
    } catch {}
  }
  return fallback || error?.message || 'The request could not be completed.';
}
$('#startReplacementOnboarding')?.addEventListener('click',()=>{
  const dialog = $('#replacementReauthDialog');
  $('#replacementReauthPassword').value = '';
  $('#replacementReauthStatus').textContent = '';
  dialog.showModal();
  $('#replacementReauthPassword').focus();
});
$('#cancelReplacementReauth')?.addEventListener('click',()=>$('#replacementReauthDialog').close());
$('#replacementReauthForm')?.addEventListener('submit',async event=>{
  event.preventDefault();
  const password = $('#replacementReauthPassword').value;
  const status = $('#replacementReauthStatus');
  const submit = event.currentTarget.querySelector('[type="submit"]');
  submit.disabled = true;
  status.textContent = 'Verifying your Ogreena account…';
  try {
    const { data:{ user }, error:userError } = await supabase.auth.getUser();
    if (userError || !user?.email) throw new Error('Sign in to your authorized owner account again.');
    const { data, error } = await supabase.auth.signInWithPassword({ email:user.email, password });
    if (error || data.user?.id !== user.id) throw new Error('The password did not verify the authorized owner account.');
    $('#replacementReauthPassword').value = '';
    $('#replacementReauthDialog').close();
    await openReplacementOnboarding();
  } catch (error) {
    status.textContent = error.message || 'Owner reauthentication failed.';
  } finally {
    $('#replacementReauthPassword').value = '';
    submit.disabled = false;
  }
});
document.querySelectorAll('[data-stripe-path]').forEach(button => button.addEventListener('click', () => {
  // Stripe Dashboard is the secure hosted interface for the business's direct account.
  // Do not hardcode an account ID: Stripe selects the authenticated Ogreena account.
  window.open(`https://dashboard.stripe.com/${button.dataset.stripePath}`, '_blank', 'noopener');
}));
document.querySelector('[data-payment-setup]')?.addEventListener('click',()=>{
  sessionStorage.removeItem('ogreena-stripe-mode');
  location.href='payment-setup/';
});
document.querySelector('[data-live-validation-checkout]')?.addEventListener('click',()=>run('Opening the owner-only $0.50 live checkout',async()=>{
  const result=await supabase.functions.invoke('create-live-validation-checkout',{body:{}});
  const data=requireOk(result);
  if(!data?.url)throw new Error('The controlled live checkout URL was not returned');
  location.href=data.url;
}));

async function initialize() {
  const denied = $('#deniedPanel'), dashboard = $('#ownerDashboard'), authStatus = $('#ownerStatus');
  let sessionResult = await Promise.race([
    supabase.auth.getSession(),
    new Promise(resolve => setTimeout(() => resolve({ data:{ session:null }, error:new Error('Session check timed out') }), 8000))
  ]);
  let session = sessionResult.data?.session;
  if (!session?.user) {
    const handoff = JSON.parse(window.sessionStorage.getItem(OWNER_SESSION_HANDOFF_KEY) || 'null');
    if (handoff?.access_token && handoff?.refresh_token) {
      sessionResult = await Promise.race([
        supabase.auth.setSession(handoff),
        new Promise(resolve => setTimeout(() => resolve({ data:{ session:null }, error:new Error('Session restore timed out') }), 8000))
      ]);
      session = sessionResult.data?.session;
    }
  }
  if (sessionResult.error || !session?.user) { authStatus.innerHTML = 'Your owner session is not active in this browser. <a href="../auth/?mode=signin">Sign in to continue</a>.'; return; }
  window.sessionStorage.removeItem(OWNER_SESSION_HANDOFF_KEY);
  const [roleResult,ownerResult,leadAccessResult,accountingAccessResult]=await Promise.all([
    supabase.from('user_roles').select('role').eq('user_id',session.user.id).maybeSingle(),
    supabase.rpc('is_ogreena_owner'),supabase.rpc('has_business_lead_access'),supabase.rpc('has_accounting_access')
  ]);
  const role=roleResult.error?null:roleResult.data;
  currentUserRole=ownerResult.data===true?'owner':role?.role||null;
  const isOwner=ownerResult.error===null&&ownerResult.data===true;
  const hasLeadAccess=leadAccessResult.error===null&&leadAccessResult.data===true;
  const hasAccountingAccess=accountingAccessResult.error===null&&accountingAccessResult.data===true;
  if (!isOwner && !hasLeadAccess && !hasAccountingAccess) { authStatus.textContent = 'This account is not authorized for the Owner Dashboard, Leads, or Accounting.'; return; }
  leadOnlyStaff=!isOwner&&role?.role==='employee'&&hasLeadAccess&&!hasAccountingAccess;
  accountingOnlyUser=!isOwner&&!leadOnlyStaff&&hasAccountingAccess;
  applyLeadOnlyStaffMode();
  applyAccountingOnlyMode();
  currentUserId = session.user.id;
  denied.hidden = true; dashboard.hidden = false;
  if(accountingOnlyUser){document.querySelectorAll('[data-owner-tab]').forEach(button=>button.classList.toggle('active',button.dataset.ownerTab==='accounting'));}else applyOwnerRoute();
  const initialSection=leadOnlyStaff?'leads':accountingOnlyUser?'accounting':location.hash==='#leads'?'leads':location.hash==='#accounting'?'accounting':location.hash.startsWith('#operations:')?'operations':'overview';
  await ensureOwnerSectionLoaded(initialSection);
  setStatus('All owner controls loaded');
}

initialize().catch(error => setStatus(error.message || 'Dashboard failed to load', true));
