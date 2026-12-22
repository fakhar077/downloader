'use strict';
process.env.PORT = '0';
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
// Stub extractor so info/download paths are tested end to end without network.
const stubPath = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'dw-stub-')), 'yt-dlp');
fs.writeFileSync(stubPath, `#!/usr/bin/env node
const fs = require('fs');
const args = process.argv.slice(2);
const url = args[args.length - 1];
if (args.includes('--version')) { console.log('2026.12.12'); process.exit(0); }
if (url.includes('blocked')) {
  console.error('ERROR: [youtube] x: Sign in to confirm you\\'re not a bot');
  process.exit(1);
}
if (args.includes('--dump-json')) {
  console.log(JSON.stringify({ title: 'Stub Video', duration: 95, uploader: 'Tester',
    thumbnail: 'https://example.com/t.jpg', formats: [
      { format_id: '18', ext: 'mp4', height: 360, vcodec: 'avc1', acodec: 'mp4a', filesize: 5000000 },
      { format_id: '136', ext: 'mp4', height: 720, vcodec: 'avc1', acodec: 'none', filesize: 20000000 },
      { format_id: '22', ext: 'mp4', height: 720, vcodec: 'avc1', acodec: 'mp4a', filesize: 25000000 },
      { format_id: '140', ext: 'm4a', vcodec: 'none', acodec: 'mp4a' }
    ] }));
  process.exit(0);
}
const oi = args.indexOf('-o');
if (oi >= 0) {
  const audio = args.includes('-x');
  fs.writeFileSync(args[oi + 1].replace('%(ext)s', audio ? 'mp3' : 'mp4'), Buffer.alloc(2048, 7));
  process.exit(0);
}
process.exit(1);
`, { mode: 0o755 });
process.env.YTDLP_PATH = stubPath;
const { server, validateUrl, hostAllowed, rateLimit, injectTokens, extractUrl, classifyError, curateFormats } = require('../src/server');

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
check('extractUrl pulls link out of share text / bare domain', () => {
  assert.strictEqual(extractUrl('Watch this https://youtu.be/abc123XYZ09?si=xyz please'),
    'https://youtu.be/abc123XYZ09?si=xyz');
  assert.strictEqual(extractUrl('www.tiktok.com/@a/video/123'), 'https://www.tiktok.com/@a/video/123');
});
check('validateUrl normalises youtu.be share + shorts links, strips tracking', () => {
  assert.strictEqual(validateUrl('https://youtu.be/aqz-KE-bpKQ?si=abc123').url,
    'https://www.youtube.com/watch?v=aqz-KE-bpKQ');
  assert.strictEqual(validateUrl('https://www.youtube.com/shorts/aqz-KE-bpKQ?feature=share').url,
    'https://www.youtube.com/watch?v=aqz-KE-bpKQ');
  assert.strictEqual(validateUrl('https://www.youtube.com/watch?v=aqz-KE-bpKQ&list=PLx&si=y').url,
    'https://www.youtube.com/watch?v=aqz-KE-bpKQ');
  assert(!validateUrl('https://vm.tiktok.com/ZMabc/').error);
  assert(!validateUrl('https://www.instagram.com/reel/abc/?igsh=xyz').error);
});
check('classifyError gives specific honest messages', () => {
  const bot = classifyError("ERROR: Sign in to confirm you're not a bot", 'www.youtube.com');
  assert.strictEqual(bot.category, 'platform-block');
  assert(bot.message.includes('YouTube is blocking'));
  assert.strictEqual(classifyError('ERROR: This video is private', 'www.instagram.com').category, 'unavailable');
  assert.strictEqual(classifyError('ERROR: Requested format is not available', 'x.com').category, 'no-format');
});
check('curateFormats dedupes heights and prefers sound', () => {
  const out = curateFormats([
    { format_id: '136', ext: 'mp4', height: 720, vcodec: 'avc1', acodec: 'none' },
    { format_id: '22', ext: 'mp4', height: 720, vcodec: 'avc1', acodec: 'mp4a' },
    { format_id: '18', ext: 'mp4', height: 360, vcodec: 'avc1', acodec: 'mp4a' },
    { format_id: '140', ext: 'm4a', vcodec: 'none', acodec: 'mp4a' }
  ]);
  assert.strictEqual(out.length, 2);
  assert.strictEqual(out[0].format_id, '22');
  assert.strictEqual(out[0].hasAudio, true);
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
    resp = await fetch(base + '/api/info', { method: 'POST', headers: {'Content-Type':'application/json'},
      body: JSON.stringify({ url: 'https://youtu.be/aqz-KE-bpKQ?si=share123' }) });
    const info = await resp.json();
    check('api/info youtu.be share link works, formats curated', () => {
      assert.strictEqual(resp.status, 200);
      assert.strictEqual(info.title, 'Stub Video');
      assert.strictEqual(info.formats.length, 2);
      assert.strictEqual(info.formats[0].height, 720);
    });
    resp = await fetch(base + '/api/info', { method: 'POST', headers: {'Content-Type':'application/json'},
      body: JSON.stringify({ url: 'https://www.youtube.com/watch?v=blocked1234' }) });
    const blocked = await resp.json();
    check('api/info platform block gives specific error', () => {
      assert.strictEqual(resp.status, 502);
      assert.strictEqual(blocked.category, 'platform-block');
      assert(blocked.error.includes('YouTube is blocking'));
    });
    resp = await fetch(base + '/api/download', { method: 'POST',
      headers: {'Content-Type':'application/x-www-form-urlencoded'},
      body: new URLSearchParams({ url: 'https://youtu.be/aqz-KE-bpKQ?si=x', format_id: '22', audioOnly: 'false' }) });
    const dlBuf = Buffer.from(await resp.arrayBuffer());
    check('api/download form post returns attachment file', () => {
      assert.strictEqual(resp.status, 200);
      assert(resp.headers.get('content-disposition').includes('attachment'));
      assert.strictEqual(dlBuf.length, 2048);
    });
    resp = await fetch(base + '/api/download', { method: 'POST',
      headers: {'Content-Type':'application/x-www-form-urlencoded'},
      body: new URLSearchParams({ url: 'https://www.youtube.com/watch?v=blocked1234' }) });
    const errHtml = await resp.text();
    check('api/download form error is branded HTML, not raw JSON', () => {
      assert.strictEqual(resp.status, 502);
      assert(errHtml.includes('That download did not work'));
      assert(errHtml.includes('YouTube is blocking'));
    });
  } catch (e) { console.error('FAIL - http tests', e); process.exitCode = 1; }
  server.close();
  console.log(passed + ' checks passed');
});
