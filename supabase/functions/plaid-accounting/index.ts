import { createClient } from 'npm:@supabase/supabase-js@2.57.4';
import { corsHeaders, requireAuthenticated } from '../_shared/owner.ts';
import { accountingCategory } from '../_shared/accounting-category.mjs';

const PLAID_BASE = 'https://sandbox.plaid.com';
function adminClient(){return createClient(Deno.env.get('SUPABASE_URL')!,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);}
async function authorize(request:Request){
  const {user,client}=await requireAuthenticated(request),admin=adminClient();
  const {data:owner}=await client.rpc('is_ogreena_owner');
  let accountant=false;
  if(owner!==true){const {data}=await admin.from('accounting_access').select('active,access_role').eq('user_id',user.id).maybeSingle();accountant=data?.active===true&&data?.access_role==='accountant';}
  if(owner!==true&&!accountant)throw new Error('Accounting access required');
  return {user,admin,isOwner:owner===true,accountant};
}
function plaidConfig(){
  const env=Deno.env.get('PLAID_ENV');
  if(env!=='sandbox')throw new Error('Plaid is locked to Sandbox. Live connections are intentionally disabled.');
  const clientId=Deno.env.get('PLAID_CLIENT_ID'),secret=Deno.env.get('PLAID_SECRET');
  if(!clientId||!secret)return null;
  return {clientId,secret};
}
async function plaid(path:string,payload:Record<string,unknown>){
  const config=plaidConfig();if(!config)throw new Error('Plaid Sandbox is not configured. Add sandbox credentials to Supabase Edge Function secrets before testing Link.');
  const response=await fetch(`${PLAID_BASE}${path}`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...payload,client_id:config.clientId,secret:config.secret})});
  const data=await response.json().catch(()=>({}));
  if(!response.ok)throw new Error(String(data.error_message||data.display_message||'Plaid Sandbox request failed'));
  return data;
}
function tokenKey(){
  const value=Deno.env.get('PLAID_TOKEN_ENCRYPTION_KEY');if(!value)throw new Error('PLAID_TOKEN_ENCRYPTION_KEY must be set before connecting a Sandbox item.');
  const raw=Uint8Array.from(atob(value),char=>char.charCodeAt(0));if(raw.byteLength!==32)throw new Error('PLAID_TOKEN_ENCRYPTION_KEY must be a base64-encoded 32-byte key.');return raw;
}
async function encryptToken(token:string){
  const iv=crypto.getRandomValues(new Uint8Array(12)),key=await crypto.subtle.importKey('raw',tokenKey(),'AES-GCM',false,['encrypt']);
  const encrypted=await crypto.subtle.encrypt({name:'AES-GCM',iv},key,new TextEncoder().encode(token));
  return `v1.${btoa(String.fromCharCode(...iv))}.${btoa(String.fromCharCode(...new Uint8Array(encrypted)))}`;
}
async function decryptToken(value:string){
  const [version,ivPart,cipherPart]=value.split('.');if(version!=='v1'||!ivPart||!cipherPart)throw new Error('Encrypted Sandbox token format is invalid');
  const iv=Uint8Array.from(atob(ivPart),char=>char.charCodeAt(0)),cipher=Uint8Array.from(atob(cipherPart),char=>char.charCodeAt(0));
  const key=await crypto.subtle.importKey('raw',tokenKey(),'AES-GCM',false,['decrypt']);
  const plain=await crypto.subtle.decrypt({name:'AES-GCM',iv},key,cipher);return new TextDecoder().decode(plain);
}
function cents(value:unknown){return Math.round(Number(value||0)*100);}
async function syncItem(admin:any,item:any){
  const accessToken=await decryptToken(item.encrypted_access_token);
  const [accountsResponse,balanceResponse]=await Promise.all([
    plaid('/accounts/get',{access_token:accessToken}),
    plaid('/accounts/balance/get',{access_token:accessToken}),
  ]);
  const balances=new Map((balanceResponse.accounts||[]).map((account:any)=>[account.account_id,account]));
  const accountByPlaidId=new Map<string,string>();
  const selectedIds=new Set(Array.isArray(item.selected_account_ids)?item.selected_account_ids:[]);
  for(const account of accountsResponse.accounts||[]){
    if(selectedIds.size&&!selectedIds.has(account.account_id))continue;
    const balance:any=balances.get(account.account_id)||account;
    const accountType=account.type==='credit'?'credit':(['depository','investment','loan'].includes(account.type)?account.type:'other');
    const record={plaid_item_id:item.id,plaid_account_id:account.account_id,institution_name:item.institution_name||'',account_name:account.name||'Bank account',official_name:account.official_name||'',account_type:accountType,account_subtype:account.subtype||'',mask:account.mask||'',currency_code:balance.balances?.iso_currency_code||'USD',current_balance_cents:balance.balances?.current===null?null:cents(balance.balances?.current),available_balance_cents:balance.balances?.available===null?null:cents(balance.balances?.available),credit_limit_cents:balance.balances?.limit===null?null:cents(balance.balances?.limit),balance_updated_at:new Date().toISOString(),selected:true,connection_status:'connected',updated_at:new Date().toISOString()};
    const {data,error}=await admin.from('accounting_bank_accounts').upsert(record,{onConflict:'plaid_item_id,plaid_account_id'}).select('id,plaid_account_id').single();if(error)throw error;accountByPlaidId.set(account.account_id,data.id);
  }
  let cursor=item.sync_cursor||undefined,hasMore=true;const imported={added:0,modified:0,removed:0};
  while(hasMore){
    const delta=await plaid('/transactions/sync',{access_token:accessToken, ...(cursor?{cursor}:{}),count:500,options:{include_personal_finance_category:true}});
    for(const tx of [...(delta.added||[]),...(delta.modified||[])]){
      const accountId=accountByPlaidId.get(tx.account_id);if(!accountId)continue;
      const {data:existing,error:lookupError}=await admin.from('accounting_transactions').select('id,category,category_source,is_business').eq('bank_account_id',accountId).eq('plaid_transaction_id',tx.transaction_id).maybeSingle();if(lookupError)throw lookupError;
      const row={bank_account_id:accountId,plaid_transaction_id:tx.transaction_id,pending_transaction_id:tx.pending_transaction_id||null,amount_cents:cents(tx.amount),currency_code:tx.iso_currency_code||'USD',merchant_name:tx.merchant_name||'',description:tx.name||'',authorized_at:tx.authorized_date||null,posted_at:tx.date||tx.authorized_date||null,pending:Boolean(tx.pending),updated_at:new Date().toISOString()};
      const category=accountingCategory(tx);
      if(existing){const {error}=await admin.from('accounting_transactions').update(row).eq('id',existing.id);if(error)throw error;if(existing.category_source==='automatic'){const {error:categoryError}=await admin.from('accounting_transactions').update({category}).eq('id',existing.id);if(categoryError)throw categoryError;}imported.modified++;}
      else{const {data:inserted,error}=await admin.from('accounting_transactions').upsert({...row,category,category_source:'automatic',is_business:category!=='personal_review'},{onConflict:'bank_account_id,plaid_transaction_id',ignoreDuplicates:true}).select('id').maybeSingle();if(error)throw error;if(inserted)imported.added++;}
    }
    for(const deleted of delta.removed||[]){for(const accountId of accountByPlaidId.values()){const {error}=await admin.from('accounting_transactions').delete().eq('bank_account_id',accountId).eq('plaid_transaction_id',deleted.transaction_id);if(error)throw error;imported.removed++;}}
    cursor=delta.next_cursor;hasMore=Boolean(delta.has_more);
  }
  const {error}=await admin.from('accounting_plaid_items').update({sync_cursor:cursor||null,status:'connected',updated_at:new Date().toISOString()}).eq('id',item.id);if(error)throw error;
  await admin.from('accounting_audit_log').insert({actor_id:item.connected_by,action:'sandbox_bank_sync',record_type:'accounting_plaid_items',record_id:item.id,details:imported});
  return imported;
}

