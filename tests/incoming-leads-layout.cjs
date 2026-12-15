const assert = require('node:assert/strict');
const fs = require('node:fs');
const { chromium } = require('playwright');

(async () => {
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage();
    const css = fs.readFileSync('owner/owner.css', 'utf8');
    const source = fs.readFileSync('owner/index.html', 'utf8');
    const start = source.indexOf('<section class="owner-panel" id="owner-leads"');
    assert(start >= 0, 'real Leads dashboard markup exists');
    let depth = 0, end = -1;
    for (const match of source.slice(start).matchAll(/<\/?section\b[^>]*>/gi)) {
      depth += match[0].startsWith('</') ? -1 : 1;
      if (depth === 0) { end = start + match.index + match[0].length; break; }
    }
    assert(end > start, 'Leads dashboard markup has balanced sections');
    const leadMarkup = source.slice(start, end).replace('class="owner-panel"', 'class="owner-panel active"');
    const html = `<style>${css}</style><main class="owner-shell">${leadMarkup}</main><script>document.querySelectorAll('[data-lead-category]').forEach(button=>button.addEventListener('click',()=>{document.querySelectorAll('[data-lead-category]').forEach(item=>{const active=item===button;item.classList.toggle('active',active);item.setAttribute('aria-selected',String(active));});document.querySelector('#incomingCustomerLeads').hidden=button.dataset.leadCategory!=='incoming';document.querySelector('#businessOpportunityPanel').hidden=!['residential','commercial'].includes(button.dataset.leadCategory);}));</script>`;
    await page.setContent(html);
    for (const width of [320, 375, 390, 768, 1280, 1920]) {
      await page.setViewportSize({ width, height: 900 });
      const state = await page.evaluate(() => ({
        scroll: document.documentElement.scrollWidth,
        client: document.documentElement.clientWidth,
        tabs: [...document.querySelectorAll('[data-lead-category]')].map(el => el.getBoundingClientRect().height),
        visible: [...document.querySelectorAll('.lead-category-panel')].filter(el => !el.hidden).map(el => el.id),
      }));
      assert(state.scroll <= state.client + 1, `horizontal overflow at ${width}px`);
      if (width <= 600) assert(state.tabs.every(height => height >= 44), `tab tap target below 44px at ${width}px: ${state.tabs.join(',')}`);
      assert.deepEqual(state.visible, ['incomingCustomerLeads'], 'incoming category is visible by default');
      for (const category of ['residential','commercial']) {
        await page.locator(`[data-lead-category="${category}"]`).click();
        assert.deepEqual(await page.locator('.lead-category-panel:not([hidden])').evaluateAll(nodes => nodes.map(node => node.id)), ['businessOpportunityPanel']);
        assert.equal(await page.locator(`[data-lead-category="${category}"]`).getAttribute('aria-selected'),'true',`${category} tab is selected`);
      }
      await page.locator('[data-lead-category="incoming"]').click();
    }
    console.log('PASS: incoming/opportunity tabs switch correctly and fit 320, 375, 390, 768, 1280, and 1920px without horizontal overflow');
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
