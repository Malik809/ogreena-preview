import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const phone = '+15104729327';
const areaServed = ['Oakland', 'Berkeley', 'Alameda', 'Emeryville', 'San Leandro', 'Richmond', 'Hayward', 'San Francisco'];
const services = {
  'carpet-cleaning': ['Carpet Cleaning','Carpet Cleaning in Oakland & the East Bay | Ogreena','Professional carpet cleaning for Oakland and East Bay homes, apartments and businesses. Call Ogreena at (510) 472-9327 for an estimate.',['upholstery-cleaning','move-in-move-out-cleaning','commercial-cleaning']],
  'house-cleaning': ['House Cleaning','House Cleaning in Oakland & the East Bay | Ogreena','House cleaning for Oakland and East Bay homes and apartments, including one-time and recurring service. Call Ogreena for an estimate.',['deep-cleaning','move-in-move-out-cleaning','carpet-cleaning']],
  'deep-cleaning': ['Deep Cleaning','Deep Cleaning in Oakland & the East Bay | Ogreena','Detailed deep cleaning for Oakland and East Bay homes, apartments and selected business spaces. Request an estimate from Ogreena.',['house-cleaning','move-in-move-out-cleaning','tile-grout-cleaning']],
  'move-in-move-out-cleaning': ['Move-In / Move-Out Cleaning','Move-Out Cleaning in Oakland & the East Bay | Ogreena','Move-in and move-out cleaning for East Bay renters, homeowners, landlords and property managers. Call Ogreena for a written estimate.',['house-cleaning','deep-cleaning','carpet-cleaning']],
  'electrical-services': ['Electrical Services','Electrical Services in Oakland & the East Bay | Ogreena','Explore electrical services for East Bay homes, rentals and commercial properties. Scope and required contractor licensing are confirmed before work.',['facilities-maintenance','commercial-cleaning','pressure-washing']],
  'commercial-cleaning': ['Commercial Cleaning','Commercial Cleaning in Oakland & the East Bay | Ogreena','Commercial cleaning for Oakland offices, retail spaces, apartment communities and managed properties. Request a free walkthrough or estimate.',['janitorial-services','carpet-cleaning','facilities-maintenance']],
  'janitorial-services': ['Janitorial Services','Janitorial Services in Oakland & the East Bay | Ogreena','Recurring janitorial and porter support for East Bay offices, retail spaces and apartment common areas. Request a walkthrough from Ogreena.',['commercial-cleaning','facilities-maintenance','window-cleaning']],
  'facilities-maintenance': ['Facilities Maintenance','Facilities Maintenance in Oakland & East Bay | Ogreena','Property and facilities maintenance for East Bay homes, offices, retail and managed properties. Trade-specific work requires verified qualifications.',['commercial-cleaning','janitorial-services','pressure-washing']],
  'tile-grout-cleaning': ['Tile & Grout Cleaning','Tile & Grout Cleaning in Oakland & East Bay | Ogreena','Tile and grout cleaning for East Bay kitchens, bathrooms and high-use floors in homes and businesses. Call Ogreena for an estimate.',['floor-polishing','deep-cleaning','commercial-cleaning']],
  'upholstery-cleaning': ['Upholstery Cleaning','Upholstery Cleaning in Oakland & East Bay | Ogreena','Upholstery cleaning for sofas, chairs and office seating in Oakland and the East Bay. Contact Ogreena to discuss fabric condition and scope.',['carpet-cleaning','mattress-cleaning','house-cleaning']],
  'window-cleaning': ['Window Cleaning','Window Cleaning in Oakland & the East Bay | Ogreena','Interior and safely accessible exterior window cleaning for East Bay homes, rentals, storefronts and offices. Request an Ogreena estimate.',['house-cleaning','commercial-cleaning','pressure-washing']],
  'mattress-cleaning': ['Mattress Cleaning','Mattress Cleaning in Oakland & the East Bay | Ogreena','Mattress cleaning for twin, full, queen and king beds in Oakland and East Bay homes. Contact Ogreena to confirm condition and service scope.',['upholstery-cleaning','house-cleaning','deep-cleaning']],
  'floor-polishing': ['Floor Polishing','Floor Polishing in Oakland & the East Bay | Ogreena','Floor polishing for suitable hard-floor surfaces in East Bay homes, rentals and commercial properties. Request an assessment and estimate.',['tile-grout-cleaning','commercial-cleaning','janitorial-services']],
  'pressure-washing': ['Pressure Washing','Pressure Washing in Oakland & the East Bay | Ogreena','Pressure washing for suitable East Bay walkways, entries and exterior hard surfaces. Contact Ogreena for a site-specific estimate.',['facilities-maintenance','commercial-cleaning','window-cleaning']],
  'water-restoration': ['Water Restoration','Water Damage Restoration in Oakland & East Bay | Ogreena','Water extraction, structural drying, moisture inspection and water-damage cleanup for East Bay properties. Request a restoration estimate.',['deep-cleaning','facilities-maintenance','carpet-cleaning']],
  'landscaping': ['Landscaping','Landscaping Services in Oakland & the East Bay | Ogreena','Landscaping, lawn care, yard cleanup and grounds maintenance for East Bay homes, apartments and commercial properties. Request an estimate.',['facilities-maintenance','hauling','pressure-washing']],
  'hauling': ['Hauling & Junk Removal','Junk Removal & Hauling in Oakland & East Bay | Ogreena','Junk removal, furniture removal and property cleanouts for Oakland and East Bay homes and businesses. Request an Ogreena estimate.',['move-in-move-out-cleaning','facilities-maintenance','landscaping']]
};
const labels = Object.fromEntries(Object.entries(services).map(([slug, [name]]) => [slug, name]));

