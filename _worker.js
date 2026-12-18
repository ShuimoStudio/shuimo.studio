// Shuimo Studio Pages security-fix worker (advanced mode).
// Interim origin: previous production deployment (rollback target). Assets are
// proxied from there until a full-source redeploy from the owner's Mac
// (with the /audio library) replaces this worker with plain Functions.
const OLD = 'https://7755e81b.shuimo-studio.pages.dev';
const BROWSER_UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36';
const GATE = {"FREE_DIRS":["trio one - free","trio two"],"PREVIEW":{"bebop live in nyc":["01_Bird_at_Mintons.mp3","02_Dizzy_at_the_Deuces.mp3","03_Monks_Table_3_AM.mp3"],"chinese zen ambient":["01_Grandma_Says.mp3","02_The_Church_Beside_the_Temple.mp3","03_When_I_Look_Beyond_the_Forbidden_City.mp3"],"shuimo healing you":["01_Dawn_Unspoken.mp3","02_The_Sea_Remembers_Morning.mp3","03_A_Feeling_Without_a_Name.mp3"],"shuimo lo-fi chill":["001_Moonlight_Velvet_After_Rain.mp3","002_Her_Perfume_in_the_Moonlight.mp3","003_Cold_Eyes_Warm_Glow.mp3"],"shuimo lo-fi hop":["01_Velvet_Raindrops.mp3","02_Cozy_Window_Echoes.mp3","03_Soft_Whispering_Rain.mp3"],"shuimo meditation":["01_Hollow_Aurora.mp3","02_Celestial_Bloom.mp3","03_Celestial_Rest_Drift.mp3"],"shuimo midnight":["01_Mossy_Window.mp3","02_Mossy_Sill.mp3","03_Felt_Piano_Window.mp3"],"trio five":["01_Be_A_Man.mp3","02_Don't_Forget.mp3","03_Fast_Food.mp3"],"trio four":["01_Cringe_Moment.mp3","02_Don't_Know_How_to_Say_It.mp3","03_Drunk_Is_Drunk.mp3"],"trio three":["01_A_Girl_From_Afar.mp3","02_A_Mother's_Love.mp3","03_A_Wink_and_a_Whisper.mp3"]},"PID2DIR":{"bebop-nyc":"bebop live in nyc","zen-ambient":"chinese zen ambient","healing-you":"shuimo healing you","lofi-chill":"shuimo lo-fi chill","lofi-hop":"shuimo lo-fi hop","meditation":"shuimo meditation","midnight":"shuimo midnight","trio-five":"trio five","trio-four":"trio four","trio-one":"trio one - free","trio-three":"trio three","trio-two":"trio two"}};
const COOKIE = 'shuimo_own';
const YEAR_S = 365 * 24 * 3600;
const PROBE_PATH = /\/(wp-admin|wp-login|wp-content|wp-includes|wordpress|xmlrpc\.php|phpmyadmin|pma|\.env|\.git|\.aws|\.svn|\.hg|\.DS_Store|vendor\/|cgi-bin|boaform|hudson|solr\/|actuator|server-status|HNAP1|sdk\/|console\/|manager\/html|jmx-console)/i;
const PROBE_EXT = /\.(php[0-9]?|phtml|asp|aspx|jsp|cgi|pl|py|sh|sql|bak|old|orig|swp|yml|yaml)$/i;
// Relaxed vs deployed middleware: generic clients (curl/wget/python-requests/
// go-http-client/java/libwww/httpclient/httping) removed; scanners stay blocked.
const BAD_UA = /sqlmap|nikto|nmap|masscan|zgrab|gobuster|dirbuster|wfuzz|ffuf|nuclei|hydra|metasploit|wpscan|acunetix|nessus|openvas|burp|havij|scrapy|zmap|rustscan/i;
// busic.html's fit script injects this centering CSS at runtime via a
// dynamically created <style> element, which the hash-based CSP blocks
// (worker only hashes static HTML). Inject the identical rules statically
// for busic documents so buildCSP hashes them, and allow the runtime
// element's hash as a fallback. Card layout stays as designed.
const BUSIC_FIT_CSS = 'html,body{height:100%;overflow:hidden}body{display:block;min-height:0}.stage{position:absolute;left:50%;top:50%;transform-origin:center center}';
const BUSIC_FIT_HASH = "'sha256-tZtXF4vMXkEKkrRnrSca58pmuUq2d922OBF82Tq6OdY='";
const CSP_TAIL = "img-src 'self' data: blob: https://i.scdn.co https://*.spotify.com https://*.scdn.co https://*.googleusercontent.com; media-src 'self' blob: data:; font-src 'self' data:; connect-src 'self' https://accounts.google.com https://oauth2.googleapis.com https://*.googleapis.com https://cloudflareinsights.com; frame-src 'self' https://open.spotify.com https://music.163.com https://accounts.google.com; worker-src 'self' blob:; manifest-src 'self'; base-uri 'self'; form-action 'self'; object-src 'none'; frame-ancestors 'self'";
const CORS_ALLOW_HOSTS = ['www.shuimo.studio', 'shuimo.studio', 'shuimo-studio.pages.dev'];

