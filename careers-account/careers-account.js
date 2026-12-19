const client=window.supabase.createClient('https://mhhjzifeaofgskimvuom.supabase.co','sb_publishable_13onHaeoGy3uEVnezcGZCQ_RtSzNOlM',{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true,storage:localStorage,storageKey:'ogreena-auth-session'}});
const query=new URLSearchParams(location.search), pathType=query.get('type')==='applicant'?'applicant':'employee';
if(pathType==='applicant')location.replace('https://docs.google.com/forms/d/e/1FAIpQLScJLbDNYQuz4-K2R4q58z5OvoNOZ3VEN728ANtTFgtwijQPHQ/viewform');
const embedded=query.get('embed')==='1';
if(embedded)document.body.classList.add('career-embedded');
function reportFrameHeight(){if(!embedded||window.parent===window)return;const height=Math.ceil(Math.max(document.documentElement.scrollHeight,document.body.scrollHeight));window.parent.postMessage({type:'ogreena-careers-frame-height',height},location.origin);}
if(embedded){new ResizeObserver(reportFrameHeight).observe(document.documentElement);window.addEventListener('load',reportFrameHeight,{once:true});}
const publishedServices=[
  ['carpet-cleaning','Carpet Cleaning'],['commercial-cleaning','Commercial Cleaning'],
  ['deep-cleaning','Deep Cleaning'],['electrical-services','Electrical Services'],
  ['facilities-maintenance','Facilities Maintenance'],['house-cleaning','House Cleaning'],
  ['janitorial-services','Janitorial Services'],['move-in-move-out-cleaning','Move-In / Move-Out Cleaning'],
  ['pressure-washing','Pressure Washing'],['tile-grout-cleaning','Tile & Grout Cleaning'],
  ['upholstery-cleaning','Upholstery Cleaning'],['window-cleaning','Window Cleaning'],
  ['landscaping','Landscaping'],['hauling','Hauling & Junk Removal'],
  ['mattress-cleaning','Mattress Cleaning'],['floor-polishing','Floor Polishing'],
  ['water-restoration','Water Restoration'],['hvac-contractor-connections','HVAC — Heating & Air Conditioning']
].map(([slug,name])=>({slug,name}));
const publishedServiceSlugs=new Set(publishedServices.map(service=>service.slug));
const catalogServices=window.OgreenaServiceOrder?.getServices?.()||[];
const catalogSlugs=new Set(catalogServices.map(service=>service.slug));
const services=publishedServices.every(service=>catalogSlugs.has(service.slug))
  ?catalogServices.filter(service=>publishedServiceSlugs.has(service.slug))
  :publishedServices;
