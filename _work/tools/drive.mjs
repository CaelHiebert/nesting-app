#!/usr/bin/env node
/*
  drive.mjs — headless Edge driver for the single-file demo. Each run launches its own
  browser process (safe to run several at once). Uses playwright-core with the installed
  Microsoft Edge (channel 'msedge'); never downloads browsers.

  USAGE
    node _work/tools/drive.mjs <html file> <steps module> <out dir> [--size 1440x900] [--theme dark|light] [--lang en|es] [--quiet]

  STEPS MODULE (ES module, .mjs). Either export an array of steps or a function:
    export default [
      { click: 'text=Import weekly batch' },        // any Playwright selector
      { wait: 300 },                                 // ms, or a selector: { wait: '.mn-page' }
      { type: ['input[type=search]', 'GN-B'] },
      { press: 'Enter' },
      { eval: () => App.open('data-quality') },      // runs in the page
      { eval: "App.setLang('es')" },                 // string form also works
      { size: '1180x820' },                          // resize viewport
      { shot: 'name' },                              // -> <out dir>/name.png (viewport)
      { shot: 'name', full: true },                  // full page
      { shot: 'name', selector: '.mn-page' },        // element only
      { log: 'text' },
    ];
    // or
    export default async ({ page, shot, click, type, evaluate, wait, size, log }) => { ... };

  HELPERS (function form): shot(name, opts?), click(sel), type(sel, text), evaluate(fnOrString, arg?),
    wait(msOrSelector), size('WxH'), log(...args), page (the Playwright Page).
  Theme / language flags call App.setTheme / App.setLang right after load.
  OUTPUT: PNGs in <out dir>; console errors, page errors and failed requests printed at the end.
  Exit code 1 if any page error / console error happened (so CI-style checks can use it).
*/
import { chromium } from 'playwright-core';
import { pathToFileURL } from 'node:url';
import path from 'node:path';
import fs from 'node:fs';

const args = process.argv.slice(2);
const flags = {};
const pos = [];
for (let i = 0; i < args.length; i++) {
  if (args[i].startsWith('--')) { const k = args[i].slice(2); const v = args[i + 1] && !args[i + 1].startsWith('--') ? args[++i] : true; flags[k] = v; }
  else pos.push(args[i]);
}
if (pos.length < 3) {
  console.error('usage: node drive.mjs <html file> <steps module> <out dir> [--size 1440x900] [--theme dark|light] [--lang en|es]');
  process.exit(2);
}
const [htmlFile, stepsFile, outDir] = pos;
const [W, H] = String(flags.size || '1440x900').split('x').map(Number);
fs.mkdirSync(outDir, { recursive: true });

const errors = [];
const browser = await chromium.launch({ channel: 'msedge', headless: true, args: ['--disable-gpu', '--no-first-run'] });
try {
  const context = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
  const page = await context.newPage();
  page.on('console', (m) => { if (m.type() === 'error') errors.push('console.error: ' + m.text()); else if (!flags.quiet && m.type() === 'warning') console.log('console.warn:', m.text()); });
  page.on('pageerror', (e) => errors.push('pageerror: ' + (e.stack || e.message)));
  page.on('requestfailed', (r) => { if (!r.url().startsWith('data:') && !r.url().startsWith('blob:')) errors.push('requestfailed: ' + r.url()); });
  page.on('request', (r) => { const u = r.url(); if (!u.startsWith('file:') && !u.startsWith('data:') && !u.startsWith('blob:')) errors.push('network request (should be none): ' + u); });

  await page.goto(pathToFileURL(path.resolve(htmlFile)).href);
  await page.waitForFunction(() => window.App && document.querySelector('.workspace'), null, { timeout: 15000 });
  if (flags.theme) await page.evaluate((th) => App.setTheme(th), flags.theme);
  if (flags.lang) await page.evaluate((l) => App.setLang(l), flags.lang);
  await page.waitForTimeout(150);

  let n = 0;
  // prefer the visible match (inactive tabs keep their DOM, hidden)
  const vis = (sel) => page.locator(sel + ' >> visible=true').first();
  const helpers = {
    page,
    async shot(name, o = {}) {
      n++;
      const file = path.join(outDir, (name || 'shot-' + n) + '.png');
      await page.waitForTimeout(o.delay != null ? o.delay : 120);
      if (o.selector) await page.locator(o.selector).first().screenshot({ path: file });
      else await page.screenshot({ path: file, fullPage: !!o.full });
      if (!flags.quiet) console.log('shot', file);
      return file;
    },
    async click(sel) { await vis(sel).click({ timeout: 8000 }); await page.waitForTimeout(80); },
    async dblclick(sel) { await vis(sel).dblclick({ timeout: 8000 }); await page.waitForTimeout(80); },
    async hover(sel) { await vis(sel).hover({ timeout: 8000 }); await page.waitForTimeout(150); },
    async type(sel, text) { await vis(sel).fill(String(text), { timeout: 8000 }); await page.waitForTimeout(200); },
    async press(key) { await page.keyboard.press(key); await page.waitForTimeout(80); },
    async evaluate(fn, arg) { const r = typeof fn === 'string' ? await page.evaluate(fn) : await page.evaluate(fn, arg); await page.waitForTimeout(60); return r; },
    async wait(x) { if (typeof x === 'number') await page.waitForTimeout(x); else await page.waitForSelector(x, { timeout: 10000 }); },
    async size(s) { const [w, h] = String(s).split('x').map(Number); await page.setViewportSize({ width: w, height: h }); await page.waitForTimeout(120); },
    log(...a) { console.log(...a); },
  };

  const mod = await import(pathToFileURL(path.resolve(stepsFile)).href);
  const steps = mod.default || mod.steps;
  if (typeof steps === 'function') {
    try { await steps(helpers); } catch (e) { errors.push('steps failed: ' + e.message.split('\n')[0]); }
  }
  else for (const st of steps || []) {
    try {
      if (st.click) await helpers.click(st.click);
      else if (st.dblclick) await helpers.dblclick(st.dblclick);
      else if (st.hover) await helpers.hover(st.hover);
      else if (st.type) await helpers.type(st.type[0], st.type[1]);
      else if (st.press) await helpers.press(st.press);
      else if (st.eval) { const r = await helpers.evaluate(st.eval, st.arg); if (st.print) console.log('eval:', JSON.stringify(r)); }
      else if (st.wait != null) await helpers.wait(st.wait);
      else if (st.size) await helpers.size(st.size);
      else if (st.shot) await helpers.shot(st.shot, st);
      else if (st.log) console.log(st.log);
    } catch (e) {
      errors.push('step failed ' + JSON.stringify(st, (k, v) => (typeof v === 'function' ? String(v) : v)) + ': ' + e.message.split('\n')[0]);
    }
  }
} finally {
  await browser.close();
}
if (errors.length) { console.log('\nERRORS (' + errors.length + '):'); for (const e of errors) console.log('  ' + e); process.exitCode = 1; }
else console.log('\nOK — no console errors, no page errors, no network requests.');