async function hmacHex(secret, msg) {
  const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', k, new TextEncoder().encode(msg));
  return [...new Uint8Array(sig)].map(b => b.toString(16).padStart(2, '0')).join('');
}
function b64u(s) { return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); }
function unb64u(s) { s = s.replace(/-/g, '+').replace(/_/g, '/'); while (s.length % 4) s += '='; return atob(s); }

async function readOwn(request, secret) {
  const hdr = request.headers.get('cookie') || '';
  const m = hdr.match(new RegExp('(?:^|;\\s*)' + COOKIE + '=([^;]+)'));
  if (!m) return {};
  try {
    const v = decodeURIComponent(m[1]);
    const i = v.lastIndexOf('.');
    const body = v.slice(0, i), sig = v.slice(i + 1);
    if ((await hmacHex(secret, body)) !== sig) return {};
    return JSON.parse(atob(body.replace(/-/g, '+').replace(/_/g, '/')));
  } catch (e) { return {}; }
}
async function ownedDirs(request, secret) {
  const hdr = request.headers.get('cookie') || '';
  const m = hdr.match(new RegExp('(?:^|;\\s*)' + COOKIE + '=([^;]+)'));
  if (!m) return null;
  const v = decodeURIComponent(m[1]);
  const i = v.lastIndexOf('.');
  if (i < 0) return null;
  const body = v.slice(0, i), sig = v.slice(i + 1);
  if ((await hmacHex(secret, body)) !== sig) return null;
  try { return JSON.parse(unb64u(body)); } catch (e) { return null; }
}

async function sha256hash(s) {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  const bytes = new Uint8Array(d);
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return "'sha256-" + btoa(bin) + "'";
}
async function buildCSP(html, extraStyleHashes) {
  const uniq = (arr) => [...new Set(arr)];
  const scriptBodies = uniq([...html.matchAll(/<script(?![^>]*\bsrc\s*=)[^>]*>([\s\S]*?)<\/script>/gi)].map(m => m[1]));
  const styleBodies = uniq([...html.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/gi)].map(m => m[1]));
  const attrVals = uniq([...html.matchAll(/\sstyle="([^"]*)"/gi)].map(m => m[1]));
  const sh = [];
  for (const b of scriptBodies) sh.push(await sha256hash(b));
  const th = [];
  for (const b of styleBodies) th.push(await sha256hash(b));
  const ah = [];
  for (const b of attrVals) ah.push(await sha256hash(b));
  if (extraStyleHashes) for (const h of extraStyleHashes) th.push(h);
  return "default-src 'self'; script-src 'self'" + (sh.length ? ' ' + sh.join(' ') : '') +
    " https://accounts.google.com https://static.cloudflareinsights.com; style-src 'self' 'unsafe-hashes'" +
    (th.length ? ' ' + th.join(' ') : '') + (ah.length ? ' ' + ah.join(' ') : '') + '; ' + CSP_TAIL;
}

