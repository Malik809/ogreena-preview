const common = {
  address: '5600 Martin Luther King Jr Way, Suite 102, Oakland, CA 94609',
  phone: '(510) 472-9327',
  phoneHref: 'tel:+15104729327',
  hours: 'Published hours: 9:00 AM–5:00 PM. Call to confirm day-specific availability.',
  areas: ['Oakland', 'Berkeley', 'Alameda', 'Emeryville', 'San Leandro', 'Richmond', 'Hayward', 'San Francisco', 'Surrounding Bay Area communities']
};

const serviceData = {
  'carpet-cleaning': {
    name: 'Carpet Cleaning', icon: '◫', availability: 'Residential and commercial',
    description: 'Carpet care for homes, apartments, offices and managed properties, organized around the condition of the rooms and the customer’s priorities.',
    handles: ['Room-by-room carpet cleaning', 'Spot and stain treatment', 'High-traffic-area care', 'Residential and commercial carpet care', 'Upholstery cleaning when requested as a related service'],
    jobs: ['Homes and apartments', 'Rental and unit turnovers', 'Offices and commercial spaces', 'Individual spots or broader carpet-care projects']
  },
  'house-cleaning': {
    name: 'House Cleaning', icon: '⌂', availability: 'Residential',
    description: 'Housekeeping and home cleaning tailored to the size, condition and priorities of the household, with a clear scope agreed before service.',
    handles: ['Kitchen and bathroom cleaning', 'Bedrooms and living areas', 'Routine or one-time housekeeping', 'Surface and high-touch-area cleaning', 'Window, upholstery or carpet care as separately scoped services'],
    jobs: ['Apartments and single-family homes', 'One-time home cleaning', 'Recurring housekeeping requests', 'Landlord or resident-requested cleaning']
  },
  'deep-cleaning': {
    name: 'Deep Cleaning', icon: '✦', availability: 'Primarily residential; commercial by review',
    description: 'A more detailed cleaning for spaces that need extra attention beyond a routine visit, based on a room-by-room walkthrough or agreed checklist.',
    handles: ['Detailed kitchen and bathroom care', 'Built-up soil and high-touch surfaces', 'Room-by-room cleaning checklists', 'Detail work around accessible fixtures and surfaces', 'Coordination with carpet, upholstery or tile and grout cleaning'],
    jobs: ['Seasonal or one-time resets', 'Homes needing extra attention', 'Pre-event and post-event cleaning', 'Selected small commercial spaces after review']
  },
  'move-in-move-out-cleaning': {
    name: 'Move-In / Move-Out Cleaning', icon: '↗', availability: 'Residential and managed properties',
    description: 'Move-ready cleaning for renters, homeowners, landlords and property managers preparing a residence for occupancy or turnover.',
    handles: ['Vacant-unit and turnover cleaning', 'Kitchen, bathroom and living-area cleaning', 'Accessible interior surfaces and floors', 'Carpet, window or tile cleaning when included in the estimate', 'Free walkthrough and written scope when appropriate'],
    jobs: ['Apartment turnovers', 'Move-in preparation', 'Move-out cleaning', 'Landlord and property-manager requests']
  },
  'electrical-services': {
    name: 'Electrical Services', icon: 'ϟ', availability: 'Residential, rental and commercial property work',
    description: 'The official site advertises electrical maintenance and installation support for homes, rentals and commercial properties. Exact scope and required contractor qualifications are confirmed before work is accepted.',
    handles: ['Outlet, switch and lighting repair or replacement', 'Light fixtures and ceiling fans', 'Circuit-breaker and panel troubleshooting', 'Interior and exterior lighting, including LED upgrades', 'Safety inspections and code-compliance review', 'Unit-turnover electrical work and maintenance plans'],
    jobs: ['Home electrical service requests', 'Rental-unit turnover work', 'Commercial-property maintenance', 'Lighting and troubleshooting visits'],
    notice: 'Regulated electrical work must be performed by an appropriately licensed contractor. This demo does not claim that Ogreena itself holds a California C-10 license.'
  },
  'commercial-cleaning': {
    name: 'Commercial Cleaning', icon: '▦', availability: 'Commercial',
    description: 'Cleaning support for offices, retail spaces, managed properties and facilities, with the service frequency and task list defined for each property.',
    handles: ['Construction cleanup and property turnovers', 'Carpet, floor and window cleaning', 'Common-area and shared-space cleaning', 'Graffiti removal and pressure washing where appropriate', 'Coordination with recurring janitorial or porter service'],
    jobs: ['Offices and retail properties', 'Apartment and multi-unit common areas', 'Managed-property turnovers', 'One-time and recurring facility cleaning']
  },
  'janitorial-services': {
    name: 'Janitorial Services', icon: '✓', availability: 'Commercial and multi-unit properties',
    description: 'Scheduled janitorial and porter support aligned with the operating needs, traffic patterns and agreed cleaning checklist of each facility.',
    handles: ['Routine cleaning schedules', 'Restroom and shared-area care', 'Common-area presentation', 'Porter support', 'Task and supply coordination based on an approved scope'],
    jobs: ['Offices and workplaces', 'Apartment common areas', 'Retail and customer-facing spaces', 'Recurring facility service']
  },
  'facilities-maintenance': {
    name: 'Facilities Maintenance', icon: '⚙', availability: 'Residential, commercial and managed properties',
    description: 'Coordinated property upkeep and appropriate light maintenance intended to help homes and facilities remain safe, functional and presentable.',
    handles: ['General repairs and drywall patching', 'Carpentry, doors, windows, trim and shelving', 'Gutter clearing and seasonal upkeep', 'Pressure washing and exterior presentation', 'Coordination of minor plumbing or electrical needs within verified qualifications'],
    jobs: ['Apartment and rental-property upkeep', 'Office and retail maintenance', 'Home repair lists', 'Preventive and seasonal property tasks'],
    notice: 'Trade-specific or regulated work is accepted only when the required qualifications and licensing are confirmed.'
  },
  'tile-grout-cleaning': {
    name: 'Tile & Grout Cleaning', icon: '▤', availability: 'Residential and commercial',
    description: 'Detail-focused cleaning for tiled floors and grout lines in kitchens, bathrooms and other high-use areas.',
    handles: ['Tile-surface cleaning', 'Grout-line care', 'Kitchen and bathroom areas', 'High-use floor areas', 'Coordination with broader floor or deep-cleaning requests'],
    jobs: ['Homes and apartments', 'Rental-unit turnovers', 'Commercial tiled areas', 'Targeted kitchen and bathroom projects']
  },
  'upholstery-cleaning': {
    name: 'Upholstery Cleaning', icon: '▰', availability: 'Residential and commercial',
    description: 'Cleaning care for upholstered furniture in homes, offices and shared spaces, based on fabric condition and the requested scope.',
    handles: ['Sofas, chairs and upholstered seating', 'Spot and stain attention', 'Fabric and condition assessment before service', 'Residential furniture care', 'Office and common-area seating'],
    jobs: ['Household furniture', 'Rental or move-related cleaning', 'Office seating', 'Shared-space upholstery']
  },
  'window-cleaning': {
    name: 'Window Cleaning', icon: '▣', availability: 'Residential and commercial',
    description: 'Interior and exterior window care where access and site conditions allow, available alone or as part of a broader cleaning scope.',
    handles: ['Interior glass cleaning', 'Exterior glass cleaning where safely accessible', 'Reachable frames and sills', 'Window care within move-in, move-out or deep cleaning', 'Home and business requests'],
    jobs: ['Homes and apartments', 'Rental turnovers', 'Storefronts and offices', 'Targeted or whole-property requests after review']
  },
  'mattress-cleaning': {
    name: 'Mattress Cleaning', icon: '▱', availability: 'Residential', cover: 'upholstery-cleaning',
    description: 'Mattress cleaning for twin, full, queen and king beds, with the final scope confirmed before service.',
    handles: ['Twin, full, queen and king mattresses', 'Surface and condition review', 'Residential mattress-care requests', 'Coordination with upholstery or room cleaning'],
    jobs: ['Single mattresses', 'Whole-home mattress cleaning', 'Move-related cleaning', 'Residential refresh requests']
  },
  'floor-polishing': {
    name: 'Floor Polishing', icon: '◇', availability: 'Residential and commercial', cover: 'tile-grout-cleaning',
    description: 'Floor polishing priced by approved square footage, with material and condition reviewed before the final estimate.',
    handles: ['Suitable hard-floor surfaces', 'Square-footage-based estimates', 'Condition and material review', 'Coordination with tile and grout cleaning'],
    jobs: ['Homes and apartments', 'Rental-unit turnovers', 'Commercial floors', 'Targeted floor-care projects']
  },
  'pressure-washing': {
    name: 'Pressure Washing', icon: '≈', availability: 'Residential and commercial',
    description: 'Exterior surface cleaning for property entries, walkways and suitable hard surfaces after the material, access and drainage needs are reviewed.',
    handles: ['Walkways and entry areas', 'Suitable hardscape and exterior surfaces', 'Property-presentation cleaning', 'Seasonal exterior upkeep', 'Coordination with graffiti removal or facility maintenance'],
    jobs: ['Residential exteriors', 'Apartment and commercial entries', 'Walkways and common areas', 'Managed-property maintenance']
  },
  'water-restoration': {
    name: 'Water Restoration', icon: '≋', availability: 'Residential and commercial by assessment', cover: 'water-restoration', requestLabel: 'Request Restoration Estimate',
    description: 'Water extraction, structural drying, moisture inspection, water-damage cleanup, and restoration estimates for Bay Area homes and properties, limited to the scope confirmed after assessment.',
    handles: ['Water extraction from accessible affected areas', 'Moisture inspection and documentation', 'Structural drying based on site conditions', 'Water-damage cleanup within an approved scope', 'Restoration estimates after property assessment'],
    jobs: ['Homes and apartments', 'Rental and managed properties', 'Commercial spaces by assessment', 'Water-damage cleanup and drying requests'],
    notice: 'Availability, equipment needs and the exact restoration scope must be confirmed before work is accepted. Ogreena does not advertise 24/7 emergency response, mold remediation, hazardous-material work or other specialized services on this page.'
  },
  'landscaping': {
    name: 'Landscaping', icon: '♧', availability: 'Residential and commercial', requestLabel: 'Request Estimate',
    description: 'Professional landscaping, lawn care, yard maintenance, and property groundskeeping services throughout the Bay Area.',
    handles: ['Lawn care and routine grounds upkeep', 'Yard cleanup and green-waste preparation', 'Landscape bed and outdoor-area maintenance', 'Seasonal property cleanup', 'Grounds maintenance for residential and commercial properties'],
    jobs: ['Homes and rental properties', 'Apartment and multi-unit grounds', 'Commercial property exteriors', 'One-time cleanup and recurring maintenance']
  },
  'hvac-contractor-connections': {
    name: 'HVAC — Heating & Air Conditioning', icon: '♨', cover: 'hvac-contractor-connections', coverAlt: 'Illustrative residential heat pump and mini-split equipment', availability: 'Residential inquiries; contractor availability must be confirmed', requestLabel: 'Message Ogreena',
    description: 'Need help with your heating or air conditioning? Contact Ogreena about your project. Work is performed by independent licensed HVAC contractors, subject to availability.',
    handles: ['Air conditioning repair', 'Heating system repair', 'HVAC installation', 'Heat pumps', 'Mini-split systems', 'HVAC maintenance'],
    jobs: ['Residential heating and cooling inquiries', 'Repair and maintenance inquiries', 'Heat pump and mini-split inquiries', 'Installation and replacement inquiries'],
    notice: 'HVAC work is performed by independent licensed contractors, subject to availability. Customers contract with and pay the contractor directly. Ogreena does not perform HVAC work.'
  },
  'hauling': {
    name: 'Hauling & Junk Removal', icon: '▰', availability: 'Residential and commercial', requestLabel: 'Request Estimate',
    description: 'Professional hauling, junk removal, furniture removal, and property cleanout services throughout the Bay Area.',
    handles: ['Junk and unwanted-item removal', 'Debris hauling after approved cleanup work', 'Property and unit cleanouts', 'Move-related item removal', 'Residential and commercial hauling requests'],
    jobs: ['Homes and apartments', 'Rental and property turnovers', 'Commercial-property cleanouts', 'One-time debris and unwanted-item removal'],
    notice: 'Final scope depends on item type, volume, access and lawful disposal options. Hazardous or restricted materials are not accepted without prior verification.'
  }
};

