'use strict';
// Theme: stored choice wins, otherwise follow the device.
(function () {
  var stored = null;
  try { stored = localStorage.getItem('dw-theme'); } catch (e) {}
  var prefersDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
  document.documentElement.dataset.theme = stored || (prefersDark ? 'dark' : 'light');
  var b = document.getElementById('theme-toggle');
  if (b) b.addEventListener('click', function () {
    var next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    document.documentElement.dataset.theme = next;
    try { localStorage.setItem('dw-theme', next); } catch (e) {}
  });
})();
// FAQ accordion
document.querySelectorAll('.faq-btn').forEach(function (btn) {
  btn.addEventListener('click', function () {
    var panel = document.getElementById(btn.getAttribute('aria-controls'));
    var open = btn.getAttribute('aria-expanded') === 'true';
    btn.setAttribute('aria-expanded', String(!open));
    if (panel) panel.hidden = open;
  });
});
// Pull a URL out of pasted share text, mirroring the server-side logic.
function extractUrl(text) {
  var t = String(text || '').trim();
  var m = t.match(/https?:\/\/[^\s<>"']+/i);
  if (m) return m[0].replace(/[)\].,!?;:'"]+$/, '');
  if (t && t.indexOf(' ') === -1 && /\.[a-z]{2,}/i.test(t)) return 'https://' + t.replace(/^\/+/, '');
  return t;
}
function formatDuration(sec) {
  if (!sec) return '';
  sec = Math.round(sec);
  var h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
  return (h ? h + 'h ' : '') + (m ? m + 'm ' : '') + s + 's';
}
// Downloader tool
(function () {
  var form = document.getElementById('tool-form');
  if (!form) return;
  var status = document.getElementById('tool-status'),
    result = document.getElementById('tool-result'),
    title = document.getElementById('media-title'),
    meta = document.getElementById('media-meta'),
    thumb = document.getElementById('media-thumb'),
    select = document.getElementById('format-select'),
    audio = document.getElementById('audio-only'),
    dl = document.getElementById('download-btn'),
    input = document.getElementById('url-input'),
    pasteBtn = document.getElementById('paste-btn'),
    fetchBtn = document.getElementById('fetch-btn');

  function setStatus(msg, kind, spinning) {
    status.innerHTML = '';
    if (spinning) {
      var sp = document.createElement('span');
      sp.className = 'spinner'; sp.setAttribute('aria-hidden', 'true');
      status.appendChild(sp);
    }
    status.appendChild(document.createTextNode(msg));
    status.className = 'show' + (kind ? ' ' + kind : '');
  }

  if (pasteBtn) pasteBtn.addEventListener('click', async function () {
    try {
      var text = await navigator.clipboard.readText();
      if (text) { input.value = extractUrl(text); input.focus(); setStatus('Link pasted. Now tap Fetch.', 'ok'); }
      else setStatus('Clipboard is empty. Copy a public link first, then paste.', 'error');
    } catch (e) {
      input.focus();
      setStatus('Paste is blocked by the browser here — long-press the box and choose Paste.', 'error');
    }
  });
  input.addEventListener('paste', function () {
    setTimeout(function () { input.value = extractUrl(input.value); }, 0);
  });
  audio.addEventListener('change', function () { select.disabled = audio.checked; });

  form.addEventListener('submit', async function (e) {
    e.preventDefault();
    var url = extractUrl(input.value);
    input.value = url;
    if (!url) { setStatus('Paste a public link first.', 'error'); input.focus(); return; }
    result.hidden = true;
    fetchBtn.disabled = true;
    setStatus('Reading that link… long videos can take up to a minute.', '', true);
    var controller = ('AbortController' in window) ? new AbortController() : null;
    var timer = controller ? setTimeout(function () { controller.abort(); }, 90000) : null;
    try {
      var r = await fetch('/api/info', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: url }),
        signal: controller ? controller.signal : undefined
      });
      var data = await r.json().catch(function () { return {}; });
      if (!r.ok) throw new Error(data.error || 'Something went wrong. Please try again.');
      title.textContent = data.title || 'Media';
      var bits = [data.platform, data.uploader, formatDuration(data.duration)].filter(Boolean);
      meta.textContent = bits.join(' · ');
      if (data.thumbnail) { thumb.src = data.thumbnail; thumb.hidden = false; } else thumb.hidden = true;
      select.innerHTML = '';
      var best = document.createElement('option');
      best.value = ''; best.textContent = 'Best available (fast, up to 720p)';
      select.appendChild(best);
      (data.formats || []).forEach(function (f) {
        var o = document.createElement('option');
        o.value = f.format_id;
        o.textContent = [
          (f.width && f.height) ? Math.min(f.width, f.height) + 'p' : (f.height ? f.height + 'p' : 'Video'),
          f.fps && f.fps > 30 ? Math.round(f.fps) + 'fps' : null,
          (f.ext || '').toUpperCase(),
          /^(avc|h264)/i.test(f.vcodec || '') ? 'H.264' : (/^(hev|h265|bytevc)/i.test(f.vcodec || '') ? 'H.265' : null),
          f.hasAudio ? 'with sound' : 'sound added',
          f.filesize ? '~' + Math.max(1, Math.round(f.filesize / 1048576)) + ' MB' : null
        ].filter(Boolean).join(' · ');
        select.appendChild(o);
      });
      audio.checked = false; select.disabled = false;
      result.hidden = false;
      setStatus('Found it. Choose a quality, then tap Download.', 'ok');
      result.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    } catch (err) {
      setStatus(err && err.name === 'AbortError'
        ? 'That took too long. Check your connection and try again.'
        : (err.message || 'Something went wrong.'), 'error');
    } finally {
      if (timer) clearTimeout(timer);
      fetchBtn.disabled = false;
    }
  });

  // Native form download: the browser saves the file itself, which is far
  // more reliable on mobile than fetching a large blob into page memory.
  dl.addEventListener('click', function () {
    var url = extractUrl(input.value);
    if (!url) { setStatus('Paste a public link first.', 'error'); return; }
    var f = document.createElement('form');
    f.method = 'POST'; f.action = '/api/download'; f.style.display = 'none';
    [['url', url], ['format_id', audio.checked ? '' : select.value],
     ['audioOnly', audio.checked ? 'true' : 'false']].forEach(function (pair) {
      var i = document.createElement('input');
      i.type = 'hidden'; i.name = pair[0]; i.value = pair[1];
      f.appendChild(i);
    });
    document.body.appendChild(f);
    setStatus('Preparing your file on the server… long or high-quality videos can take a few minutes. Your browser will save it when it is ready — keep this tab open.', '', true);
    f.submit();
    setTimeout(function () { f.remove(); }, 1000);
  });
})();
// Contact form
(function () {
  var form = document.getElementById('contact-form');
  if (!form) return;
  var status = document.getElementById('contact-status');
  form.addEventListener('submit', async function (e) {
    e.preventDefault();
    status.textContent = 'Sending…';
    var fd = new FormData(form);
    try {
      var r = await fetch('/api/contact', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: fd.get('name'), email: fd.get('email'), message: fd.get('message') })
      });
      var data = await r.json().catch(function () { return {}; });
      status.textContent = r.ok ? 'Thanks — your message was received.' : (data.error || 'Could not send.');
      if (r.ok) form.reset();
    } catch (err) { status.textContent = 'Could not send. Please try again.'; }
  });
})();
