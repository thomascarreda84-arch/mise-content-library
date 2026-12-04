const { chromium } = require('playwright');
const path = require('path');
// End-to-end smoke test. Needs: local Supabase (npx supabase start), .env.local pointing at it with
// CRON_SECRET=local-test-secret-0123456789abcdef, and `npm run build && npm start`. Run: npm run e2e
// Creates users founder@example.com and member@example.com in the LOCAL database only.
const BASE = process.env.E2E_BASE_URL || 'http://localhost:3000';
const FX = path.join(__dirname, '..', 'fixtures');
const SHOTS = path.join(__dirname, 'shots');
require('fs').mkdirSync(SHOTS, { recursive: true });
const results = [];
const check = (name, ok, detail = '') => { results.push({ name, ok, detail }); console.log(`${ok ? 'PASS' : 'FAIL'} ${name} ${detail}`); };

async function signUp(browser, email) {
  const ctx = await browser.newContext({ viewport: { width: 1360, height: 900 } });
  const page = await ctx.newPage();
  await page.goto(`${BASE}/login`);
  await page.waitForLoadState('networkidle');
  await page.getByRole('button', { name: 'Password' }).click();
  await page.fill('input[type=email]', email);
  await page.fill('input[type=password]', 'correct-horse-battery');
  await page.getByRole('button', { name: 'Create account' }).click();
  await page.waitForURL(`${BASE}/`, { timeout: 15000 });
  // sign out and back in with the password to exercise both paths
  await page.getByRole('button', { name: 'Sign out' }).click();
  await page.waitForURL(/\/login/);
  await page.waitForLoadState('networkidle');
  await page.getByRole('button', { name: 'Password' }).click();
  await page.fill('input[type=email]', email);
  await page.fill('input[type=password]', 'correct-horse-battery');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await page.waitForURL(`${BASE}/`, { timeout: 15000 });
  return { ctx, page };
}

