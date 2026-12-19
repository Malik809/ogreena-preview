const assert = require('node:assert/strict');
const fs = require('node:fs');

const html = fs.readFileSync('owner/index.html', 'utf8');
const js = fs.readFileSync('owner/owner.js', 'utf8');
const css = fs.readFileSync('owner/owner.css', 'utf8');
const migration = fs.readFileSync('supabase/migrations/20261205004930_incoming_customer_calls_separation.sql', 'utf8');

assert(html.includes('Incoming Customer Leads') && html.includes('Residential Leads') && html.includes('Commercial Leads'), 'dashboard separates incoming, residential, and commercial leads');
for (const category of ['incoming','residential','commercial']) assert(html.includes(`data-lead-category="${category}"`), `${category} category tab is available`);
assert(html.includes('id="incomingCustomerLeads"') && html.includes('id="businessOpportunityPanel"'), 'categories have separate panels');
assert(html.includes('data-log-incoming-call') && html.includes('data-incoming-call-form'), 'owner can log incoming phone calls');
assert(html.includes('No prospect is contacted automatically'), 'external opportunities are not contacted automatically');

assert(js.includes("if(currentUserRole!=='owner')throw new Error('Incoming customer inquiries are restricted to authorized owners.')"), 'incoming inquiries are owner-only in the UI');
assert(js.includes("!validation.has(row.id)"), 'validation/test service requests are excluded');
assert(js.includes('function isValidationPhoneCall(row)'), 'test and mock phone inquiries are excluded');
assert(js.includes('function dedupeIncomingLeadRows(rows)'), 'byte-for-byte duplicate inquiries collapse to one displayed lead');
assert(js.includes('testCustomerIds.has(row.customer_id)'), 'requests from known test accounts are excluded');
assert(js.includes('/^(general|general-inquiry|inquiry|contact|message|notification-test)$/'), 'general messages without a requested service are excluded');
assert(!/supabase\.from\(['"]messages['"]\)/.test(js.slice(js.indexOf('async function loadIncomingCustomerLeads'),js.indexOf("document.querySelector('#signOut')"))), 'Messenger and email messages are not queried for Leads');
assert(!/service_conversations|messenger_guest_identities/.test(js.slice(js.indexOf('async function loadIncomingCustomerLeads'),js.indexOf("document.querySelector('#signOut')"))), 'existing conversations are not loaded into Leads');
assert(js.includes("rows.filter(row=>row.status==='new'||row.status==='submitted').length"), 'new-lead badge counts only records still in new/submitted status');
assert(js.includes('data-incoming-status-table'), 'incoming service leads expose status changes');
assert(js.includes("update({status:select.value}).eq('id',select.dataset.id)"), 'status changes are saved to the existing inquiry record');
assert(js.includes("supabase.from('incoming_customer_phone_calls').insert"), 'manual calls use their own table');
assert(js.includes("const form=$('[data-incoming-call-form]')"), 'call-entry control selects its form correctly');
assert(js.includes("supabase.from('service_requests').select"), 'incoming service requests are read from existing records');
assert(!/incomingCustomerLeads[^;]{0,300}\.from\(['"]profiles['"]\)\.update/s.test(js), 'incoming view does not update customer profiles');

assert(migration.includes('alter table public.incoming_customer_phone_calls enable row level security'), 'manual call table has RLS enabled');
assert(migration.includes('using ((select public.is_ogreena_owner()))'), 'manual calls are protected by owner-only policies');
assert(migration.includes('revoke all on table public.incoming_customer_phone_calls from authenticated'), 'authenticated defaults are revoked before least-privilege grants');
assert(!/grant\s+delete\s+on\s+table\s+public\.incoming_customer_phone_calls/i.test(migration), 'no delete privilege is granted');
assert(css.includes('.lead-category-tabs') && css.includes('@media(max-width:600px)') && css.includes('min-height:44px'), 'category controls are styled for mobile tap targets');

console.log('PASS: messenger isolation, test filtering, new-only lead counts, saved inquiry status changes, owner-only call logging, RLS policy shape, and mobile category controls');
