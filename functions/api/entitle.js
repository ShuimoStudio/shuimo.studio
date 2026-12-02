import { GATE } from '../gate-data.js';
import { hmacHex, b64u } from '../lib.js';

const COOKIE = 'shuimo_own';
const YEAR_S = 365 * 24 * 3600;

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

export async function onRequestPost(context) {
  const { request, env } = context;
  const secret = env.AUDIO_GATE_SECRET;
  if (!secret) return Response.json({ error: 'gate not configured' }, { status: 503 });
  const code = (await request.text()).trim();
  const m = /^SZ1-([A-Z0-9-]+)-([A-Z0-9]{8})$/i.exec(code);
  if (!m) return Response.json({ error: 'bad code' }, { status: 403 });
  const pid = m[1].toLowerCase();
  const dir = GATE.PID2DIR[pid];
  if (!dir) return Response.json({ error: 'unknown tape' }, { status: 404 });
  const want = (await hmacHex(secret, 'issue|' + pid)).slice(0, 8).toUpperCase();
  if (want !== m[2].toUpperCase()) return Response.json({ error: 'bad signature' }, { status: 403 });
  const own = await readOwn(request, secret);
  own[dir] = Date.now() + YEAR_S * 1000;
  const body = b64u(JSON.stringify(own));
  const sig = await hmacHex(secret, body);
  const cookie = COOKIE + '=' + encodeURIComponent(body + '.' + sig) +
    '; Path=/; Max-Age=' + YEAR_S + '; SameSite=Lax; Secure';
  return new Response(JSON.stringify({ ok: true, pid: pid }), {
    headers: { 'content-type': 'application/json', 'set-cookie': cookie },
  });
}