for (const [slug, [name, title, description, relatedSlugs]] of Object.entries(services)) {
  const file = path.join(root, 'services', slug, 'index.html');
  let html = fs.readFileSync(file, 'utf8');
  const canonical = `https://ogreena.com/services/${slug}/`;
  const jsonLd = JSON.stringify({'@context':'https://schema.org','@graph':[
    {'@type':'Service','@id':`${canonical}#service`,name,description,url:canonical,areaServed:areaServed.map(city=>({'@type':'City',name:city})),provider:{'@type':'LocalBusiness','@id':'https://ogreena.com/#business',name:'Ogreena',url:'https://ogreena.com/',telephone:phone,address:{'@type':'PostalAddress',streetAddress:'5600 Martin Luther King Jr Way, Suite 102',addressLocality:'Oakland',addressRegion:'CA',postalCode:'94609',addressCountry:'US'}}},
    {'@type':'BreadcrumbList','@id':`${canonical}#breadcrumb`,itemListElement:[{'@type':'ListItem',position:1,name:'Ogreena',item:'https://ogreena.com/'},{'@type':'ListItem',position:2,name:'Services',item:'https://ogreena.com/services/'},{'@type':'ListItem',position:3,name,item:canonical}]}
  ]});
  const related = relatedSlugs.map(itemSlug=>`<a href="../${itemSlug}/">${labels[itemSlug]}</a>`).join('');
  html = html.replace(/<meta name="description"[^>]*>/,'').replace(/<title>[^<]*<\/title>/,'').replace(/<script type="application\/ld\+json" data-service-seo>.*?<\/script>/,'').replace(/<section class="card related-services" data-service-seo>.*?<\/section>/,'');
  html = html.replace('<meta name="robots" content="index,follow">',`<meta name="robots" content="index,follow"><meta name="description" content="${description}"><title>${title}</title>`);
  html = html.replace(`<link rel="canonical" href="${canonical}">`,`<link rel="canonical" href="${canonical}"><script type="application/ld+json" data-service-seo>${jsonLd}</script>`);
  html = html.replace('</main><footer',`</main><section class="card related-services" data-service-seo><h2>Related Ogreena services</h2><div class="related-service-links">${related}<a href="../">Browse all services</a></div></section><footer`);
  fs.writeFileSync(file,html);
}
console.log(`Updated SEO for ${Object.keys(services).length} service pages.`);
