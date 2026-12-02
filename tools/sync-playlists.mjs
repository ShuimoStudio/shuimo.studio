#!/usr/bin/env node
/* Sync playlists.js audio fields from the Playlist source folder.

   The folder tree is the source of truth for what audio actually exists:
     <SRC>/<Album Folder>/MP3/*.mp3  (+ optional album.json metadata)

   For every SHUIMO_PLAYLISTS entry this script rewrites:
     - audioDir  -> "<folder>/MP3"  (the deployed path under audioBase)
     - files[]   -> sorted mp3 filenames in that folder
   and emits audio-manifest.json so pages can gate playback to what is
   really hosted (Cloudflare) instead of what the catalog claims.

   Usage: node tools/sync-playlists.mjs [path-to-Playlist-root]
   Default SRC is ./audio (the dev symlink into the Playlist folder). */

import { readFileSync, writeFileSync, readdirSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const SRC = process.argv[2] || join(ROOT, 'audio');
const PJS = join(ROOT, 'playlists.js');
const MANIFEST = join(ROOT, 'audio-manifest.json');

const norm = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '');

if (!existsSync(SRC)) { console.error('source dir not found: ' + SRC); process.exit(1); }

/* ---- scan source folders ---- */
const albums = [];
for (const d of readdirSync(SRC, { withFileTypes: true })) {
  if (!d.isDirectory()) continue;
  const mp3dir = join(SRC, d.name, 'MP3');
  if (!existsSync(mp3dir)) continue;
  const files = readdirSync(mp3dir)
    .filter((f) => /\.mp3$/i.test(f))
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' }));
  if (!files.length) continue;
  let album = d.name;
  try { album = JSON.parse(readFileSync(join(SRC, d.name, 'album.json'), 'utf8')).album || album; } catch {}
  albums.push({ dir: d.name, album, files });
}
console.log('source albums:', albums.map((a) => `${a.dir} (${a.files.length})`).join(', '));

/* ---- parse playlists.js ---- */
const src = readFileSync(PJS, 'utf8');
const assign = src.indexOf('window.SHUIMO_PLAYLISTS');
if (assign < 0) { console.error('cannot find SHUIMO_PLAYLISTS in playlists.js'); process.exit(1); }
const head = src.slice(0, assign);
const m = src.slice(assign).match(/window\.SHUIMO_PLAYLISTS\s*=\s*(\[[\s\S]*?\])\s*;/);
if (!m) { console.error('cannot parse SHUIMO_PLAYLISTS array'); process.exit(1); }
const playlists = JSON.parse(m[1]);
const tail = src.slice(assign + m[0].length);

/* ---- match + rewrite ---- */
const manifest = { generated: new Date().toISOString().slice(0, 10), albums: {} };
const unmatchedPl = [], usedDirs = new Set();
for (const p of playlists) {
  if (p.members) continue; // bundles carry no audio of their own
  const want = norm(p.album || p.title || p.id);
  const hit =
    albums.find((a) => norm(a.album) === want) ||
    albums.find((a) => norm(a.dir) === norm(String(p.audioDir || '').split('/')[0])) ||
    albums.find((a) => { const n = norm(a.album); return n && (n.startsWith(want) || want.startsWith(n)); });
  if (!hit) { unmatchedPl.push(`${p.id} (album="${p.album || p.title}")`); continue; }
  usedDirs.add(hit.dir);
  p.audioDir = hit.dir + '/MP3';
  p.files = hit.files.slice();
  manifest.albums[p.audioDir] = hit.files.slice();
  const nt = Array.isArray(p.tracks) ? p.tracks.length : 0;
  if (hit.files.length !== nt)
    console.warn(`  ! ${p.id}: ${hit.files.length} mp3 files vs ${nt} track titles — check ordering`);
}

writeFileSync(PJS, head + 'window.SHUIMO_PLAYLISTS = ' + JSON.stringify(playlists, null, 2) + ';\n' + tail);
writeFileSync(MANIFEST, JSON.stringify(manifest, null, 2) + '\n');

console.log('synced', Object.keys(manifest.albums).length, 'albums ->', 'audio-manifest.json');
if (unmatchedPl.length) console.log('playlists with no source folder:', unmatchedPl.join('; '));
const orphan = albums.filter((a) => !usedDirs.has(a.dir)).map((a) => `${a.dir} (${a.album}, ${a.files.length} mp3)`);
if (orphan.length) console.log('folders not in catalog (new albums?):', orphan.join('; '));
