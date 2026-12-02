import { GATE } from '../gate-data.js';
import { hmacHex } from '../lib.js';

export async function onRequestGet(context) {
  const secret = context.env.AUDIO_GATE_SECRET;
  if (!secret) return Response.json({ error: 'gate not configured' }, { status: 503 });
  const pid = String(new URL(context.request.url).searchParams.get('pid') || '').toLowerCase();
  if (!GATE.PID2DIR[pid]) return Response.json({ error: 'unknown tape' }, { status: 404 });
  const sig = (await hmacHex(secret, 'issue|' + pid)).slice(0, 8).toUpperCase();
  return Response.json({ code: 'SZ1-' + pid.toUpperCase() + '-' + sig });
}
