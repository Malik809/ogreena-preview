const {chromium}=require('playwright');
const base=process.env.SITE_URL||'http://127.0.0.1:4173';
const owner={id:'00000000-0000-4000-8000-000000000010',email:'owner@example.invalid',role:'authenticated'};
const session={access_token:'mock-owner-access',refresh_token:'mock-owner-refresh',expires_in:3600,expires_at:Math.floor(Date.now()/1000)+3600,token_type:'bearer',user:owner};
const requests=[
  {id:'request-real',customer_id:'customer-real',customer_name:'Residential Customer',customer_email:'customer@example.com',customer_phone:'5105550123',service_slug:'carpet-cleaning',summary:'Living room carpet',details:'Please clean living room carpet',service_address:'Oakland, CA',status:'submitted',created_at:'2026-12-18T12:00:00Z'},
  {id:'request-real-duplicate',customer_id:'customer-real',customer_name:'Residential Customer',customer_email:'customer@example.com',customer_phone:'5105550123',service_slug:'carpet-cleaning',summary:'Living room carpet',details:'Please clean living room carpet',service_address:'Oakland, CA',status:'submitted',created_at:'2026-12-18T12:00:00Z'},
  {id:'request-test-marker',customer_id:'customer-real',customer_name:'Validation Test',customer_email:'customer@example.com',customer_phone:'5105550123',service_slug:'house-cleaning',summary:'test',status:'submitted',created_at:'2026-12-18T12:00:00Z'},
  {id:'request-test-account',customer_id:'customer-test',customer_name:'Someone',customer_email:'person@example.com',customer_phone:'5105550100',service_slug:'house-cleaning',summary:'Need cleaning',status:'submitted',created_at:'2026-12-18T12:00:00Z'},
  {id:'request-general',customer_id:'customer-real',customer_name:'Someone',service_slug:'general-inquiry',status:'submitted',created_at:'2026-12-18T12:00:00Z'}
];
const calls=[
  {id:'call-new',contact_name:'Phone Customer',phone:'5105550456',email:'caller@example.com',service:'Housekeeping',location:'Danville, CA',status:'new',received_at:'2026-12-18T13:00:00Z'},
  {id:'call-test',contact_name:'Test Caller',phone:'5105550400',email:null,service:'Test notification',location:'',notes:'controlled test',status:'new',received_at:'2026-12-18T14:00:00Z'},
  {id:'call-contacted',contact_name:'Earlier Caller',phone:'5105550401',email:'earlier@example.com',service:'Landscaping',location:'Walnut Creek, CA',status:'contacted',received_at:'2026-12-18T11:00:00Z'}
];
const directory={customers:[{id:'customer-real',name:'Residential Customer',phone:'5105550123',email:'customer@example.com',isTestAccount:false},{id:'customer-test',name:'Test account',phone:'5105550100',email:'person@example.com',isTestAccount:true}],requests:[]};