Deno.serve(async request=>{
  const headers={...corsHeaders(request.headers.get('Origin')),'Content-Type':'application/json'};
  if(request.method==='OPTIONS')return new Response(null,{headers});
  try{
    if(request.method!=='POST')throw new Error('POST required');
    const body=await request.json().catch(()=>({})),action=String(body.action||'status');
    if(action==='scheduled_sync'){
      const expected=Deno.env.get('ACCOUNTING_SYNC_CRON_SECRET')||'',provided=request.headers.get('x-ogreena-accounting-sync')||'';
      if(expected.length<32||provided!==expected)throw new Error('Scheduled accounting sync authorization failed');
      const admin=adminClient(),{data:items,error}=await admin.from('accounting_plaid_items').select('*').eq('status','connected');if(error)throw error;
      const results=[];for(const item of items||[])results.push({institution_name:item.institution_name,...await syncItem(admin,item)});
      return Response.json({ok:true,environment:'sandbox',results,refreshed_at:new Date().toISOString()},{headers});
    }
    const {user,admin,isOwner}=await authorize(request);
    if(action==='status'){
      const {data,error}=await admin.from('accounting_plaid_items').select('id,institution_name,status,environment,connected_at,updated_at').neq('status','disconnected');if(error)throw error;
      const configured=Boolean(Deno.env.get('PLAID_CLIENT_ID')&&Deno.env.get('PLAID_SECRET')&&Deno.env.get('PLAID_TOKEN_ENCRYPTION_KEY')&&Deno.env.get('PLAID_ENV')==='sandbox');
      return Response.json({configured,environment:'sandbox',liveEnabled:false,items:data||[]},{headers});
    }
    if(action==='create_link_token'){
      if(!isOwner)throw new Error('Only the owner can connect or manage bank accounts');
      const config=plaidConfig();if(!config)return Response.json({configured:false,environment:'sandbox',message:'Add Plaid Sandbox credentials and a 32-byte token encryption key as Supabase Edge Function secrets.'},{headers});
      tokenKey();
      const result=await plaid('/link/token/create',{user:{client_user_id:user.id},client_name:'Ogreena Accounting',products:['transactions'],country_codes:['US'],language:'en',transactions:{days_requested:90},account_filters:{depository:{account_subtypes:['checking','savings']},credit:{account_subtypes:['credit card']}}});
      return Response.json({configured:true,environment:'sandbox',link_token:result.link_token,expiration:result.expiration},{headers});
    }
    if(action==='exchange_public_token'){
      if(!isOwner)throw new Error('Only the owner can connect a bank');
      const publicToken=String(body.public_token||'');if(!publicToken.startsWith('public-'))throw new Error('A Plaid Sandbox public token is required');
      const exchanged=await plaid('/item/public_token/exchange',{public_token:publicToken}), encrypted=await encryptToken(exchanged.access_token);
      const institutionName=String(body.institution_name||'Plaid Sandbox institution').slice(0,160);
      const selectedAccountIds=Array.isArray(body.selected_account_ids)?body.selected_account_ids.filter((value:unknown)=>typeof value==='string').slice(0,50):[];
      const {data:item,error}=await admin.from('accounting_plaid_items').insert({plaid_item_id:exchanged.item_id,encrypted_access_token:encrypted,institution_name:institutionName,selected_account_ids:selectedAccountIds,environment:'sandbox',status:'connected',connected_by:user.id}).select('id,plaid_item_id,institution_name,selected_account_ids,connected_by,encrypted_access_token,sync_cursor').single();if(error)throw error;
      const imported=await syncItem(admin,item);return Response.json({ok:true,environment:'sandbox',institution_name:institutionName,imported},{headers});
    }
    if(action==='sync'){
      if(!isOwner)throw new Error('Only the owner can refresh bank connections');
      const {data:items,error}=await admin.from('accounting_plaid_items').select('*').eq('status','connected');if(error)throw error;
      const results=[];for(const item of items||[])results.push({institution_name:item.institution_name,...await syncItem(admin,item)});
      return Response.json({ok:true,environment:'sandbox',results,refreshed_at:new Date().toISOString()},{headers});
    }
    if(action==='disconnect'){
      if(!isOwner)throw new Error('Only the owner can disconnect a bank');
      const id=String(body.item_id||'');const {data:item,error}=await admin.from('accounting_plaid_items').select('*').eq('id',id).single();if(error||!item)throw new Error('Sandbox bank item not found');
      const token=await decryptToken(item.encrypted_access_token);await plaid('/item/remove',{access_token:token});
      const {error:accountError}=await admin.from('accounting_bank_accounts').update({selected:false,connection_status:'disconnected',updated_at:new Date().toISOString()}).eq('plaid_item_id',id);if(accountError)throw accountError;
      const {error:deleteError}=await admin.from('accounting_plaid_items').update({encrypted_access_token:'',sync_cursor:null,status:'disconnected',updated_at:new Date().toISOString()}).eq('id',id);if(deleteError)throw deleteError;
      await admin.from('accounting_audit_log').insert({actor_id:user.id,action:'sandbox_bank_disconnected',record_type:'accounting_plaid_items',record_id:id});
      return Response.json({ok:true,environment:'sandbox'},{headers});
    }
    throw new Error('Unsupported Plaid accounting action');
  }catch(error){const message=error instanceof Error?error.message:'Plaid Sandbox operation failed';const status=/Authentication required/.test(message)?401:/access required|owner access/i.test(message)?403:400;return Response.json({error:message,liveEnabled:false},{status,headers});}
});
