'use strict';
process.env.PORT = '0';
const assert = require('assert');
const { server, validateUrl, hostAllowed, rateLimit, injectTokens } = require('../src/server');

let passed = 0;
function check(name, fn) { try { fn(); passed++; console.log('ok -', name); } catch (e) { console.error('FAIL -', name, e.message); process.exitCode = 1; } }

check('allowlist accepts supported hosts + subdomains', () => {
  assert(hostAllowed('instagram.com')); assert(hostAllowed('www.tiktok.com'));
  assert(hostAllowed('pin.it')); assert(hostAllowed('youtu.be'));
});
check('allowlist blocks others, IPs, localhost, metadata', () => {
  assert(!hostAllowed('evil.com')); assert(!hostAllowed('127.0.0.1'));
  assert(!hostAllowed('169.254.169.254')); assert(!hostAllowed('localhost'));
  assert(!hostAllowed('metadata.google.internal')); assert(!hostAllowed('instagram.com.evil.com'));
});
check('validateUrl rejects bad scheme/credentials/unsupported', () => {
  assert(validateUrl('ftp://instagram.com/x').error);
  assert(validateUrl('https://user:pass@instagram.com/x').error);
  assert(validateUrl('https://example.com/x').error);
  assert(validateUrl('not a url').error);
  assert(!validateUrl('https://www.instagram.com/reel/abc/').error);
  assert(!validateUrl('https://www.pinterest.co.uk/pin/123/').error);
});
check('rate limit trips', () => {
  let last; for (let i = 0; i < 5; i++) last = rateLimit('test-key', 3, 60000);
  assert.strictEqual(last, false);
});
check('token injection replaces site tokens, strips GA/AdSense when unset', () => {
  const out = injectTokens('<title>__SITE_NAME__</title><!--GA-->x__GA_ID__<!--/GA--><!--ADSENSE-->y<!--/ADSENSE--> __SITE_URL__');
  assert(!out.includes('__SITE_NAME__')); assert(!out.includes('__GA_ID__'));
  assert(!out.includes('<!--GA-->')); assert(out.includes('https://www.downloader-world.com'));
});

server.listen(0, '127.0.0.1', async () => {
  const base = 'http://127.0.0.1:' + server.address().port;
  const get = async (p, opts) => { const r = await fetch(base + p, { redirect: 'manual', ...opts }); return { status: r.status, headers: r.headers, text: await r.text() }; };
  try {
    let r = await get('/api/health'); check('health 200', () => assert.strictEqual(r.status, 200));
    r = await get('/'); check('home 200, no placeholder, honest claims', () => {
      assert.strictEqual(r.status, 200); assert(!r.text.includes('__SITE_NAME__'));
      assert(r.text.includes('Downloader World')); assert(!/any link/i.test(r.text));
    });
    r = await get('/nope-not-real'); check('branded 404 true status', () => {
      assert.strictEqual(r.status, 404); assert(r.text.includes('Page not found'));
    });
    r = await get('/about.html'); check('legacy .html 301 to clean URL', () => {
      assert.strictEqual(r.status, 301); assert.strictEqual(r.headers.get('location'), '/about');
    });
    for (const p of ['/about','/contact','/privacy','/terms','/disclaimer','/dmca',
      '/instagram-downloader','/facebook-downloader','/tiktok-downloader',
      '/pinterest-downloader','/x-downloader','/reddit-downloader']) {
      r = await get(p); const s = r.status; check('page ' + p + ' 200', () => assert.strictEqual(s, 200));
    }
    r = await get('/sitemap.xml'); check('sitemap absolute URLs', () => {
      assert(r.text.includes('<loc>https://www.downloader-world.com/</loc>'));
      assert(r.text.includes('instagram-downloader')); assert(!r.text.includes('<loc>/'));
    });
    r = await get('/robots.txt'); check('robots absolute sitemap', () =>
      assert(r.text.includes('Sitemap: https://www.downloader-world.com/sitemap.xml')));
    r = await get('/../src/server.js'); check('traversal blocked', () => assert.strictEqual(r.status, 404));
    r = await get('/assets/styles.css'); check('security + cache headers', () => {
      assert.strictEqual(r.headers.get('x-content-type-options'), 'nosniff');
      assert(r.headers.get('content-security-policy').includes("frame-ancestors 'none'"));
      assert(r.headers.get('cache-control').includes('max-age=86400'));
    });
    let resp = await fetch(base + '/api/info', { method: 'POST', headers: {'Content-Type':'application/json'},
      body: JSON.stringify({ url: 'https://example.com/x' }) });
    check('api/info rejects unsupported host 400', () => assert.strictEqual(resp.status, 400));
    resp = await fetch(base + '/api/contact', { method: 'POST', headers: {'Content-Type':'application/json'},
      body: JSON.stringify({ name: 'A', email: 'a@b.co', message: 'hello there world' }) });
    check('api/contact not configured 501 (no fake success)', () => assert.strictEqual(resp.status, 501));
  } catch (e) { console.error('FAIL - http tests', e); process.exitCode = 1; }
  server.close();
  console.log(passed + ' checks passed');
});
