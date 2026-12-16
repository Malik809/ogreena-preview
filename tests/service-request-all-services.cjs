const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');

const source=fs.readFileSync('supabase/functions/submit-service-request/index.ts','utf8');
const mapSource=source.match(/const services=new Map\((\[[\s\S]*?\])\);/);
assert(mapSource,'request function contains its service allowlist');
const serviceMap=new Map(vm.runInNewContext(mapSource[1]));
const expected=new Map([
  ['carpet-cleaning','Carpet Cleaning'],['commercial-cleaning','Commercial Cleaning'],['deep-cleaning','Deep Cleaning'],
  ['electrical-services','Electrical Services'],['facilities-maintenance','Facilities Maintenance'],['house-cleaning','House Cleaning'],
  ['janitorial-services','Janitorial Services'],['move-in-move-out-cleaning','Move-In / Move-Out Cleaning'],['pressure-washing','Pressure Washing'],
  ['tile-grout-cleaning','Tile & Grout Cleaning'],['upholstery-cleaning','Upholstery Cleaning'],['window-cleaning','Window Cleaning'],
  ['water-restoration','Water Restoration'],['landscaping','Landscaping'],['hauling','Hauling & Junk Removal'],
  ['hvac-contractor-connections','HVAC — Heating & Air Conditioning'],['mattress-cleaning','Mattress Cleaning'],['floor-polishing','Floor Polishing']
]);
assert.deepEqual([...serviceMap.entries()].sort(([a],[b])=>a.localeCompare(b)), [...expected.entries()].sort(([a],[b])=>a.localeCompare(b)));
assert.equal(serviceMap.size,18,'edge request function accepts each of the 18 service slugs exactly once');
for(const slug of ['hvac-contractor-connections','landscaping','floor-polishing','hauling','mattress-cleaning','water-restoration'])assert(serviceMap.has(slug),`${slug} is accepted`);
assert(source.includes('idempotency_key:idempotencyKey'),'existing public-request idempotency key is retained');
assert(source.includes("if(recent)return json({saved:true,duplicate:true"),'recent duplicate request guard remains in place');
assert(source.includes("if(saveError?.code==='23505')"),'database unique-key duplicate guard remains in place');
assert(source.includes("submitted_via:'public_form'"),'first-party public requests remain identifiable in service request history');

const migration=fs.readFileSync('supabase/migrations/20261215231739_add_missing_service_request_categories.sql','utf8');
for(const [slug,name] of [['hvac-contractor-connections','HVAC — Heating & Air Conditioning'],['mattress-cleaning','Mattress Cleaning'],['floor-polishing','Floor Polishing']]){
  assert(migration.includes(`'${slug}'`),`${slug} is inserted into the customer request catalog`);
  assert(migration.includes(`'${name}'`),`${slug} has its customer-facing service name`);
}
assert((migration.match(/\n\s+true\n/g)||[]).length>=3,'new catalog services are available to request');
assert(migration.includes('on conflict (id) do nothing'),'existing service records are not overwritten');

const requestUi=fs.readFileSync('auth/owner-auth.js','utf8');
const incomingUi=fs.readFileSync('owner/owner.js','utf8');
assert(requestUi.includes("from('services').select('id,name,summary,display_order,visible').eq('visible',true)"),'customer request form draws available categories from the public service catalog');
assert(requestUi.includes('create_multi_service_request'),'customer submissions continue through the secure existing RPC');
assert(incomingUi.includes("supabase.from('service_requests').select('id,customer_id,customer_name,customer_email,customer_phone,service_slug"),'Incoming Customer Leads reads customer requests with available contact and service details');
assert(incomingUi.includes('if(currentUserRole!==\'owner\')throw new Error(\'Incoming customer inquiries are restricted to authorized owners.\')'),'incoming lead authorization guard remains unchanged');
console.log('PASS: all 18 service slugs, 3 missing request categories, idempotency, secure RPC path, and Incoming Customer Leads routing');