const item = serviceData[document.body.dataset.service];
const directionsUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(common.address)}`;
const siteRoot = location.hostname.endsWith('.github.io') ? '/ogreena-preview/' : '/';

if (item) {
  document.querySelectorAll('a[href^="tel:"]').forEach(link=>{link.href=common.phoneHref;const number=link.querySelector('span');if(number)number.textContent=common.phone;});
  const cover = document.querySelector('.service-profile .cover');
  cover.style.backgroundImage = `url('${siteRoot}assets/service-covers/${item.cover || document.body.dataset.service}.jpg')`;
  cover.setAttribute('role', 'img');
  cover.setAttribute('aria-label', item.coverAlt || `${item.name} demonstration cover image`);
  document.querySelector('#serviceTitle').textContent = item.name;
  document.querySelector('#serviceDesc').textContent = item.description;
  window.OgreenaServiceIcons.renderInto(document.querySelector('#serviceIcon'), { slug:document.body.dataset.service, name:item.name, icon:item.icon });
  const requestService = () => { location.href = `${siteRoot}messages/?service=${encodeURIComponent(document.body.dataset.service)}`; };
  const serviceReturnPath = `/services/${encodeURIComponent(document.body.dataset.service)}/`;
  const emailOgreenaUrl = `${siteRoot}auth/?contact=email&service=${encodeURIComponent(document.body.dataset.service)}&return=${encodeURIComponent(serviceReturnPath)}`;
  const requestLabel = item.requestLabel || 'Message Ogreena';
  document.querySelectorAll('[data-request],[data-unavailable]').forEach(control => {
    control.addEventListener('click', requestService);
    const title=control.querySelector('b');
    const detail=control.querySelector('span');
    if(title){title.textContent=requestLabel;if(detail)detail.textContent='Chat directly with our team';}
    else control.textContent=control.dataset.requestLabel || requestLabel;
    control.removeAttribute('aria-disabled');
    control.classList.remove('disabled-action');
  });

  const quickActions = document.querySelector('.service-profile .profile-actions');
  quickActions.classList.add('service-quick-actions');
  quickActions.setAttribute('aria-label', `${item.name} contact options`);
  quickActions.innerHTML = `
    <a class="small-btn" href="${common.phoneHref}" aria-label="Call Ogreena at ${common.phone}">Call</a>
    <button class="small-btn" type="button" data-top-message>Message</button>
    <a class="small-btn" href="${emailOgreenaUrl}" data-top-email>Email</a>`;
  document.querySelector('.service-profile .identity').append(quickActions);
  quickActions.querySelector('[data-top-message]').addEventListener('click', requestService);

  document.querySelector('#overview').innerHTML = `
    <article class="card profile-accent">
      <div class="card-title"><h2>About ${item.name}</h2><span class="tag">${item.availability}</span></div>
      <p data-managed-service-description>${item.description}</p>
    </article>
    <article class="card">
      <div class="card-title"><h2>What We Handle</h2><span class="tag">Service capabilities</span></div>
      <ul class="bullet-list">${item.handles.map(value => `<li>${value}</li>`).join('')}</ul>
      ${item.notice ? `<div class="safety-box">${item.notice}</div>` : ''}
    </article>
    <article class="card">
      <div class="card-title"><h2>Types of jobs covered</h2><span class="tag">${item.availability}</span></div>
      <div class="job-grid">${item.jobs.map(value => `<div class="job-chip">${value}</div>`).join('')}</div>
    </article>`;

  document.querySelector('#coveragePanel').innerHTML = `
    <article class="card"><div class="card-title"><h2>Service areas</h2><span class="tag">Confirm availability</span></div>
      <div class="coverage">${common.areas.map(area => `<span>${area}</span>`).join('')}</div>
      <p class="muted">Availability depends on the service, schedule and travel requirements.</p>
    </article>
    <article class="card"><h2>Availability</h2><p><b>${item.availability}</b></p><p>${common.hours}</p></article>`;

  const renderPricing = (publishedItems) => {
    const catalog = window.OgreenaServiceCatalog;
    if (!catalog) return;
    const prices = (publishedItems || catalog.items).filter(price => price.active && price.service_slug === document.body.dataset.service);
    const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
    if (!prices.length) {
      document.querySelector('#pricingPanel').innerHTML = '<article class="card"><div class="card-title"><h2>Pricing and estimates</h2><span class="tag">Request only</span></div><div class="notice">No approved fixed price is published for this service.</div><p><button class="small-btn primary" type="button" data-price-request>Request an Estimate</button></p></article>';
      document.querySelector('[data-price-request]').addEventListener('click', requestService); return;
    }
    document.querySelector('#pricingPanel').innerHTML = `<article class="card service-selector"><div class="card-title"><h2>Select services</h2><span class="tag">Owner approval required</span></div><form data-service-selection><div class="price-list">${prices.map(price => `<div class="service-choice"><label><input type="checkbox" name="selected" value="${esc(price.id)}" data-price-cents="${Number(price.price_cents)}" data-name="${esc(price.name)}"> <span><b>${esc(price.name)}</b>${price.description ? `<small>${esc(price.description)}</small>` : ''}</span></label><strong>${esc(catalog.priceLabel(price))}</strong><label class="service-quantity">Quantity<input type="number" min="${price.pricing_type === 'fixed' ? '1' : '0.01'}" step="${price.pricing_type === 'fixed' ? '1' : '0.01'}" value="1" data-quantity-for="${esc(price.id)}" disabled></label></div>`).join('')}</div><section class="selection-summary"><h3>Selected services</h3><div data-selection-lines><p class="muted">Choose one or more services.</p></div><p class="selection-total">Estimated subtotal <strong data-selection-total>${catalog.money(0)}</strong></p></section><div class="service-request-details"><label>Service address<input name="service_address" autocomplete="street-address" maxlength="240" required></label><label>Preferred appointment date<input name="preferred_date" type="date" required></label><label class="wide">Appointment preferences or job details<textarea name="details" rows="3" maxlength="1000" placeholder="Preferred time, access notes, or anything Ogreena should know"></textarea></label></div><p class="muted">This subtotal is an estimate only. Ogreena reviews the job and tax treatment before sending a payable Stripe invoice. No charge is created now.</p><button class="small-btn primary" type="submit">Continue to Payment</button></form></article>`;
    const form = document.querySelector('[data-service-selection]');
    const recalculate = () => {
      const selected = [...form.querySelectorAll('input[name="selected"]:checked')]; let total = 0;
      const lines = selected.map(input => { const quantityInput=form.querySelector(`[data-quantity-for="${CSS.escape(input.value)}"]`),quantity=Number(quantityInput.value)||0,line=Math.round(Number(input.dataset.priceCents)*quantity);total+=line;return `<div><span>${esc(input.dataset.name)} × ${esc(quantity)}</span><strong>${catalog.money(line)}</strong></div>`; });
      form.querySelector('[data-selection-lines]').innerHTML = lines.join('') || '<p class="muted">Choose one or more services.</p>';
      form.querySelector('[data-selection-total]').textContent = catalog.money(total);
    };
    form.querySelectorAll('input[name="selected"]').forEach(input => input.addEventListener('change', () => { const quantity=form.querySelector(`[data-quantity-for="${CSS.escape(input.value)}"]`); quantity.disabled=!input.checked; recalculate(); }));
    form.querySelectorAll('[data-quantity-for]').forEach(input => input.addEventListener('input', recalculate));
    form.addEventListener('submit', event => { event.preventDefault(); const selected=[...form.querySelectorAll('input[name="selected"]:checked')]; if(!selected.length)return alert('Select at least one service.'); const lines=selected.map(input=>({id:input.value,quantity:Number(form.querySelector(`[data-quantity-for="${CSS.escape(input.value)}"]`).value)})); if(lines.some(line=>!Number.isFinite(line.quantity)||line.quantity<=0))return alert('Enter a valid quantity for every selected service.'); sessionStorage.setItem('ogreena-service-selection',JSON.stringify({serviceSlug:document.body.dataset.service,lines,address:form.elements.service_address.value.trim(),preferredDate:form.elements.preferred_date.value,details:form.elements.details.value.trim(),createdAt:new Date().toISOString()})); requestService(); });
  };
  const catalogScript = document.createElement('script');
  catalogScript.src = `${siteRoot}service-catalog.js?v=2`;
  catalogScript.addEventListener('load', () => { renderPricing(); window.OgreenaServiceCatalog.loadPublic().then(renderPricing); });
  document.head.append(catalogScript);

  document.querySelector('#contactPanel').innerHTML = `
    <article class="card"><div class="card-title"><h2>Contact Ogreena</h2><span class="tag">${item.name}</span></div>
      <div class="contact-grid">
        <a class="contact-option" href="${common.phoneHref}"><b>Call</b><span>${common.phone}</span></a>
        <button class="contact-option" type="button" data-contact-message><b>Message</b><span>Open Ogreena Messenger</span></button>
        <a class="contact-option" href="${emailOgreenaUrl}"><b>Email</b><span>Use Ogreena's secure email form</span></a>
      </div>
      <div class="address-block"><b>Ogreena</b><br>${common.address}<br>${common.hours}</div>
    </article>`;
  document.querySelector('[data-contact-message]').addEventListener('click', requestService);

  const sidebar = document.querySelector('.service-layout aside .info-list');
  sidebar.innerHTML = `
    <div class="info-row"><i>☎</i><div><b>Direct call</b><a href="${common.phoneHref}">${common.phone}</a></div></div>
    <div class="info-row"><i>⌖</i><div><b>Business address</b><a href="${directionsUrl}" target="_blank" rel="noopener">${common.address}</a></div></div>
    <div class="info-row"><i>◷</i><div><b>Published hours</b><span>9:00 AM–5:00 PM; call to confirm the day</span></div></div>
    <div class="info-row"><i>⌂</i><div><b>Availability</b><span>${item.availability}</span></div></div>`;
}

document.querySelectorAll('.service-tab').forEach(button => button.addEventListener('click', () => {
  document.querySelectorAll('.service-tab').forEach(tab => tab.classList.remove('active'));
  button.classList.add('active');
  document.querySelectorAll('.service-panel').forEach(panel => { panel.hidden = true; });
  document.querySelector(`#${button.dataset.panel}`).hidden = false;
}));
