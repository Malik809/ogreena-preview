const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const ownerJs = fs.readFileSync('owner/owner.js', 'utf8');
const html = fs.readFileSync('owner/index.html', 'utf8');
const css = fs.readFileSync('owner/owner.css', 'utf8');
const sql = fs.readFileSync('supabase/migrations/20261203201724_business_leads_dashboard.sql', 'utf8');
const start = ownerJs.indexOf('function safeListingUrl');
const end = ownerJs.indexOf('function leadCard', start);
assert(start >= 0 && end > start, 'CSV parser helpers exist');
const sandbox = { URL, Date };
vm.createContext(sandbox);
vm.runInContext(`${ownerJs.slice(start, end)};globalThis.parse=parseLeadCsv;globalThis.map=leadCsvRecord;`, sandbox);
const qualificationStart=ownerJs.indexOf('function qualificationForLead');
const leadCardStart=ownerJs.indexOf('function leadCard',qualificationStart);
vm.runInContext(`${ownerJs.slice(qualificationStart,leadCardStart)};globalThis.assess=qualificationForLead;globalThis.group=qualifiedLeadGroups;`,sandbox);

const fixture = [
  'source,residential/commercial,customer,city,service,date found,contacted,response,walkthrough/estimate,quote,won/lost,job value,paid,notes,application deadline,verification status,access requirement',
  'Reddit,Residential,"Oakland, requester",Oakland,House Cleaning,2026-12-03,No,,,,,,No,"Recurring twice monthly https://example.com/request/42?ref=feed#details",,verified,free',
  'Reddit,Residential,"Oakland, requester",Oakland,House Cleaning,2026-12-03,No,,,,,,No,"Duplicate https://example.com/request/42?ref=feed"',
  'Vendor portal,Commercial,Company,Oakland,Janitorial,2026-12-03,Yes,Awaiting reply,Walkthrough scheduled,Estimate sent,,250,No,"https://example.org/vendors/"',
  'Reddit,Residential,Requester,Oakland,House Cleaning,2026-12-03,No,,,,,"$300/month stated current budget",No,"https://example.com/request/43"',
  'Bad row,Residential,Unknown,Oakland,Cleaning,2026-12-03,No,,,,,,,"http://example.net/not-secure"',
].join('\n');
const parsed = sandbox.parse(fixture);
assert.equal(parsed.length, 5, 'quoted CSV fields are parsed');
const mapped = parsed.map(sandbox.map);
assert.equal(mapped.filter(Boolean).length, 4, 'unsafe non-HTTPS listing URLs are rejected');
assert.equal(mapped[0].customer_name, 'Oakland, requester', 'quoted commas survive parsing');
assert.equal(mapped[0].frequency, 'twice monthly', 'recurring cadence is imported');
assert.equal(mapped[0].phone_verified, false, 'CSV contact data is never treated as verified');
assert.equal(mapped[0].email_verified, false, 'CSV email is never treated as verified');
assert.equal(mapped[0].business_name_verified, false, 'business/customer names require explicit verification');
assert.equal(mapped[0].verification_status, 'verified', 'reviewed listing status is preserved');
assert.equal(mapped[0].access_requirement, 'free', 'reviewed access requirement is preserved');
assert.equal(mapped[0].original_url, mapped[1].original_url, 'tracking fragments are removed for dedupe');
assert.equal(mapped[2].status, 'estimate_sent', 'an explicitly sent quote maps into the workflow');
assert.equal(mapped[3].status, 'new', 'a literal No quote value never becomes estimate-sent');
assert.equal(mapped[3].job_value_cents, null, 'posted requester budgets are not reported as job value before a win');
const preparedImport = fs.readFileSync('supabase/drafts/lead_tracker_import_20261209.csv', 'utf8');
const preparedRows = sandbox.parse(preparedImport).map(sandbox.map).filter(Boolean);
assert.equal(preparedRows.length, 32, 'prepared import contains all 32 unique tracker listings');
assert.equal(new Set(preparedRows.map(row => row.original_url.toLowerCase())).size, 32, 'prepared import has no duplicate listing URLs');
assert(preparedRows.some(row => row.verification_status === 'unverified'), 'prepared import preserves uncertain availability/eligibility flags');
assert(preparedRows.some(row => row.verification_status === 'expired'), 'prepared import labels expired opportunities');
assert(preparedRows.every(row => !row.phone_verified || Boolean(row.phone)), 'verified phone flags always have a source phone number');
assert(preparedRows.every(row => !row.email_verified || Boolean(row.email)), 'verified email flags always have a source email address');
assert.equal(preparedRows.filter(row => row.phone).length, 3, 'only three source-provided phone numbers are imported');
assert.equal(preparedRows.filter(row => row.email).length, 2, 'only two source-provided email addresses are imported');
assert(preparedRows.find(row => row.customer_name === 'All County Bay Area Property Management')?.phone === '510-900-5400', 'All County public business phone is present');
assert(preparedRows.find(row => row.customer_name === 'DKD Property Management Company')?.phone === '408-297-7849', 'DKD public business phone is present');
assert(preparedRows.find(row => row.customer_name === 'Selborne Properties')?.response === 'Awaiting response', 'Selborne response history is preserved');
const seedSql = fs.readFileSync('supabase/migrations/20261209160000_seed_existing_business_leads.sql', 'utf8');
assert(seedSql.includes('on conflict (source_key) do nothing'), 'seed migration is idempotent by normalized listing URL');
assert(sql.includes('business_name_verified boolean not null default false'), 'business identity verification is stored separately');
assert(seedSql.includes('business_name_verified=true'), 'only reviewed vendor identities are explicitly marked verified');
assert.equal((seedSql.match(/^  \(/gm) || []).length, 34, 'seed migration contains 32 original plus 2 fresh unique listings');
assert(!/'new', null, [1-9][0-9]*, null, 0,/.test(seedSql), 'posted rates and requester budgets are not seeded as confirmed job values');

const complete = { id:'selborne', customer_name:'Selborne Properties', business_name_verified:true, phone:'510-254-6400', phone_verified:true, email:'info@selborneproperties.com', email_verified:true, opportunity_type:'vendor_registration', verification_status:'verified', availability_status:'Active vendor network', last_verified_at:'2026-12-10', service:'Cleaning and turnover services; maintenance', discovered_at:'2026-10-10', status:'awaiting_response' };
assert.equal(sandbox.assess(complete,'2026-12-10').qualified,true,'all three verified contacts plus active relevant opportunity qualifies');
assert.equal(sandbox.assess({...complete,business_name_verified:false},'2026-12-10').qualified,false,'unverified name is disqualified');
assert.equal(sandbox.assess({...complete,phone_verified:false},'2026-12-10').qualified,false,'unverified phone is disqualified');
assert.equal(sandbox.assess({...complete,email:null,email_verified:false},'2026-12-10').qualified,false,'missing email is disqualified');
assert.equal(sandbox.assess({...complete,verification_status:'expired'},'2026-12-10').qualified,false,'expired listing is disqualified');
assert.equal(sandbox.assess({...complete,deadline:'2026-12-09'},'2026-12-10').qualified,false,'past deadline is disqualified');
assert.equal(sandbox.assess({...complete,last_verified_at:'2026-12-02'},'2026-12-10').qualified,false,'verification older than seven days is stale');
const grouped=sandbox.group([complete,{...complete,id:'duplicate-url',original_url:'https://selborneproperties.com/partnership'},{...complete,id:'same-business-new-url'}],'2026-12-10');
assert.equal(grouped.qualified.length,1,'same business is counted once even across URLs');
assert.equal(grouped.incomplete.length,2,'duplicate records stay retained as excluded entries');
const liveTracker=fs.readFileSync('/Users/townbusiness/Documents/ChatGPT/Ogreena Project/lead-tracker.csv','utf8');
const trackerRows=sandbox.parse(liveTracker);
assert.equal(trackerRows.length,36,'all source tracker records are retained');
assert(['business name verified','qualification status','qualification reason'].every(field=>Object.hasOwn(trackerRows[0],field)),'source tracker includes qualification evidence and exclusion reasons');
assert.equal(trackerRows.filter(row=>row['qualification status']==='Qualified').length,1,'only one current tracker record meets all qualification rules');
assert.equal(trackerRows.filter(row=>row['qualification status']==='Duplicate').length,2,'duplicate source rows remain marked and excluded');
assert(ownerJs.includes('Qualified business leads')&&ownerJs.includes('Incomplete / excluded opportunities'),'dashboard separates qualified and incomplete opportunities');

for (const required of ['data-owner-tab="leads"', 'id="owner-leads"', 'data-import-leads', 'data-new-lead', 'data-lead-dialog']) {
  assert(html.includes(required), `owner dashboard includes ${required}`);
}
for (const required of ['has_business_lead_access', 'business_leads', 'business_lead_activity', 'business_lead_sync_runs', 'source_key']) {
  assert(ownerJs.includes(required), `frontend uses ${required}`);
}
assert(css.includes('@media(max-width:600px)') && css.includes('.business-lead-card'), 'mobile card layout is defined');
for (const action of ['Call ', 'Email ', 'Copy Phone Number', 'Copy Email', '>View Lead</a>', 'Response or outcome']) {
  assert(ownerJs.includes(action), `lead card provides ${action.trim()} action or field`);
}
assert(ownerJs.includes(".sort((a,b)=>"), 'new leads are sorted before older records');
for (const table of ['business_leads', 'business_lead_activity', 'business_lead_sync_runs']) {
  assert(sql.includes(`alter table public.${table} enable row level security`), `${table} has RLS enabled`);
  assert(sql.includes(`create policy ${table}_`), `${table} has explicit policies`);
}
assert(sql.includes('role=\'employee\'') && sql.includes('public.is_ogreena_owner()'), 'lead access requires owner or employee authorization');
assert(sql.includes('revoke all on table public.business_leads, public.business_lead_staff_access, public.business_lead_activity, public.business_lead_sync_runs from public, anon'), 'anonymous access is revoked');
assert(sql.includes('on conflict(employee_id) do update'), 'staff access can be revoked or granted without duplicate rows');
assert(sql.includes('grant select, insert, update on table public.business_leads to service_role'), 'server-only sync role can upsert leads');
assert(sql.includes('initiated_by uuid default auth.uid()'), 'scheduled sync history can be recorded without a human session');
console.log('PASS: CSV parsing, URL validation, duplicate-key preparation, private contact defaults, statuses, RLS, and responsive markup');
