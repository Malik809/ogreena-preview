import {createClient} from 'npm:@supabase/supabase-js@2.57.4';
import {sendJobApplicationNotification} from './notification.mjs';

const allowedOrigins=new Set(['https://ogreena.com','https://www.ogreena.com']);
const corsHeaders=(origin:string|null)=>({'Access-Control-Allow-Origin':origin&&allowedOrigins.has(origin)?origin:'https://ogreena.com','Access-Control-Allow-Headers':'authorization, x-client-info, apikey, content-type','Access-Control-Allow-Methods':'POST, OPTIONS','Vary':'Origin'});
const json=(body:unknown,status:number,origin:string|null)=>new Response(JSON.stringify(body),{status,headers:{...corsHeaders(origin),'Content-Type':'application/json'}});
const validUuid=(value:string)=>/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
async function requireAuthenticated(request:Request){
  const authorization=request.headers.get('Authorization');
  if(!authorization?.startsWith('Bearer '))throw new Error('Authentication required');
  const url=Deno.env.get('SUPABASE_URL'),anonKey=Deno.env.get('SUPABASE_ANON_KEY');
  if(!url||!anonKey)throw new Error('Server authentication configuration is incomplete');
  const client=createClient(url,anonKey,{global:{headers:{Authorization:authorization}},auth:{persistSession:false,autoRefreshToken:false}});
  const {data:{user},error}=await client.auth.getUser();
  if(error||!user)throw new Error('Authentication required');
  return {user,client};
}

Deno.serve(async request=>{
  const origin=request.headers.get('Origin');
  if(request.method==='OPTIONS')return new Response('ok',{headers:corsHeaders(origin)});
  if(request.method!=='POST')return json({error:'Method not allowed'},405,origin);
  let admin:ReturnType<typeof createClient>|null=null;
  let claimedId='';
  try{
    const {user,client}=await requireAuthenticated(request);
    if(!user.email||!(user.email_confirmed_at||user.confirmed_at))return json({error:'A verified applicant email is required'},403,origin);
    const body=await request.json().catch(()=>({}));
    const applicationId=String(body?.application_id||'');
    if(!validUuid(applicationId))return json({error:'A valid application ID is required'},400,origin);
    const {data:application,error:applicationError}=await client.from('job_applications')
      .select('id,user_id,full_name,phone,contact_email,position_interest')
      .eq('id',applicationId).eq('user_id',user.id).maybeSingle();
    if(applicationError||!application)return json({error:'Application not found'},404,origin);
    if(String(application.contact_email||'').toLowerCase()!==user.email.toLowerCase())return json({error:'Application email does not match the verified account'},403,origin);

    const url=Deno.env.get('SUPABASE_URL'),serviceKey=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
    const resendKey=Deno.env.get('RESEND_API_KEY'),fromEmail=Deno.env.get('NOTIFICATION_FROM_EMAIL');
    if(!url||!serviceKey||!resendKey||!fromEmail)return json({error:'Server notification configuration is incomplete'},503,origin);
    admin=createClient(url,serviceKey,{auth:{persistSession:false,autoRefreshToken:false}});
    const claim=await admin.rpc('claim_job_application_notification',{p_application_id:applicationId});
    if(claim.error)throw claim.error;
    if(claim.data!==true)return json({error:'The application notification has already been processed or is in progress'},409,origin);
    claimedId=applicationId;

    const dashboardUrl=`https://ogreena.com/owner/?application=${encodeURIComponent(applicationId)}#owner-operations`;
    const delivery=await sendJobApplicationNotification({resendKey,fromEmail,application,dashboardUrl});
    const finalized=await admin.rpc('finish_job_application_notification',{p_application_id:applicationId,p_status:'sent',p_provider_message_id:delivery?.id||null,p_error:null});
    if(finalized.error)throw new Error(`Email accepted by Resend but delivery state could not be saved: ${finalized.error.message}`);
    claimedId='';
    return json({ok:true},200,origin);
  }catch(error){
    if(admin&&claimedId){
      await admin.rpc('finish_job_application_notification',{p_application_id:claimedId,p_status:'failed',p_provider_message_id:null,p_error:error instanceof Error?error.message:'Notification delivery failed'});
    }
    const message=error instanceof Error?error.message:'Application notification failed';
    const status=message==='Authentication required'?401:502;
    return json({error:status===401?message:'Application notification could not be confirmed'},status,origin);
  }
});
