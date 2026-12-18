import { GATE } from '../gate-data.js';
import { hmacHex, unb64u } from '../lib.js';

const COOKIE = 'shuimo_own';
const YEAR = 365 * 24 * 3600 * 1000;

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

export async function onRequest(context) {
  const { request, env } = context;
  const secret = env.AUDIO_GATE_SECRET;
  if (!secret) return context.next();
  const rel = decodeURIComponent(new URL(request.url).pathname.replace(/^\/audio\//, ''));
  const seg = rel.split('/');
  const dir = (seg[0] || '').toLowerCase();
  const file = seg[seg.length - 1];
  if (GATE.FREE_DIRS.includes(dir)) return context.next();
  if ((GATE.PREVIEW[dir] || []).includes(file)) return context.next();
  const own = await ownedDirs(request, secret);
  if (own && own[dir] && own[dir] > Date.now()) return context.next();
  return new Response('This tape is locked — unlock it from the Playlists page.', { status: 403 });
}