function transformIndex(html) {
  html = html.replace('<link rel="preload" as="audio" href="/audio/Chinese%20Zen%20Ambient/MP3/01_Grandma_Says.mp3" type="audio/mpeg" />', '');
  html = html.replaceAll('"eagerness":"immediate"', '"eagerness":"moderate"');
  html = html.replace('preload="auto"', 'preload="metadata"');
  html = html.replace("a.preload = 'auto';", "a.preload = 'metadata';");
  html = html.replace('<p>The installer packages are unsigned and the app is ad-hoc signed (no Apple Developer certificate yet). If macOS blocks the app, right-click <strong>Ink Bot Lite</strong> in Applications → <strong>Open</strong> → <strong>Open</strong>. As a fallback, run <code>xattr -dr com.apple.quarantine "/Applications/Ink Bot Lite.app"</code> in Terminal.</p>',
    '<p>The installer packages are unsigned and the app is ad-hoc signed (no Apple Developer certificate yet). Before opening, verify the download: compare the SHA256 from <code>shasum -a 256</code> in Terminal with <code>SHA256SUMS.txt</code> on the GitHub release page — if they do not match, delete the file and do not open it. If macOS still blocks the app, right-click <strong>Ink Bot Lite</strong> in Applications → <strong>Open</strong> → <strong>Open</strong>. Only then, as a last resort, run <code>xattr -dr com.apple.quarantine "/Applications/Ink Bot Lite.app"</code>.</p>');
  return html;
}
function fixPlaylistFit(html) {
  // Playlist slot must be the homepage player box (min(322px, 86vw), aspect
  // 1/2) moved as-is. The original tall-ratio sizing enlarged the player in
  // the Playlist panel and cropped its sides.
  html = html.split('        var ratio = Math.max(.2, (bw - 12) / bh);\n        var h = Math.max(1, Math.min(innerHeight - 112, Math.floor((vw - right - 20) / ratio)));\n        var w = Math.round(h * ratio);').join('        /* Same player box as the homepage .live-device (min(322px, 86vw), aspect 1/2), moved as-is. */\n        var w = Math.max(1, Math.min(322, Math.floor(vw * 0.86), Math.floor(vw - right - 20)));\n        var h = Math.max(1, Math.min(w * 2, innerHeight - 112));\n        w = Math.max(1, Math.floor(h / 2));');
  // PULL tab: sew it to the bot body's left waist. The panel is now the
  // homepage box; the body inside is centred at (bw-12)*s wide, so the tab
  // (left:0 of the panel) floated a panel-margin away from the body. Offsetting
  // by that margin restores the sewn look. On narrow screens when closed the
  // panel parks offscreen, so PULL stays the visible edge strip there.
  html = html.split('      left: 0;\n      top: 50%;').join('      left: var(--pull-left, 0px);\n      top: 50%;');
  html = html.split('transition: filter .2s, color .2s;').join('transition: filter .2s, color .2s, left .36s ease-out;');
  html = html.split('.panel-tab:hover { color: #f0f0f0; filter: brightness(1.12); }').join('.panel-tab:hover { color: #f0f0f0; filter: brightness(1.12); }\n    @media (max-width: 960px) { .pl-shell:not(.right-on) .panel-tab { left: 0; } }');
  html = html.split("shell.style.setProperty('--panel-right', right + 'px');").join("shell.style.setProperty('--panel-right', right + 'px');\n        var sFit = Math.min(h / bh, w / bw);\n        var pullLeft = Math.max(0, (w - (bw - 12) * sFit) / 2);\n        shell.style.setProperty('--pull-left', pullLeft.toFixed(1) + 'px');");
  return html;
}
function transformPlaylist(html) {
  html = html.replaceAll('"eagerness":"immediate"', '"eagerness":"moderate"');
  html = html.replace(',"/audio/Chinese%20Zen%20Ambient/MP3/01_Grandma_Says.mp3"', '');
  return fixPlaylistFit(html);
}

async function proxyFetch(request, suffix, forcedMethod) {
  const h = new Headers();
  for (const name of ['cookie', 'range', 'if-none-match', 'if-modified-since', 'accept-language']) {
    const v = request.headers.get(name);
    if (v) h.set(name, v);
  }
  h.set('user-agent', BROWSER_UA);
  const method = forcedMethod || request.method;
  const init = { method: method, headers: h, redirect: 'manual' };
  if (method !== 'GET' && method !== 'HEAD') init.body = await request.arrayBuffer();
  return fetch(OLD + suffix, init);
}

function corsOrigin(request) {
  const o = request.headers.get('origin');
  if (!o) return null;
  try {
    const u = new URL(o);
    if (CORS_ALLOW_HOSTS.includes(u.hostname)) return o;
    if (u.hostname.endsWith('.shuimo-studio.pages.dev')) return o;
    if (u.hostname.endsWith('.shuimo.studio')) return o;
  } catch (e) {}
  return null;
}