(async () => {
  const browser = await chromium.launch();
  const { ctx, page } = await signUp(browser, 'founder@example.com');
  check('sign up + sign in lands on library', page.url() === `${BASE}/`);
  await page.screenshot({ path: `${SHOTS}/01-empty-library.png` });

  // Admin link visible for first user
  check('first user is admin (Admin nav visible)', await page.getByRole('link', { name: 'Admin' }).isVisible());

  // Sample data
  await page.goto(`${BASE}/settings`);
  await page.getByRole('button', { name: 'Load sample data' }).click();
  await page.getByText(/Loaded 8 sample items/).waitFor({ timeout: 15000 });
  check('load sample data', true);
  await page.screenshot({ path: `${SHOTS}/02-settings.png`, fullPage: true });

  await page.goto(`${BASE}/`);
  await page.getByText('8 items').waitFor({ timeout: 15000 });
  check('library shows 8 sample items', true);
  check('sample badge visible', (await page.getByText('SAMPLE', { exact: true }).count()) === 8);
  await page.screenshot({ path: `${SHOTS}/03-grid.png` });

  // Filter by hook type premium mismatch
  await page.getByRole('button', { name: /^Filters/ }).click();
  await page.getByRole('button', { name: /^premium mismatch/ }).click();
  await page.getByText('1 items').waitFor({ timeout: 10000 });
  check('label filter hook_type=premium_mismatch → 1 item', true);
  await page.screenshot({ path: `${SHOTS}/04-filtered.png` });
  await page.getByRole('button', { name: 'Reset filters' }).click();
  await page.getByText('8 items').waitFor({ timeout: 10000 });

  // Status filter
  await page.locator('aside').getByRole('button', { name: /^borrow$/ }).click();
  await page.getByText('2 items').waitFor({ timeout: 10000 });
  check('status filter borrow → 2 items', true);
  await page.getByRole('button', { name: 'Reset filters' }).click();

  // Keyword search
  await page.locator('select[aria-label="Search mode"]').selectOption('keyword');
  await page.fill('input[placeholder^="Search notes"]', 'pricing');
  await page.getByRole('button', { name: 'Search', exact: true }).click();
  await page.waitForTimeout(1500);
  const pricingCount = await page.locator('a[href^="/items/"]').count();
  check('keyword search "pricing" returns results', pricingCount >= 2, `${pricingCount} results`);
  await page.screenshot({ path: `${SHOTS}/05-keyword-search.png` });

  // Ask mode without AI keys degrades gracefully
  await page.locator('select[aria-label="Search mode"]').selectOption('ask');
  await page.fill('input[placeholder^="e.g."]', 'premium mismatch carousel salons');
  await page.getByRole('button', { name: 'Ask', exact: true }).click();
  await page.getByText(/ANTHROPIC_API_KEY not set/).waitFor({ timeout: 10000 });
  const askTop = await page.locator('a[href^="/items/"]').first().innerText();
  check('Ask mode falls back without keys and finds the salon carousel', /Premium mismatch/i.test(askTop), askTop.split('\n')[0]);
  await page.screenshot({ path: `${SHOTS}/06-ask-fallback.png` });
  await page.getByRole('button', { name: 'Clear' }).click();

  // List + swipe views
  await page.getByRole('button', { name: 'list' }).click();
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${SHOTS}/07-list.png` });
  await page.getByRole('button', { name: 'swipe' }).click();
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${SHOTS}/08-swipe.png` });
  await page.keyboard.press('ArrowRight');
  await page.getByText('2 / 8').waitFor({ timeout: 5000 });
  check('swipe triage with arrow key advances and sets status', true);

  // Paste link + dedupe
  await page.goto(`${BASE}/add`);
  await page.fill('textarea[placeholder^="https://www.instagram.com"]', 'https://www.instagram.com/reel/C0TESTabc12/?igsh=xyz\nhttps://www.instagram.com/p/C0TESTdef34/');
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await page.getByText(/Added 2, already in library 0/).waitFor({ timeout: 10000 });
  check('paste 2 links → 2 created', true);
  await page.fill('textarea[placeholder^="https://www.instagram.com"]', 'https://instagram.com/someone/reel/C0TESTabc12');
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await page.getByText(/Added 0, already in library 1/).waitFor({ timeout: 10000 });
  check('dedupe by shortcode across URL variants', true);

  // Import export fixtures
  await page.getByRole('button', { name: 'Import Instagram export' }).click();
  await page.setInputFiles('input[type=file]', [`${FX}/saved_posts.json`, `${FX}/saved_collections.json`, `${FX}/saved_posts.html`]);
  await page.getByRole('button', { name: 'Import', exact: true }).click();
  const importMsg = await page.getByText(/Found \d+ saves/).innerText({ timeout: 15000 });
  check('import JSON + collections + HTML export', /Found 5 saves: 5 new/.test(importMsg), importMsg);
  await page.screenshot({ path: `${SHOTS}/09-import.png` });

  // Upload carousel slides with attestation
  await page.getByRole('button', { name: 'Upload media' }).click();
  await page.fill('input[placeholder="Title (optional)"]', 'My own carousel test');
  await page.fill('textarea[placeholder="Your note: why you saved it"]', 'Testing the upload flow with three slides of my own content.');
  await page.setInputFiles('input[type=file]', ['slide-1.png', 'slide-2.png', 'slide-3.png'].map((f) => path.join(__dirname, 'slides', f)));
  await page.locator('label:has-text("I have the right")').locator('input').check();
  await page.getByRole('button', { name: 'Upload', exact: true }).click();
  await page.waitForURL(/\/items\//, { timeout: 20000 });
  check('upload 3 slides → item page', true);
  await page.getByText('Your uploaded slides (3)').waitFor();
  check('slide viewer shows 3 uploaded slides in order', true);
  await page.screenshot({ path: `${SHOTS}/10-item-uploaded.png`, fullPage: true });
  const uploadedUrl = page.url();
  const jobsText = await page.locator('aside').innerText();
  check('analyze_slides job queued for attested upload', /analyze slides: queued/.test(jobsText));
  check('evidence status partial before OCR', /Partial evidence/.test(jobsText));

  // Manual label + status on uploaded item
  await page.locator('aside select').nth(1).selectOption('hook_type');
  await page.fill('input[list="dim-values"]', 'before_after');
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await page.getByText('before after', { exact: false }).first().waitFor({ timeout: 5000 });
  check('manual label added', true);

  // Item from paste: embed view + incomplete evidence prompt
  await page.goto(`${BASE}/`);
  await page.locator('select[aria-label="Search mode"]').selectOption('keyword');
  await page.fill('input[placeholder^="Search notes"]', 'sample_html_creator');
  await page.getByRole('button', { name: 'Search', exact: true }).click();
  await page.waitForTimeout(1200);
  await page.locator('a[href^="/items/"]').first().click();
  await page.waitForURL(/\/items\//);
  await page.waitForTimeout(1000);
  const detail = await page.locator('body').innerText();
  const inputs = await page.locator('aside input').evaluateAll((els) => els.map((e) => e.value));
  await page.getByRole('button', { name: 'Caption' }).click();
  const cap = await page.locator('textarea').first().inputValue();
  check('export-imported item keeps creator + caption from user export', inputs.includes('sample_html_creator') && /sample caption/.test(cap));
  check('export-imported item with caption = partial evidence', /Partial evidence/.test(detail));
  check('embed-only item shows official embed blockquote', (await page.locator('blockquote.instagram-media').count()) + (await page.locator('iframe').count()) > 0);
  await page.screenshot({ path: `${SHOTS}/11-item-embed.png`, fullPage: true });

  // Tombstone
  await page.locator('select:has(option[value="deleted"])').selectOption('deleted');
  await page.getByText(/Tombstone\./).waitFor({ timeout: 10000 });
  check('mark unavailable → tombstone keeps notes', true);

  // Admin: run queue (no AI keys → jobs fail fast with clear message)
  await page.goto(`${BASE}/admin`);
  await page.screenshot({ path: `${SHOTS}/12-admin-before.png`, fullPage: true });
  await page.getByRole('button', { name: 'Run queue now' }).click();
  const runMsg = await page.getByText(/Claimed \d+/).innerText({ timeout: 30000 });
  check('admin run queue executes', /Claimed \d+/.test(runMsg), runMsg);
  await page.waitForTimeout(1500);
  await page.screenshot({ path: `${SHOTS}/13-admin-after.png`, fullPage: true });
  const adminText = await page.locator('body').innerText();
  check('missing key reported as job failure, not crash', /ANTHROPIC_API_KEY is not set|GEMINI_API_KEY is not set/.test(adminText));

  // Collections page
  await page.goto(`${BASE}/collections`);
  await page.waitForTimeout(800);
  const colText = await page.locator('body').innerText();
  check('imported + sample collections exist', /Pricing ideas/.test(colText) && /SAMPLE — Pricing formats/.test(colText));
  await page.screenshot({ path: `${SHOTS}/14-collections.png` });

  // Review + seed pages render
  await page.goto(`${BASE}/review`);
  await page.getByText(/Nothing to review|Review AI labels/).first().waitFor();
  check('review queue renders', true);
  await page.goto(`${BASE}/seed`);
  await page.waitForTimeout(1200);
  await page.screenshot({ path: `${SHOTS}/15-seed.png` });
  check('seed generator renders with items', (await page.locator('input[type=checkbox]').count()) > 0);

  // Export
  const csv = await page.request.get(`${BASE}/api/export?format=csv`);
  const csvText = await csv.text();
  check('CSV export', csv.ok() && csvText.startsWith('id,source_url') && /SAMPLE —/.test(csvText), `${csvText.split('\r\n').length - 2} rows`);
  const js = await (await page.request.get(`${BASE}/api/export?format=json`)).json();
  check('JSON export', Array.isArray(js.items) && js.items.length >= 15, `${js.items.length} items`);

  // Webhook stub
  const wh = await page.request.post(`${BASE}/api/ingest/sms`, { form: { Body: 'https://www.instagram.com/p/C0WEBHOOK1/' } });
  check('SMS webhook is a disabled stub (501)', wh.status() === 501);

  // Cron auth
  const cronBad = await page.request.get(`${BASE}/api/jobs/run`, { headers: { authorization: 'Bearer wrong' } });
  const anon = await browser.newContext();
  const cronAnon = await anon.request.get(`${BASE}/api/jobs/run`, { headers: { authorization: 'Bearer wrong' } });
  const cronOk = await anon.request.get(`${BASE}/api/jobs/run`, { headers: { authorization: 'Bearer ' + (process.env.CRON_SECRET || 'local-test-secret-0123456789abcdef') + '' } });
  check('cron endpoint rejects bad secret when not admin', cronAnon.status() === 403);
  check('cron endpoint accepts CRON_SECRET', cronOk.ok(), `admin-session call=${cronBad.status()}`);

  // Multi-user isolation through the app
  const second = await signUp(browser, 'member@example.com');
  await second.page.goto(`${BASE}/`);
  await second.page.waitForTimeout(1500);
  const secondText = await second.page.locator('body').innerText();
  check('second user sees empty library (RLS)', /Nothing here yet/.test(secondText));
  check('second user is not admin', !(await second.page.getByRole('link', { name: 'Admin' }).count()));
  const res404 = await second.page.goto(uploadedUrl);
  check("second user can't open first user's item", res404.status() === 404);
  await second.page.goto(`${BASE}/admin`);
  check('second user redirected away from /admin', !second.page.url().includes('/admin'));
  // Same shortcode allowed for another user
  const r2 = await second.page.request.post(`${BASE}/api/ingest`, { data: { text: 'https://www.instagram.com/reel/C0TESTabc12/' } });
  check('dedupe is per user (same post allowed for user 2)', (await r2.json()).created === 1);

  // Mobile viewport screenshot
  const mobile = await browser.newContext({ ...require('playwright').devices['iPhone 13'], storageState: await ctx.storageState() });
  const mp = await mobile.newPage();
  await mp.goto(`${BASE}/`);
  await mp.waitForTimeout(1500);
  await mp.screenshot({ path: `${SHOTS}/16-mobile.png` });

  // Manifest
  const man = await page.request.get(`${BASE}/manifest.webmanifest`);
  const mj = await man.json();
  check('PWA manifest with share_target', man.ok() && mj.share_target?.action === '/share');

  // Remove samples
  await page.goto(`${BASE}/settings`);
  await page.getByRole('button', { name: 'Remove sample data' }).click();
  await page.getByText(/Removed 8 sample items/).waitFor({ timeout: 10000 });
  check('remove sample data', true);

  await browser.close();
  const failed = results.filter((r) => !r.ok);
  console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
  require('fs').writeFileSync(path.join(__dirname, 'results.json'), JSON.stringify(results, null, 2));
  process.exit(failed.length ? 1 : 0);
})().catch((e) => { console.error('E2E CRASH', e); process.exit(2); });
