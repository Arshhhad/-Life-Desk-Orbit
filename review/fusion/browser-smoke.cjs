/* Bounded real-Chromium checks. The runner supplies playwright and Chromium.
 * This checks observed behavior and layout; it does not measure FPS or general device performance. */
'use strict';
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const path = require('node:path');
const http = require('node:http');
const assert = require('node:assert/strict');

const appDir = path.resolve(process.env.ORBIT_APP_DIR || 'preview/fusion');
const outDir = path.resolve(process.env.ORBIT_RESULTS_DIR || 'test-results');
const mount = '/preview/fusion/';
const report = { suite: 'Orbit Fusion browser smoke', status: 'running', startedAt: new Date().toISOString(), appDir, checks: [], errors: [], screenshots: [], limitations: ['Chromium only; no frame-rate or broad device-performance claim.'] };
const pages = [];
let browser, server, origin;
fs.mkdirSync(outDir, { recursive: true });
const writeReport = () => fs.writeFileSync(path.join(outDir, 'report.json'), JSON.stringify(report, null, 2) + '\n');
const watchdog = setTimeout(() => {
  report.status = 'failed'; report.failure = 'Browser smoke exceeded its 180-second limit.';
  console.error('::error::' + report.failure);
  writeReport(); process.exit(1);
}, 180000);
watchdog.unref();

async function check(name, fn) {
  const row = { name, status: 'running' }; report.checks.push(row);
  try { const detail = await fn(); row.status = 'passed'; if (detail !== undefined) row.detail = detail; console.log('PASS ' + name); }
  catch (error) { row.status = 'failed'; row.error = error.message; throw error; }
}

async function serve() {
  await fsp.access(path.join(appDir, 'index.html'));
  const types = { '.html':'text/html; charset=utf-8', '.js':'text/javascript; charset=utf-8', '.css':'text/css; charset=utf-8', '.json':'application/json', '.png':'image/png', '.webp':'image/webp', '.jpg':'image/jpeg', '.svg':'image/svg+xml', '.woff2':'font/woff2', '.woff':'font/woff' };
  server = http.createServer(async (req, res) => {
    try {
      if (!['GET','HEAD'].includes(req.method)) { res.writeHead(405); res.end(); return; }
      const pathname = decodeURIComponent(new URL(req.url, 'http://127.0.0.1').pathname);
      if (pathname === '/') { res.writeHead(302, { Location: mount }); res.end(); return; }
      if (!pathname.startsWith(mount)) { res.writeHead(404); res.end(); return; }
      const target = path.resolve(appDir, pathname.slice(mount.length) || 'index.html');
      const relative = path.relative(appDir, target);
      if (relative.startsWith('..') || path.isAbsolute(relative)) { res.writeHead(403); res.end(); return; }
      const stat = await fsp.stat(target);
      if (!stat.isFile()) { res.writeHead(404); res.end(); return; }
      res.writeHead(200, { 'Content-Type': types[path.extname(target)] || 'application/octet-stream', 'Content-Length': stat.size, 'Cache-Control':'no-store', 'X-Content-Type-Options':'nosniff' });
      if (req.method === 'HEAD') res.end(); else fs.createReadStream(target).pipe(res);
    } catch (_) { if (!res.headersSent) res.writeHead(404); res.end(); }
  });
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
  origin = 'http://127.0.0.1:' + server.address().port;
}

async function context(options = {}) {
  const ctx = await browser.newContext({ viewport: { width:1440, height:1000 }, timezoneId:'Asia/Kolkata', reducedMotion:'no-preference', ...options });
  await ctx.addInitScript(() => {
    window.__orbitSmoke = { storageReads: [], storageWrites: [], webAnimations: 0 };
    const read = Storage.prototype.getItem, write = Storage.prototype.setItem, animate = Element.prototype.animate;
    Storage.prototype.getItem = function (key) { window.__orbitSmoke.storageReads.push(String(key)); return read.call(this, key); };
    Storage.prototype.setItem = function (key, value) { window.__orbitSmoke.storageWrites.push(String(key)); return write.call(this, key, value); };
    if (animate) Element.prototype.animate = function (...args) { window.__orbitSmoke.webAnimations++; return animate.apply(this, args); };
  });
  return ctx;
}

