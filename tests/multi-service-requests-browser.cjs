const { chromium }=require('playwright');
const base=process.env.SITE_URL||'http://127.0.0.1:4173';
const user={id:'00000000-0000-4000-8000-000000000021',email:'customer@example.invalid',email_confirmed_at:new Date().toISOString(),role:'authenticated'};
const services=[
  ['carpet-cleaning','Carpet Cleaning'],['commercial-cleaning','Commercial Cleaning'],['deep-cleaning','Deep Cleaning'],
  ['electrical-services','Electrical Services'],['facilities-maintenance','Facilities Maintenance'],['house-cleaning','House Cleaning'],
  ['janitorial-services','Janitorial Services'],['move-in-move-out-cleaning','Move-In / Move-Out Cleaning'],['pressure-washing','Pressure Washing'],
  ['tile-grout-cleaning','Tile & Grout Cleaning'],['upholstery-cleaning','Upholstery Cleaning'],['window-cleaning','Window Cleaning'],
  ['water-restoration','Water Restoration'],['landscaping','Landscaping'],['hauling','Hauling & Junk Removal'],
  ['hvac-contractor-connections','HVAC — Heating & Air Conditioning'],['mattress-cleaning','Mattress Cleaning'],['floor-polishing','Floor Polishing']
].map(([id,name],index)=>({id,name,summary:'',display_order:index+1,visible:true}));
const expectedServices=services.map(service=>service.id);
const prices=[
  {id:'carpet-cleaning-landing',category:'carpet-cleaning',service_slug:'carpet-cleaning',name:'Landing',price_cents:3000,pricing_type:'fixed',unit_label:'',active:true,display_order:1},
  {id:'housekeeping-one-team-member-basic-cleaning-2-hrs',category:'housekeeping',service_slug:'house-cleaning',name:'One Team Member Basic Cleaning (2 hrs)',price_cents:20000,pricing_type:'fixed',unit_label:'',active:true,display_order:2}
];

async function mockCustomer(page){
  await page.addInitScript(({user})=>localStorage.setItem('ogreena-auth-session',JSON.stringify({access_token:'mock-access',refresh_token:'mock-refresh',expires_in:3600,expires_at:Math.floor(Date.now()/1000)+3600,token_type:'bearer',user})),{user});
  await page.route('**/auth/v1/user',route=>route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(user)}));
  await page.route('**/rest/v1/rpc/create_multi_service_request',async route=>{
    const body=route.request().postDataJSON();
    if(body.selected_items.length!==expectedServices.length)throw new Error('RPC did not receive all 18 selected services');
    const received=body.selected_items.map(item=>item.service_slug).sort();
    if(JSON.stringify(received)!==JSON.stringify([...expectedServices].sort()))throw new Error('RPC did not receive the complete expected service set');
    if(!body.request_address_street||!body.request_customer_phone||!body.requested_date)throw new Error('RPC missing contact, property information, or preferred date');
    await route.fulfill({status:200,contentType:'application/json',body:JSON.stringify('11111111-2222-4333-8444-555555555555')});
  });
  await page.route('**/rest/v1/**',route=>{
    const url=route.request().url();let body=[];
    if(url.includes('/user_roles'))body={role:'customer'};
    else if(url.includes('/profiles'))body={display_name:'Demo Customer',phone:'5105550123',property_street_address:'100 Saved Street',property_unit:'',property_city:'Oakland',property_state:'CA',property_zip:'94609',property_type:'house'};
    else if(url.includes('/service_price_items'))body=prices;
    else if(url.includes('/services?'))body=services;
    else if(url.includes('/job_applications')||url.includes('/employee_access_requests'))body=null;
    return route.fulfill({status:200,contentType:'application/json',headers:{'content-range':'0-0/1'},body:JSON.stringify(body)});
  });
}

(async()=>{
  console.log('Starting multi-service browser verification');
  const browser=await chromium.launch({headless:true});
  for(const viewport of [{name:'desktop',width:1280,height:900},{name:'iphone',width:390,height:844}]){
    console.log(`${viewport.name}: opening customer profile`);
    const page=await browser.newPage({viewport});page.setDefaultTimeout(15000);page.on('pageerror',error=>console.error(`${viewport.name} page error:`,error.message));await mockCustomer(page);
    await page.goto(`${base}/auth/`,{waitUntil:'domcontentloaded'});
    await page.getByRole('heading',{name:'Service Requests'}).waitFor();
    await page.locator('[data-request-category]').first().waitFor();
    for(const service of services){
      await page.locator(`[data-request-category="${service.id}"]`).click();
      if(service.id==='carpet-cleaning')await page.locator('[data-request-choice="carpet-cleaning-landing"]').check();
      else if(service.id==='house-cleaning')await page.locator('[data-request-choice="housekeeping-one-team-member-basic-cleaning-2-hrs"]').check();
      else await page.locator(`[data-request-choice="general:${service.id}"]`).check();
    }
    if((await page.locator('#requestSelectionCount').innerText()).trim()!=='18 services selected')throw new Error(`${viewport.name}: all 18 service categories could not be selected`);
    await page.getByLabel('Street address',{exact:true}).fill('5600 Martin Luther King Jr Way');
    const requestedDate=new Date();requestedDate.setDate(requestedDate.getDate()+5);
    await page.getByLabel('Preferred service date').fill(requestedDate.toISOString().slice(0,10));
    await page.getByRole('button',{name:'Send Request to Ogreena'}).click();
    await page.locator('#requestConfirmation').filter({hasText:'Request sent to Ogreena'}).waitFor();
    const overflow=await page.evaluate(()=>document.documentElement.scrollWidth>document.documentElement.clientWidth);
    if(overflow)throw new Error(`${viewport.name}: horizontal overflow detected`);
    console.log(`${viewport.name}: all 18 service categories, multi-service RPC, confirmation, and responsive layout PASS`);
    await page.close();
  }
  await browser.close();
})().catch(error=>{console.error(error.stack||error);process.exit(1)});
