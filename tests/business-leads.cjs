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
assert.equal(mapped[0].contact_permission, 'unknown', 'CSV contact permission is never inferred');
assert.equal(mapped[0].verification_status, 'verified', 'reviewed listing status is preserved');
assert.equal(mapped[0].access_requirement, 'free', 'reviewed access requirement is preserved');
assert.equal(mapped[0].original_url, mapped[1].original_url, 'tracking fragments are removed for dedupe');
assert.equal(mapped[2].status, 'estimate_sent', 'an explicitly sent quote maps into the workflow');
assert.equal(mapped[3].status, 'new', 'a literal No quote value never becomes estimate-sent');
assert.equal(mapped[3].job_value_cents, null, 'posted requester budgets are not reported as job value before a win');
const seedSql = fs.readFileSync('supabase/migrations/20261209160000_seed_existing_business_leads.sql', 'utf8');
assert(seedSql.includes('on conflict (source_key) do nothing'), 'seed migration is idempotent by normalized listing URL');
assert.equal((seedSql.match(/^  \('/gm) || []).length, 34, 'seed migration contains 34 original unique tracker opportunities');
assert(sql.includes('business_name_verified boolean not null default false'), 'business identity verification is stored separately');
assert(seedSql.includes('business_name_verified=true'), 'only reviewed vendor identities are explicitly marked verified');
assert(!/'new', null, [1-9][0-9]*, null, 0,/.test(seedSql), 'posted rates and requester budgets are not seeded as confirmed job values');

const complete = { id:'selborne', lead_type:'commercial', customer_name:'Selborne Properties', business_name_verified:true, phone:'510-254-6400', phone_verified:true, email:'info@selborneproperties.com', email_verified:true, opportunity_type:'vendor_registration', verification_status:'verified', availability_status:'Active vendor network', last_verified_at:'2026-12-10', service:'Cleaning and turnover services; maintenance', location:'Oakland', discovered_at:'2026-10-10', status:'awaiting_response' };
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
const residential={id:'residential-request',lead_type:'residential',customer_name:'Avery Rivera',business_name_verified:false,phone:'510-555-0134',phone_verified:true,email:'avery@example.com',email_verified:true,contact_permission:'shared_with_consent',opportunity_type:'service_request',verification_status:'verified',availability_status:'Active request',last_verified_at:'2026-12-10',service:'Housekeeping',location:'Oakland',discovered_at:'2026-12-10',status:'new'};
assert.equal(sandbox.assess(residential,'2026-12-10').qualified,true,'residential lead qualifies without a business name when active details and contact permission are verified');
assert.equal(sandbox.assess({...residential,contact_permission:'unknown'},'2026-12-10').qualified,false,'unknown residential contact permission is not qualified');
assert.equal(sandbox.assess({...residential,opportunity_type:'discussion'},'2026-12-10').qualified,false,'a residential discussion is not an active service request');
assert.equal(sandbox.assess({...residential,availability_status:'Unverified'},'2026-12-10').qualified,false,'residential opportunity must be explicitly active');
assert.equal(sandbox.assess({...residential,customer_name:'Oakland requester'},'2026-12-10').qualified,false,'platform-only requester names are not treated as customer names');
assert.equal(sandbox.assess({...complete,business_name_verified:false},'2026-12-10').qualified,false,'commercial leads still require verified business identity');
const services=['Carpet Cleaning','Commercial Cleaning','Deep Cleaning','Electrical Services','Facilities Maintenance','Floor Polishing','Hauling & Junk Removal','HVAC — Heating & Air Conditioning','House Cleaning','Janitorial Services','Landscaping','Move-In/Move-Out Cleaning','Mattress Cleaning','Pressure Washing','Tile & Grout Cleaning','Upholstery Cleaning','Water Restoration','Window Cleaning'];
for (const service of services) assert.equal(sandbox.assess({...residential,service},'2026-12-10').qualified,true,`${service} remains within the 18 service categories`);
Object.assign(sandbox,{escapeHtml:value=>String(value??'').replace(/[&<>\x27"]/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;',"'":'&#39;','"':'&quot;'}[char])),LEAD_STATUS_LABELS:{new:'New'},LEAD_STATUSES:['new'],todayLocal:()=> '2026-12-10',formatLeadDate:value=>value||'Not available',money:cents=>String(cents)});
const loadBusinessLeadsAt=ownerJs.indexOf('async function loadBusinessLeads',leadCardStart);
vm.runInContext(`${ownerJs.slice(leadCardStart,loadBusinessLeadsAt)};globalThis.renderLead=leadCard;`,sandbox);
const residentialCard=sandbox.renderLead(residential,[],[],false,null);
for(const text of ['Avery Rivera','Housekeeping','Oakland','Call 510-555-0134','Email avery@example.com','tel:5105550134','mailto:avery@example.com']) assert(residentialCard.includes(text),`residential card displays ${text}`);
const withheldCard=sandbox.renderLead({...residential,contact_permission:'unknown'},[],[],false,null);
assert(!withheldCard.includes('tel:510-555-0134')&&!withheldCard.includes('mailto:avery@example.com'),'residential contact actions stay hidden until permission is documented');
const liveTracker=fs.readFileSync('/Users/townbusiness/Documents/ChatGPT/Ogreena Project/lead-tracker.csv','utf8');
const trackerRows=sandbox.parse(liveTracker);
assert.equal(trackerRows.length,38,'all source tracker records are retained');
assert(['business name verified','qualification status','qualification reason'].every(field=>Object.hasOwn(trackerRows[0],field)),'source tracker includes qualification evidence and exclusion reasons');
assert.equal(trackerRows.filter(row=>row['qualification status']==='Qualified').length,2,'only two current tracker records meet the existing qualification rules');
assert.equal(trackerRows.filter(row=>row['qualification status']==='Duplicate').length,2,'duplicate source rows remain marked and excluded');
assert(ownerJs.includes('Qualified ${categoryName} leads')&&ownerJs.includes('Incomplete / excluded '),'dashboard separates qualified and incomplete opportunities by category');
for (const category of ['incoming','residential','commercial']) assert(html.includes(`data-lead-category="${category}"`), `${category} lead view is present`);
assert(ownerJs.includes('A business name is not required.'), 'residential qualification states that a business name is not required');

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
