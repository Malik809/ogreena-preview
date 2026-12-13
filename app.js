const serviceOrder = window.OgreenaServiceOrder;
let servicesExpanded = false;
function serviceCard(service) {
  if (service.slug === 'hvac-contractor-connections') return `<article class="service-card hvac-service-card" data-service-slug="${service.slug}"><a class="hvac-service-photo-link" href="services/${service.slug}/" aria-label="View HVAC Contractor Connections"><img class="hvac-service-photo" src="assets/service-covers/hvac-contractor-connections.jpg" alt="Illustrative residential heat pump and mini-split equipment" width="1600" height="900" loading="lazy"><span class="hvac-image-label">Illustrative service image</span></a><div class="hvac-service-content"><a class="hvac-service-main" href="services/${service.slug}/"><h3>${service.name}</h3><p>${service.summary}</p></a><p class="hvac-service-disclosure">Ogreena does not perform HVAC work. Any independent contractor connection is subject to confirmation.</p><div class="hvac-service-actions"><a class="small-btn primary" href="tel:+15104729327" aria-label="Call Ogreena at (510) 472-9327"><span>Call</span><small>(510) 472-9327</small></a><a class="small-btn" href="messages/?service=hvac-contractor-connections">Message</a></div></div></article>`;
  return `<a class="service-card" data-service-slug="${service.slug}" href="services/${service.slug}/">${window.OgreenaServiceIcons.markup(service)}<span><h3>${service.name}</h3><p>${service.summary}</p></span><span class="chev">›</span></a>`;
}
function isHaulingCard(card) {
  return card?.dataset.serviceSlug === 'hauling' || /\bhauling\b/i.test(card?.querySelector('h3')?.textContent || '');
}
function repairHaulingRoute() {
  document.querySelectorAll('a.service-card').forEach(card => {
    if (isHaulingCard(card) && new URL(card.href, location.href).pathname !== '/services/hauling/') card.href = 'services/hauling/';
  });
}
function renderServices() {
  const services = serviceOrder.getServices();
  const featuredSlugs = ['carpet-cleaning','house-cleaning','deep-cleaning','move-in-move-out-cleaning','water-restoration','landscaping','hvac-contractor-connections','hauling'];
  const featured = services.filter(service => featuredSlugs.includes(service.slug));
  document.querySelector('#featuredServices').innerHTML = (servicesExpanded ? services : featured).map(serviceCard).join('');
  document.querySelector('#allServices').innerHTML = services.map(serviceCard).join('');
  repairHaulingRoute();
  const toggle = document.querySelector('#serviceToggle');
  toggle.textContent = servicesExpanded ? 'Show Less' : 'View All';
  toggle.setAttribute('aria-expanded', String(servicesExpanded));
}
document.querySelector('#serviceToggle').addEventListener('click', () => { servicesExpanded = !servicesExpanded; renderServices(); });
window.addEventListener('ogreena:service-order-updated', renderServices);
window.addEventListener('ogreena:service-icons-updated', renderServices);
window.addEventListener('storage', event => { if (event.key === 'ogreenaDemoServiceIcons:v1') renderServices(); });
renderServices();
window.addEventListener('pageshow', repairHaulingRoute);
document.addEventListener('click', event => {
  const card = event.target.closest?.('a.service-card');
  if (!isHaulingCard(card) || new URL(card.href, location.href).pathname === '/services/hauling/') return;
  event.preventDefault();
  location.assign(new URL('services/hauling/', location.href));
}, true);
function showTab(name,{scroll=false,focus=false,updateHash=true}={}){
  const panel=document.querySelector(`#panel-${name}`);
  if(!panel)return false;
  document.querySelectorAll('.tab').forEach(tab=>{
    const active=tab.dataset.tab===name;
    tab.classList.toggle('active',active);
    tab.setAttribute('aria-selected',String(active));
  });
  document.querySelectorAll('.tab-panel').forEach(item=>item.classList.toggle('active',item===panel));
  if(updateHash&&location.hash!==`#${name}`)history.replaceState(null,'',`#${name}`);
  if(scroll)panel.scrollIntoView({behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth',block:'start'});
  if(focus)panel.focus({preventScroll:true});
  return true;
}
document.querySelectorAll('[data-tab]').forEach(tab=>tab.addEventListener('click',()=>showTab(tab.dataset.tab,{scroll:true,focus:true})));
document.querySelector('[data-mobile-services]')?.addEventListener('click',event=>{event.preventDefault();showTab('services',{scroll:true,focus:true})});
function showHashTab(){const name=location.hash.slice(1);if(name)showTab(name,{scroll:true,focus:false,updateHash:false})}
if(location.hash)requestAnimationFrame(showHashTab);
window.addEventListener('hashchange',showHashTab);
document.querySelectorAll('[data-unavailable]').forEach(button => button.addEventListener('click', () => {
  location.href='messages/?service=general-inquiry';
}));
document.querySelectorAll('[data-unavailable]').forEach(button=>{
  const title=button.querySelector('b'),detail=button.querySelector('span');
  if(title)title.textContent='Message Ogreena';
  if(detail)detail.textContent='Chat directly with our team';
});
