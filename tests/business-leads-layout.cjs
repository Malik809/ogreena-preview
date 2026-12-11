const assert = require('node:assert/strict');
const fs = require('node:fs');
const { chromium } = require('playwright');

(async () => {
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage();
    const css = fs.readFileSync('owner/owner.css', 'utf8');
    await page.setContent(`<style>${css}</style><main class="owner-shell"><section id="owner-leads"><div class="lead-metrics">${Array.from({length:8},(_,i)=>`<article class="card lead-metric"><span>Metric ${i+1}</span><strong>12</strong></article>`).join('')}</div><form class="lead-filters"><label>Search<input></label><label>Type<select><option>All</option></select></label><label>Status<select><option>All</option></select></label><label>Follow-up<select><option>All</option></select></label></form><article class="card business-lead-card"><div class="lead-card-head"><div><h3>Oakland House Cleaning</h3><p>Recurring twice monthly</p></div><a class="small-btn">View Original Listing</a></div><div class="lead-details">${Array.from({length:6},()=>'<div><dt>Found</dt><dd>Dec 3</dd></div>').join('')}</div><div class="editor-actions lead-contact-actions"><button class="small-btn">Mark as Contacted</button></div></article></section></main>`);
    for (const width of [320, 375, 390, 768, 1280, 1920]) {
      await page.setViewportSize({ width, height: 900 });
      const metrics = await page.locator('.lead-metrics').evaluate(el => ({scroll:document.documentElement.scrollWidth,client:document.documentElement.clientWidth,cols:getComputedStyle(el).gridTemplateColumns.split(' ').length,card:el.parentElement.querySelector('.business-lead-card').getBoundingClientRect().width,button:el.parentElement.querySelector('.lead-contact-actions .small-btn').getBoundingClientRect().height}));
      assert(metrics.scroll <= metrics.client + 1, `horizontal overflow at ${width}px`);
      assert(metrics.card > 0, `lead card visible at ${width}px`);
      if (width <= 600) assert(metrics.button >= 44, `contact action remains tappable at ${width}px`);
      if (width === 390) assert(metrics.cols === 1, 'metrics stack at phone width');
      if (width === 1280) assert(metrics.cols >= 3, 'desktop metrics use available columns');
    }
    console.log('PASS: responsive leads layout at 320, 375, 390, 768, 1280, and 1920px; no horizontal overflow');
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