async function pageIn(ctx, label, demo = true) {
  const page = await ctx.newPage(); pages.push(page);
  page.setDefaultTimeout(10000); page.setDefaultNavigationTimeout(20000);
  page.on('pageerror', error => report.errors.push({ page:label, type:'pageerror', message:error.message }));
  page.on('console', message => { if (message.type() === 'error') report.errors.push({ page:label, type:'console', message:message.text() }); });
  page.on('requestfailed', request => report.errors.push({ page:label, type:'requestfailed', url:request.url(), message:request.failure()?.errorText || 'Request failed' }));
  page.on('response', response => { if (response.status() >= 400) report.errors.push({ page:label, type:'http', url:response.url(), status:response.status() }); });
  await page.goto(origin + mount + (demo ? '?demo=1' : ''), { waitUntil:'networkidle' });
  await page.waitForFunction(() => Boolean(window.OrbitModel && document.querySelector('[data-progress-percent]')), { }, { polling:100 });
  await page.evaluate(() => document.fonts.ready);
  return page;
}

async function overflow(page) {
  await page.waitForFunction(() => document.getAnimations().filter(animation => animation.effect?.getTiming().iterations !== Infinity).every(animation => !['running','pending'].includes(animation.playState)), null, { polling:50, timeout:5000 });
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  const dimensions = await page.evaluate(() => {
    const view = document.querySelector('#orbit-app').dataset.view;
    const selectors = ['.app-header button'];
    if (view === 'today') selectors.push('.horizon-banner', '.mission-copy', '#current-task-title', '.mission-actions button', '.day-progress', '.dashboard-grid .panel');
    const targets = [...new Set(selectors.flatMap(selector => [...document.querySelectorAll(selector)]))];
    const boxes = targets.map(element => {
      const rect = element.getBoundingClientRect(), style = getComputedStyle(element);
      if (!rect.width || !rect.height || style.display === 'none' || style.visibility === 'hidden') return null;
      return { element:element.id || element.getAttribute('aria-label') || (element.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 80), left:Math.round(rect.left * 10) / 10, right:Math.round(rect.right * 10) / 10, width:Math.round(rect.width * 10) / 10 };
    }).filter(Boolean);
    return { viewport:innerWidth, document:document.documentElement.scrollWidth, body:document.body.scrollWidth, view, checkedBounds:boxes.length, clipped:boxes.filter(box => box.left < -1 || box.right > innerWidth + 1) };
  });
  assert(dimensions.document <= dimensions.viewport + 1 && dimensions.body <= dimensions.viewport + 1, 'Horizontal overflow: ' + JSON.stringify(dimensions));
  assert(dimensions.checkedBounds >= 7, 'Expected visible header/navigation controls in the layout check');
  assert.deepEqual(dimensions.clipped, [], 'Visible controls or Today panels are clipped: ' + JSON.stringify(dimensions));
  return dimensions;
}

async function visit(page, view) {
  await page.locator('.main-nav [data-view="' + view + '"]').click();
  await page.waitForFunction(value => document.querySelector('#orbit-app').dataset.view === value, view, { polling:100 });
  assert.equal(await page.locator('.main-nav [data-view="' + view + '"]').getAttribute('aria-current'), 'page');
  assert((await page.locator('#main-view').innerText()).trim().length > 60, 'Empty ' + view + ' view');
}

async function health(page, kind, value) {
  await page.locator('[data-action="edit-health"][data-kind="' + kind + '"]').click();
  await page.locator('#health-value').fill(value);
  await page.locator('form[data-form="health"] button[type="submit"]').click();
  await page.waitForFunction(() => !document.querySelector('#app-dialog').open, { }, { polling:100 });
}

async function screenshot(page, filename) {
  await page.evaluate(() => scrollTo({ top:0, behavior:'instant' }));
  await page.waitForTimeout(750); // Allow the scene's bounded entrance transition to settle.
  await page.screenshot({ path:path.join(outDir, filename), fullPage:true, animations:'disabled' });
  report.screenshots.push(filename);
}