function cacheRule(path, status, audioCat) {
  if (status !== 200 && status !== 206) return null;
  if (path.startsWith('/audio/')) {
    if (audioCat === 'owned') return 'private, max-age=604800';
    return 'public, max-age=604800, stale-while-revalidate=86400';
  }
  if (/\.(js|css)(\?.*)?$/.test(path) || path.includes('.js?') || path.includes('.css?')) return 'public, max-age=300, stale-while-revalidate=86400';
  if (path.startsWith('/assets/')) return 'public, max-age=86400, stale-while-revalidate=604800';
  if (path === '/' || path.endsWith('.html') || !path.includes('.')) return 'public, max-age=0, must-revalidate';
  return 'public, max-age=3600, stale-while-revalidate=86400';
}

function applyHeaders(request, headers, path, status, audioCat, csp) {
  headers.delete('access-control-allow-origin');
  headers.delete('access-control-allow-methods');
  headers.delete('access-control-allow-headers');
  headers.delete('content-security-policy');
  headers.set('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  headers.set('X-Frame-Options', 'SAMEORIGIN');
  headers.set('X-Content-Type-Options', 'nosniff');
  headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
  headers.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  if (csp) headers.set('Content-Security-Policy', csp);
  const cr = cacheRule(path, status, audioCat);
  if (cr) headers.set('Cache-Control', cr);
  if (path.startsWith('/audio/')) {
    const o = corsOrigin(request);
    if (o) {
      headers.set('Access-Control-Allow-Origin', o);
      headers.set('Access-Control-Allow-Methods', 'GET, HEAD, OPTIONS');
      headers.append('Vary', 'Origin');
    }
  }
  return headers;
}

function textResponse(request, path, body, status, type) {
  const h = applyHeaders(request, new Headers({ 'content-type': type || 'text/plain; charset=utf-8' }), path, status, null, null);
  return new Response(body, { status: status, headers: h });
}
function jsonResponse(request, path, obj, status) {
  const h = applyHeaders(request, new Headers({ 'content-type': 'application/json' }), path, status, null, null);
  return new Response(JSON.stringify(obj), { status: status, headers: h });
}

async function notFoundPage(request) {
  const r = await proxyFetch(new Request(request.url, { method: 'GET', headers: request.headers }), '/404');
  const html = await r.text();
  const csp = await buildCSP(html);
  const h = applyHeaders(request, new Headers(r.headers), '/404', 404, null, csp);
  h.delete('content-length');
  h.delete('location');
  return new Response(request.method === 'HEAD' ? null : html, { status: 404, headers: h });
}

async function entitlePost(request, env) {
  const path = '/api/entitle';
  const secret = env.AUDIO_GATE_SECRET;
  if (!secret) return jsonResponse(request, path, { error: 'gate not configured' }, 503);
  const code = (await request.text()).trim();
  const m = /^SZ1-([A-Z0-9-]+)-([A-Z0-9]{8})$/i.exec(code);
  if (!m) return jsonResponse(request, path, { error: 'bad code' }, 403);
  const pid = m[1].toLowerCase();
  const dir = GATE.PID2DIR[pid];
  if (!dir) return jsonResponse(request, path, { error: 'unknown tape' }, 404);
  const want = (await hmacHex(secret, 'issue|' + pid)).slice(0, 8).toUpperCase();
  if (want !== m[2].toUpperCase()) return jsonResponse(request, path, { error: 'bad signature' }, 403);
  const own = await readOwn(request, secret);
  own[dir] = Date.now() + YEAR_S * 1000;
  const body = b64u(JSON.stringify(own));
  const sig = await hmacHex(secret, body);
  const cookie = COOKIE + '=' + encodeURIComponent(body + '.' + sig) + '; Path=/; Max-Age=' + YEAR_S + '; SameSite=Lax; Secure';
  const h = applyHeaders(request, new Headers({ 'content-type': 'application/json' }), path, 200, null, null);
  h.set('set-cookie', cookie);
  return new Response(JSON.stringify({ ok: true, pid: pid }), { headers: h });
}

async function audioGate(request, env, path) {
  const secret = env.AUDIO_GATE_SECRET;
  if (!secret) return 'open';
  let rel = path.replace(/^\/audio\//, '');
  try { rel = decodeURIComponent(rel); } catch (e) {}
  const seg = rel.split('/');
  const dir = (seg[0] || '').toLowerCase();
  const file = seg[seg.length - 1];
  if (GATE.FREE_DIRS.includes(dir)) return 'free';
  if ((GATE.PREVIEW[dir] || []).includes(file)) return 'preview';
  const own = await ownedDirs(request, secret);
  if (own && own[dir] && own[dir] > Date.now()) return 'owned';
  return 'locked';
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const path = url.pathname;
    // Exact production pages.dev host: send documents to www. Preview
    // sub-hosts (<id>.pages.dev, <branch>.pages.dev) are unaffected.
    if (url.hostname === 'shuimo-studio.pages.dev' && request.method === 'GET') {
      const accept = request.headers.get('accept') || '';
      if (accept.includes('text/html') && !path.startsWith('/api/') && !path.startsWith('/audio/')) {
        const loc = 'https://www.shuimo.studio' + path + url.search;
        const h = applyHeaders(request, new Headers({ location: loc }), path, 301, null, null);
        return new Response(null, { status: 301, headers: h });
      }
    }
    if (PROBE_PATH.test(path) || PROBE_EXT.test(path)) return textResponse(request, path, 'Not Found', 404);
    const ua = request.headers.get('user-agent') || '';
    const isApi = path.startsWith('/api/') || path.startsWith('/audio/');
    if (!isApi && ua && BAD_UA.test(ua)) return textResponse(request, path, 'Forbidden', 403);
    if (!isApi && !ua && (path === '/' || path.endsWith('.html') || !path.includes('.'))) return textResponse(request, path, 'Forbidden', 403);

    if (path === '/favicon.ico') {
      const r = await proxyFetch(request, '/assets/favicon.png');
      const h = applyHeaders(request, new Headers(r.headers), '/assets/favicon.png', r.status, null, null);
      h.set('content-type', 'image/png');
      h.set('Cache-Control', 'public, max-age=86400, stale-while-revalidate=604800');
      return new Response(r.body, { status: r.status, headers: h });
    }
    if (path === '/manifest.json') {
      return jsonResponse(request, path, { name: 'Shuimo Studio', short_name: 'Shuimo', start_url: '/', display: 'browser', icons: [{ src: '/assets/favicon.png', type: 'image/png' }] }, 200);
    }
    if (path === '/security.txt' || path === '/.well-known/security.txt') {
      return textResponse(request, path, 'Contact: https://www.shuimo.studio/help\nExpires: 2027-12-31T23:59:59Z\n', 200);
    }
    if (path === '/api/issue') return jsonResponse(request, path, { error: 'forbidden' }, 403);
    if (path === '/api/entitle') {
      if (request.method === 'POST') return entitlePost(request, env);
      return notFoundPage(request);
    }
    if (path.startsWith('/audio/')) {
      if (request.method === 'OPTIONS') {
        const o = corsOrigin(request);
        const h = applyHeaders(request, new Headers(), path, 204, 'preview', null);
        if (o) {
          h.set('Access-Control-Allow-Origin', o);
          h.set('Access-Control-Allow-Methods', 'GET, HEAD, OPTIONS');
          const acrh = request.headers.get('access-control-request-headers');
          if (acrh) h.set('Access-Control-Allow-Headers', acrh);
          h.append('Vary', 'Origin');
        }
        return new Response(null, { status: 204, headers: h });
      }
      const cat = await audioGate(request, env, path);
      if (cat === 'locked') return textResponse(request, path, 'This tape is locked — unlock it from the Playlists page.', 403);
      const r = await proxyFetch(request, path + url.search);
      const rangeH = request.headers.get('range');
      if (request.method === 'GET' && r.status === 200 && rangeH && !rangeH.includes(',')) {
        const m = /^bytes=(\d*)-(\d*)$/.exec(rangeH.trim());
        if (m && (m[1] !== '' || m[2] !== '')) {
          const buf = new Uint8Array(await r.arrayBuffer());
          const total = buf.length;
          let sIdx, eIdx;
          if (m[1] === '') { const n = parseInt(m[2], 10); sIdx = Math.max(0, total - n); eIdx = total - 1; }
          else { sIdx = parseInt(m[1], 10); eIdx = m[2] === '' ? total - 1 : Math.min(parseInt(m[2], 10), total - 1); }
          if (sIdx >= total || sIdx > eIdx) {
            const h416 = applyHeaders(request, new Headers(), path, 416, cat, null);
            h416.set('Content-Range', 'bytes */' + total);
            h416.set('Accept-Ranges', 'bytes');
            return new Response(null, { status: 416, headers: h416 });
          }
          const part = buf.subarray(sIdx, eIdx + 1);
          const h = applyHeaders(request, new Headers(r.headers), path, 206, cat, null);
          h.set('Content-Range', 'bytes ' + sIdx + '-' + eIdx + '/' + total);
          h.set('Content-Length', String(part.length));
          h.set('Accept-Ranges', 'bytes');
          return new Response(part, { status: 206, headers: h });
        }
      }
      const h = applyHeaders(request, new Headers(r.headers), path, r.status, cat, null);
      return new Response(r.body, { status: r.status, headers: h });
    }

    const isHead = request.method === 'HEAD';
    const docLike = path === '/' || path.endsWith('.html') || path.endsWith('/') || !path.includes('.');
    const r = await proxyFetch(request, path + url.search, (isHead && docLike) ? 'GET' : undefined);
    const ct = r.headers.get('content-type') || '';
    if (r.status === 200 && ct.includes('text/html') && (path === '/' || path === '/playlist')) {
      let html = await r.text();
      html = path === '/' ? transformIndex(html) : transformPlaylist(html);
      const csp = await buildCSP(html);
      const h = applyHeaders(request, new Headers(r.headers), path, 200, null, csp);
      h.delete('content-length');
      return new Response(isHead ? null : html, { status: 200, headers: h });
    }
    if (r.status === 200 && ct.includes('text/html')) {
      let html = await r.text();
      let extraStyleHashes = null;
      if (/^\/app\/busic(\.html)?\/?$/.test(path)) {
        html = html.replace(/<\/head>/i, '<style>' + BUSIC_FIT_CSS + '</style></head>');
        extraStyleHashes = [BUSIC_FIT_HASH];
      }
      if (path === '/playlist.html') html = fixPlaylistFit(html);
      if (/^\/app(\/index\.html)?\/?$/.test(path)) {
        html = html.split('app.js?v=18').join('app.js?v=20');
        html = html.split('style.css?v=10').join('style.css?v=11');
      }
      const csp = await buildCSP(html, extraStyleHashes);
      const h = applyHeaders(request, new Headers(r.headers), path, 200, null, csp);
      h.delete('content-length');
      return new Response(isHead ? null : html, { status: 200, headers: h });
    }
    if (r.status === 200 && (path === '/app/app.js' || path === '/app/style.css')) {
      // Same player as the homepage, moved as-is: always apply the width cap
      // in fit() (no host-playlist exemption) and give the host screen/body
      // the homepage margins/border so the design width matches exactly.
      const gr = await proxyFetch(request, path + url.search, 'GET');
      let text = await gr.text();
      if (path === '/app/app.js') {
        text = text.split('  if (!document.documentElement.classList.contains("host-playlist")) {\n    const availW = Math.max(160, innerWidth);\n    s = Math.min(s, availW / design.w);\n  }').join('  const availW = Math.max(160, innerWidth);\n  s = Math.min(s, availW / design.w);');
        text = text.split("  if (name === \"music\") { openMusic(); focusMusic(); }").join("  const prevTab = tab;\n  tab = name;\n  if (name === \"music\") { openMusic(); focusMusic(); }");
        text = text.split("if (name === tab) return;\n  const from = $(\"page-\" + tab), to = $(\"page-\" + name);\n  tab = name;\n").join("if (name === prevTab) return;\n  const from = $(\"page-\" + prevTab), to = $(\"page-\" + name);\n");
      } else {
        text = text.split('.host-playlist .screen { background: transparent; box-shadow: none; margin: 0 10px; }').join('.host-playlist .screen { background: transparent; box-shadow: none; margin: 0 18px; }');
        text = text.split('border: 0;\n  border-radius: 30px;').join('border: 3px solid transparent;\n  border-radius: 30px;');
      }
      const h = applyHeaders(request, new Headers(gr.headers), path, 200, null, null);
      h.delete('content-length');
      return new Response(isHead ? null : text, { status: 200, headers: h });
    }
    const h = applyHeaders(request, new Headers(r.headers), path, r.status, null, null);
    return new Response(r.body, { status: r.status, headers: h });
  }
};
