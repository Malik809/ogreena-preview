export function escapeHtml(value=''){
  return String(value).replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
}

export function buildJobApplicationEmail({application,dashboardUrl}){
  const name=String(application.full_name||'Applicant');
  const phone=String(application.phone||'Not provided');
  const email=String(application.contact_email||'');
  const position=String(application.position_interest||'Not specified');
  return {
    to:['office@ogreena.com'],
    reply_to:email,
    subject:'New Ogreena Job Application',
    text:`New job application received on Ogreena.com\n\nApplicant: ${name}\nPhone: ${phone}\nEmail: ${email}\nPosition: ${position}\n\nReview the private application after signing in: ${dashboardUrl}\n\nThe full application is available only to authorized Ogreena users.`,
    html:`<h2>New Ogreena Job Application</h2><p><strong>Applicant:</strong> ${escapeHtml(name)}</p><p><strong>Phone:</strong> ${escapeHtml(phone)}</p><p><strong>Email:</strong> ${escapeHtml(email)}</p><p><strong>Position:</strong> ${escapeHtml(position)}</p><p><a href="${escapeHtml(dashboardUrl)}">Sign in to review the private application</a></p><p>The full application is available only to authorized Ogreena users.</p>`
  };
}

export async function sendJobApplicationNotification({resendKey,fromEmail,application,dashboardUrl,fetchImpl=fetch}){
  const response=await fetchImpl('https://api.resend.com/emails',{
    method:'POST',
    headers:{Authorization:`Bearer ${resendKey}`,'Content-Type':'application/json','Idempotency-Key':`ogreena-job-application/${application.id}`},
    body:JSON.stringify({from:fromEmail,...buildJobApplicationEmail({application,dashboardUrl})})
  });
  const result=await response.json().catch(()=>({}));
  if(!response.ok)throw new Error(result?.message||`Email provider returned ${response.status}`);
  return result;
}