(async()=>{
  const browser=await chromium.launch({headless:true});
  try{
    for(const viewport of [{name:'desktop',width:1440,height:900},{name:'iphone',width:390,height:844}]){
      const page=await browser.newPage({viewport}),testRequests=structuredClone(requests),testCalls=structuredClone(calls);let messageQueries=0;
      await page.addInitScript(value=>localStorage.setItem('ogreena-auth-session',JSON.stringify(value)),session);
      await page.route('**/auth/v1/user',route=>route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(owner)}));
      await page.route('**/functions/v1/owner-customer-directory',route=>route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(directory)}));
      await page.route('**/rest/v1/**',route=>{
        const url=new URL(route.request().url()),path=url.pathname;
        if(path.endsWith('/messages'))messageQueries++;
        if(route.request().method()==='PATCH'&&path.endsWith('/service_requests')){const body=route.request().postDataJSON();const row=testRequests.find(item=>item.id===url.searchParams.get('id')?.replace('eq.',''));if(row)row.status=body.status;return route.fulfill({status:204,body:''});}
        if(route.request().method()==='PATCH'&&path.endsWith('/incoming_customer_phone_calls')){const body=route.request().postDataJSON();const row=testCalls.find(item=>item.id===url.searchParams.get('id')?.replace('eq.',''));if(row)row.status=body.status;return route.fulfill({status:204,body:''});}
        let body=[];
        if(path.endsWith('/user_roles'))body=url.search.includes('role=eq.employee')?[]:{role:'owner'};
        else if(path.endsWith('/rpc/has_business_lead_access')||path.endsWith('/rpc/is_ogreena_owner'))body=true;
        else if(path.endsWith('/business_settings'))body={id:true,business_name:'Ogreena LLC',phone:'5104729321',service_area:'Bay Area',contact_email:'owner@example.invalid'};
        else if(path.endsWith('/service_requests'))body=testRequests;
        else if(path.endsWith('/incoming_customer_phone_calls'))body=testCalls;
        else if(path.endsWith('/business_leads'))body=[];
        return route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(body)});
      });
      await page.goto(`${base}/owner/#leads`,{waitUntil:'networkidle'});
      const beforeMessages=messageQueries;
      try{await page.getByRole('tab',{name:/Incoming Customer Leads/}).waitFor({timeout:5000});}catch(error){throw new Error(`${viewport.name}: incoming category unavailable; status=${await page.locator('#globalStatus').innerText().catch(()=>'?')}; role=${await page.locator('[data-owner-tab="leads"]').getAttribute('hidden').catch(()=>'?')}`);}
      await page.locator('.incoming-customer-card').first().waitFor();
      if(messageQueries!==beforeMessages)throw new Error(`${viewport.name}: opening Leads queried Messenger messages`);
      if((await page.locator('#incomingLeadCount').innerText()).trim()!=='2')throw new Error(`${viewport.name}: expected 2 new real inquiries, saw ${await page.locator('#incomingLeadCount').innerText()}`);
      for(const excluded of ['Validation Test','Test Caller','Test account','general-inquiry'])if(await page.locator('#incomingCustomerLeadsList').getByText(excluded,{exact:false}).count())throw new Error(`${viewport.name}: excluded test/general entry appeared (${excluded})`);
      for(const required of ['Residential Customer','5105550123','customer@example.com','carpet cleaning','Oakland, CA','Phone Customer','caller@example.com','Danville, CA'])if(!await page.locator('#incomingCustomerLeadsList').getByText(required,{exact:false}).count())throw new Error(`${viewport.name}: missing lead detail ${required}`);
      const requestStatus=page.locator('[data-incoming-status-table="service_requests"][data-id="request-real"]');
      await requestStatus.selectOption('reviewing');
      await page.waitForFunction(()=>document.querySelector('#incomingLeadCount')?.textContent==='1');
      if(!await page.getByText('Contacted',{exact:true}).count())throw new Error(`${viewport.name}: contacted status was not displayed`);
      const overflow=await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth);
      if(overflow>1)throw new Error(`${viewport.name}: horizontal overflow ${overflow}px`);
      if(await page.locator('[data-operation="messages"]').count())throw new Error(`${viewport.name}: duplicate Messages tab remains in Business Operations`);
      if(await page.locator('[data-owner-messenger]').count()!==1)throw new Error(`${viewport.name}: main Messenger tab is missing or duplicated`);
      await page.locator('[data-owner-messenger]').click();
      await page.locator('.owner-messenger').waitFor();
      await page.locator('[data-owner-tab="operations"]').click();
      await page.locator('[data-operation="requests"].active').waitFor();
      if(await page.locator('[data-operation="messages"]').count())throw new Error(`${viewport.name}: Business Operations exposes a Messages subtab`);
      await page.locator('#operationList').getByText('Customer',{exact:false}).first().waitFor({timeout:10000});
      if(!await page.locator('#operationList').innerText().then(text=>text.includes('Customer')))throw new Error(`${viewport.name}: Business Operations did not return to Requests; list=${await page.locator('#operationList').innerText()}; status=${await page.locator('#globalStatus').innerText()}`);
      console.log(`${viewport.name}: one main Messenger; Business Operations returns to Requests; lead counts and status updates pass`);
      await page.close();
    }
  }finally{await browser.close();}
})().catch(error=>{console.error(error.stack||error);process.exit(1)});