async function main() {
  await serve();
  const { chromium } = require('playwright');
  browser = await chromium.launch({ headless:true, timeout:30000, args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'] });
  report.browser = browser.version();
  const desktop = await context(), real = await pageIn(desktop, 'real plan', false);

  await check('Real plan starts empty and saves actual interactions across reload', async () => {
    assert.equal(await real.evaluate(() => OrbitModel.getPlan().completedCount), 0);
    assert.equal(await real.evaluate(() => OrbitModel.getHealth().waterGlasses), null);
    assert.equal(await real.locator('.demo-tag').count(), 0);
    await real.locator('[data-task-row="walk-0"] .task-check').click();
    await health(real, 'water', '6'); await health(real, 'sleep', '7.5');
    await real.reload({ waitUntil:'networkidle' });
    assert.equal(await real.evaluate(() => OrbitModel.getHealth().waterGlasses), 6);
    assert.equal(await real.evaluate(() => OrbitModel.getHealth().sleepHours), 7.5);
    assert.equal(await real.evaluate(() => OrbitModel.getHealth().movementMinutes), 30);
    assert.equal(await real.locator('[data-task-row="walk-0"] .task-check').getAttribute('aria-pressed'), 'true');
    assert.match(await real.locator('[data-health-water]').innerText(), /6\s*glasses/);
    return overflow(real);
  });
  const realSaved = await real.evaluate(() => localStorage.getItem(OrbitModel.storageKey));
  const demo = await pageIn(desktop, 'desktop sample');

  await check('Desktop sample is visibly marked and has six activities with two completed', async () => {
    assert.match(await demo.locator('.demo-tag').innerText(), /Sample data/);
    assert.match(await demo.locator('#storage-label').innerText(), /changes are not saved/);
    assert.equal(await demo.locator('[data-task-row]').count(), 6);
    assert.equal(await demo.locator('[role="progressbar"]').getAttribute('aria-valuenow'), '33');
    assert.equal(await demo.evaluate(() => OrbitModel.getHealth().waterGlasses), null);
    assert.match(await demo.locator('[data-health-water]').innerText(), /Not logged/);
    const geometry = await overflow(demo);
    await screenshot(demo, 'desktop-sample.png');
    return { ...geometry, scene: await demo.evaluate(() => ({ canvasVisible:getComputedStyle(document.querySelector('#fusion-canvas')).opacity !== '0', staticFallback:!document.querySelector('#scene-fallback').hidden })) };
  });

  await check('Sample completion updates progress, habit evidence and health dialogs', async () => {
    await demo.locator('[data-task-row="reel-script"] .task-check').click();
    assert.equal(await demo.locator('[role="progressbar"]').getAttribute('aria-valuenow'), '50');
    assert.equal(await demo.locator('[data-task-row="reel-script"] .task-check').getAttribute('aria-pressed'), 'true');
    assert.equal(await demo.evaluate(() => OrbitModel.getHabits(OrbitModel.today()).rows.find(row => row.id === 'create').days[0].done), true);
    await health(demo, 'water', '8'); await health(demo, 'sleep', '8.25');
    assert.equal(await demo.evaluate(() => OrbitModel.getHealth().waterGlasses), 8);
    assert.equal(await demo.evaluate(() => OrbitModel.getHealth().sleepHours), 8.25);
    await health(demo, 'sleep', '');
    assert.equal(await demo.evaluate(() => OrbitModel.getHealth().sleepHours), null);
    assert.match(await demo.locator('[data-health-sleep]').innerText(), /Not logged/);
  });

  await check('Desktop navigation renders all five views without horizontal overflow', async () => {
    const layouts = [];
    for (const view of ['week','projects','review','ideas','today']) { await visit(demo, view); layouts.push(await overflow(demo)); }
    return layouts;
  });

  await check('Sample mode neither reads nor writes storage and leaves the real plan unchanged', async () => {
    const access = await demo.evaluate(() => ({ reads:__orbitSmoke.storageReads, writes:__orbitSmoke.storageWrites }));
    assert.deepEqual(access, { reads:[], writes:[] });
    assert.equal(await real.evaluate(() => localStorage.getItem(OrbitModel.storageKey)), realSaved);
    await real.reload({ waitUntil:'networkidle' });
    assert.equal(await real.evaluate(() => OrbitModel.getHealth().waterGlasses), 6);
    assert.equal(await real.evaluate(() => OrbitModel.getPlan().completedCount), 1);
  });

  await check('Focus view opens from the current task and pauses with an explicit action', async () => {
    await demo.locator('.mission-actions [data-action="start-focus"]').click();
    assert.equal(await demo.locator('#orbit-app').getAttribute('data-view'), 'focus');
    assert.match(await demo.locator('#timer-value').innerText(), /^\d{2,3}:\d{2}$/);
    await demo.locator('[data-action="toggle-focus"]').click();
    assert.equal(await demo.evaluate(() => OrbitModel.getState().focus.running), false);
    assert.equal(await demo.evaluate(() => OrbitModel.getState().sessions.length), 0);
    return overflow(demo);
  });

  const mobileContext = await context({ viewport:{ width:390, height:844 }, deviceScaleFactor:2, isMobile:true, hasTouch:true });
  const mobile = await pageIn(mobileContext, 'mobile sample');
  await check('Mobile sample and navigation fit the viewport', async () => {
    const layouts = [await overflow(mobile)];
    await screenshot(mobile, 'mobile-sample.png');
    for (const view of ['week','projects','review','ideas','today']) { await visit(mobile, view); layouts.push(await overflow(mobile)); }
    await mobile.setViewportSize({ width:320, height:740 }); layouts.push(await overflow(mobile));
    await mobile.setViewportSize({ width:390, height:844 });
    await health(mobile, 'water', '3');
    assert.equal(await mobile.evaluate(() => OrbitModel.getHealth().waterGlasses), 3);
    return layouts;
  });

  const reducedContext = await context({ reducedMotion:'reduce' });
  const reduced = await pageIn(reducedContext, 'reduced motion');
  await check('System reduced motion suppresses app Web Animations and CSS scrolling motion', async () => {
    await visit(reduced, 'week'); await visit(reduced, 'today');
    await reduced.locator('[data-task-row="reel-script"] .task-check').click();
    const result = await reduced.evaluate(() => ({ preference:matchMedia('(prefers-reduced-motion: reduce)').matches, webAnimations:__orbitSmoke.webAnimations, runningAnimations:document.getAnimations().filter(animation => animation.playState === 'running').length, scrollBehavior:getComputedStyle(document.documentElement).scrollBehavior }));
    assert.equal(result.preference, true);
    assert.equal(result.webAnimations, 0);
    assert.equal(result.runningAnimations, 0);
    assert.equal(result.scrollBehavior, 'auto');
    return result;
  });

  await check('User motion preference persists through settings and reload', async () => {
    await real.locator('.header-actions [data-action="settings"]').click();
    await real.locator('#motion-setting').selectOption('off');
    await real.locator('form[data-form="settings"] button[type="submit"]').click();
    assert.equal(await real.locator('#orbit-app').getAttribute('data-motion'), 'off');
    await real.reload({ waitUntil:'networkidle' });
    assert.equal(await real.evaluate(() => OrbitModel.getState().settings.motion), 'off');
    assert.equal(await real.evaluate(() => __orbitSmoke.webAnimations), 0);
  });

  await check('No application JavaScript, asset-loading or console errors occurred', async () => {
    assert.deepEqual(report.errors, []);
    return { pages:pages.length, browser:report.browser };
  });
  report.status = 'passed';
}

main().catch(async error => {
  report.status = 'failed'; report.failure = error.stack || error.message;
  const annotation = String(error.message || error).slice(0, 900).replace(/%/g, '%25').replace(/\r/g, '%0D').replace(/\n/g, '%0A');
  console.error('::error::' + annotation);
  console.error(error.stack || error);
  const page = [...pages].reverse().find(item => !item.isClosed());
  if (page) try { await page.screenshot({ path:path.join(outDir, 'failure.png'), fullPage:true, timeout:5000 }); report.screenshots.push('failure.png'); } catch (_) {}
  process.exitCode = 1;
}).finally(async () => {
  report.finishedAt = new Date().toISOString(); writeReport(); clearTimeout(watchdog);
  if (browser) await browser.close().catch(() => {});
  if (server) { server.closeAllConnections?.(); await new Promise(resolve => server.close(resolve)); }
});