const choices=document.querySelector('#careerServiceChoices');
if(choices)choices.innerHTML=services.map(service=>`<label><input type="checkbox" name="service_categories" value="${service.slug}"><span>${service.name}</span></label>`).join('');
const status=document.querySelector('#careerStatus');
function setStatus(message,error=false){status.textContent=message;status.className=`auth-status ${error?'error':'success'}`;}
function setMode(mode){document.querySelector('#signInForm').hidden=mode!=='signin';document.querySelector('#signUpForm').hidden=mode!=='signup';document.querySelectorAll('[data-mode]').forEach(button=>button.classList.toggle('active',button.dataset.mode===mode));}
document.querySelector('#pathBadge').textContent=pathType==='employee'?'Existing employee':'New applicant';
document.querySelector('#authTitle').textContent=pathType==='employee'?'Existing Employee Profile Access':'Applicant Profile';
document.querySelector('#authIntro').textContent=pathType==='employee'?'Register once—no job application is required. Owner confirmation is mandatory.':'Create an account, verify your email, and submit your application.';
document.querySelectorAll('[data-mode]').forEach(button=>button.addEventListener('click',()=>setMode(button.dataset.mode)));
setMode(query.get('mode')==='signup'?'signup':'signin');
document.querySelector('#signUpForm').addEventListener('submit',async event=>{event.preventDefault();const values=Object.fromEntries(new FormData(event.currentTarget));setStatus('Creating account…');const verificationUrl=new URL(location.href);verificationUrl.searchParams.set('mode','signin');const {data,error}=await client.auth.signUp({email:values.email,password:values.password,options:{data:{display_name:values.display_name,phone:values.phone,requested_account_type:pathType==='employee'?'existing_employee':'job_applicant'},emailRedirectTo:verificationUrl.toString()}});if(error)return setStatus(error.message,true);event.currentTarget.reset();setStatus(data.session?'Account created.':'Check your email to verify your account, then sign in.');});
document.querySelector('#signInForm').addEventListener('submit',async event=>{event.preventDefault();const values=Object.fromEntries(new FormData(event.currentTarget));setStatus('Signing in…');const {error}=await client.auth.signInWithPassword(values);if(error)return setStatus(error.message,true);await render();});
document.querySelector('#signOut').addEventListener('click',async()=>{await client.auth.signOut({scope:'local'});location.replace(`./?type=${pathType}&mode=signin`);});
document.querySelector('#employeeRequestForm').addEventListener('submit',async event=>{event.preventDefault();const phone=new FormData(event.currentTarget).get('phone');const {error}=await client.rpc('request_existing_employee_access',{requested_phone:phone});if(error)return setStatus(error.message,true);await render();setStatus('Employee confirmation request submitted. Owner approval is required.');});
document.querySelector('#applicationForm').addEventListener('submit',async event=>{
  event.preventDefault();
  const form=event.currentTarget,button=form.querySelector('button[type="submit"]');
  if(button.disabled)return;
  const formData=new FormData(form),v=Object.fromEntries(formData),selected=formData.getAll('service_categories'),specialties=formData.getAll('specialties'),availability=formData.getAll('availability_choice');
  if(!selected.length)return setStatus('Select at least one Ogreena service category.',true);
  if(!availability.length)return setStatus('Select at least one day you are available.',true);
  const allowed=new Set(services.map(service=>service.slug));
  if(selected.some(slug=>!allowed.has(slug)))return setStatus('One or more service categories are not available.',true);
  if(specialties.some(value=>value!=='hvac-installation'))return setStatus('One or more specialties are not available.',true);
  button.disabled=true;
  const {data:{session}}=await client.auth.getSession();
  if(!session?.user?.email_confirmed_at&&!session?.user?.confirmed_at){button.disabled=false;return setStatus('Verify your account email before submitting the application.',true);}
  const responses={home_address:v.home_address||'',driver_license_status:v.driver_license_status||'',vehicle_access:v.vehicle_access||'',vehicle_insurance:v.vehicle_insurance||'',languages:formData.getAll('languages'),availability_details:v.availability_details||'',team_motivation:v.team_motivation||'',equipment_lifting:v.equipment_lifting||'',prior_cleaning_experience:v.prior_cleaning_experience||'',available_start_date:v.available_start_date||'',environmental_interests:v.environmental_interests||'',additional_information:v.additional_information||''};
  const requestedAvailability=[...availability,v.availability_details].filter(Boolean).join(' · ');
  setStatus('Submitting your private application…');
  const {data:applicationId,error}=await client.rpc('submit_job_application',{applicant_name:v.full_name,applicant_phone:v.phone,requested_position:v.position,requested_availability:requestedAvailability,applicant_experience:v.experience,requested_service_categories:selected,requested_specialties:specialties,requested_service_area:v.service_area,requested_license_details:v.license_details||'',requested_job_key:query.get('job')||null,requested_form_responses:responses});
  if(error){button.disabled=false;return setStatus(error.message,true);}
  const {error:notificationError}=await client.functions.invoke('send-job-application-notification',{body:{application_id:applicationId}});
  await render();
  if(notificationError){document.querySelector('#applicationStatus').textContent='Your application was saved. Do not submit it again. The office notification could not be confirmed. You may call (510) 472-9327 to confirm receipt.';return;}
  document.querySelector('#applicationStatus').textContent='Your application was saved and the office was notified. It is awaiting owner review. No employee access was granted.';
});
async function render(){const {data:{session}}=await client.auth.getSession();document.querySelector('#authCard').hidden=Boolean(session);document.querySelector('#careerPanel').hidden=!session;if(!session){reportFrameHeight();return;}const {data:role}=await client.from('user_roles').select('role').eq('user_id',session.user.id).maybeSingle();if(role?.role==='employee'){location.replace('../employee/');return;}const employeePath=pathType==='employee';document.querySelector('#panelTitle').textContent=employeePath?'Existing Employee Profile Access':'Ogreena Job Application';document.querySelector('#employeeRequestCard').hidden=!employeePath;document.querySelector('#applicationCard').hidden=employeePath;if(employeePath){const {data}=await client.from('employee_access_requests').select('status,created_at').eq('user_id',session.user.id).maybeSingle();document.querySelector('#employeeRequestStatus').textContent=data?`Status: ${data.status}. ${data.status==='pending'?'The owner must verify your employment before access is activated.':''}`:'No employee confirmation request submitted yet.';document.querySelector('#employeeRequestForm').hidden=Boolean(data);reportFrameHeight();return;}const confirmed=Boolean(session.user.email_confirmed_at||session.user.confirmed_at);const {data}=await client.from('job_applications').select('status,created_at,full_name,phone').eq('user_id',session.user.id).maybeSingle();const email=document.querySelector('#applicantEmail');if(email)email.value=session.user.email||'';if(!data&&confirmed){const metadata=session.user.user_metadata||{},name=document.querySelector('#applicationForm [name="full_name"]'),phone=document.querySelector('#applicationForm [name="phone"]');if(name&&!name.value)name.value=metadata.display_name||'';if(phone&&!phone.value)phone.value=metadata.phone||'';}const applicationStatus=document.querySelector('#applicationStatus');applicationStatus.textContent=data?`Application status: ${data.status}. Submitted ${new Date(data.created_at).toLocaleDateString()}. Only the authorized Ogreena office can review your application.`:!confirmed?'Please verify your account email before completing an application.':'Complete the application below. Your verified account email is read-only.';document.querySelector('#applicationForm').hidden=Boolean(data)||!confirmed;reportFrameHeight();}
client.auth.onAuthStateChange(()=>setTimeout(render,0));render();
if(query.get('job')==='hvac-installer'){const position=document.querySelector('#applicationForm [name="position"]');if(position)position.value='HVAC Installer — Heat Pump & 3 Mini-Split Installation (Labor Only)';const electrical=document.querySelector('#careerServiceChoices [value="electrical-services"]');if(electrical)electrical.checked=true;const hvac=document.querySelector('[name="specialties"][value="hvac-installation"]');if(hvac)hvac.checked=true;}
