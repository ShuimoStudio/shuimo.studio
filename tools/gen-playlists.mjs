#!/usr/bin/env node
/* Generate playlists.js from the Playlist source folder (the new catalog).

   Per album folder:
     album.json  -> artist / album / optional tracks[{n,title}]
     MP3/*.mp3   -> files[] (numeric order) + dur[] via afinfo
     *.jpg       -> cover art -> assets/playlists/<id>.jpg
     README.md   -> desc (Album Description) + genre/moods (Style bullets)

   Usage: node tools/gen-playlists.mjs [Playlist-root]
   Default SRC is ./audio (the dev symlink into the Playlist folder). */

import { readFileSync, writeFileSync, readdirSync, existsSync, copyFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const SRC = process.argv[2] || join(ROOT, 'audio');
const OUT = join(ROOT, 'playlists.js');
const COVERS = join(ROOT, 'assets', 'playlists');

/* id overrides so existing entitlements/favorites keep working */
const ID_MAP = {
  'Trio One - Free': 'trio-one',
  'Trio Two': 'trio-two',
  'Trio Three': 'trio-three',
  'Trio Four': 'trio-four',
  'Trio Five': 'trio-five',
  'Chinese Zen Ambient': 'zen-ambient',
  'Bebop Live in NYC': 'bebop-nyc',
  'Shuimo Healing You': 'healing-you',
  'Shuimo Lo-fi Chill': 'lofi-chill',
  'Shuimo Lo-fi Hop': 'lofi-hop',
  'Shuimo Meditation': 'meditation',
  'Shuimo Midnight': 'midnight',
};
/* prices carried over from the previous catalog; new albums default $2.99 */
const PRICE = { 'trio-one': 0, 'trio-two': 0, 'zen-ambient': 4.99 };
const DEFAULT_PRICE = 2.99;

const slug = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const stripNum = (t) => String(t || '').replace(/^\s*\d+[\.\)]?\s+/, '').trim();
const titleFromFile = (f) =>
  decodeURIComponent(f.replace(/\.mp3$/i, ''))
    .replace(/^\d+[_\-\s]+/, '')
    .replace(/[_]+/g, ' ')
    .replace(/\s*\(\d+\)\s*$/, '')
    .trim();

function parseReadme(txt) {
  const out = { desc: '', genre: '', moods: [] };
  const descM = txt.match(/##\s*Album Description\s*\n+([\s\S]*?)(?=\n##|\n#|$)/);
  if (descM) out.desc = descM[1].split('\n\n')[0].replace(/\s+/g, ' ').trim();
  const styleM = txt.match(/##\s*Style\s*\n+([\s\S]*?)(?=\n##|\n#|$)/);
  if (styleM) {
    for (const line of styleM[1].split('\n')) {
      const g = line.match(/\*\*(?:Genre|Style|Genre \/ Style)[:：]\*\*\s*(.+)/i);
      const mo = line.match(/\*\*(?:Mood|Moods)[:：]\*\*\s*(.+)/i);
      if (g && !out.genre) out.genre = g[1].replace(/\*\*/g, '').trim();
      if (mo) out.moods = mo[1].split(/[,，、]/).map((s) => s.trim().toLowerCase()).filter(Boolean);
    }
  }
  return out;
}

function durationOf(file) {
  try {
    const s = execFileSync('afinfo', [file], { encoding: 'utf8' });
    const m = s.match(/estimated duration:\s*([\d.]+)/);
    if (!m) return '';
    const sec = Math.round(parseFloat(m[1]));
    return Math.floor(sec / 60) + ':' + String(sec % 60).padStart(2, '0');
  } catch { return ''; }
}

if (!existsSync(SRC)) { console.error('source dir not found: ' + SRC); process.exit(1); }
const playlists = [];

for (const d of readdirSync(SRC, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
  if (!d.isDirectory()) continue;
  const dir = join(SRC, d.name);
  const mp3dir = join(dir, 'MP3');
  if (!existsSync(mp3dir)) continue;
  const files = readdirSync(mp3dir).filter((f) => /\.mp3$/i.test(f))
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' }));
  if (!files.length) continue;

  let meta = {};
  try { meta = JSON.parse(readFileSync(join(dir, 'album.json'), 'utf8')); } catch {}
  const albumTitle = meta.album || d.name;
  const id = ID_MAP[d.name] || slug(albumTitle);

  let readme = { desc: '', genre: '', moods: [] };
  try { readme = parseReadme(readFileSync(join(dir, 'README.md'), 'utf8')); } catch {}

  /* titles: prefer album.json track list (ordered by n); fall back to filenames */
  const jt = Array.isArray(meta.tracks) && meta.tracks.length ? meta.tracks.slice().sort((a, b) => (a.n || 0) - (b.n || 0)) : null;
  const tracks = files.map((f, i) => {
    const t = jt && jt[i] && jt[i].title ? stripNum(jt[i].title) : titleFromFile(f);
    return t || titleFromFile(f);
  });
  if (jt && jt.length !== files.length)
    console.warn(`  ! ${d.name}: album.json has ${jt.length} titles vs ${files.length} mp3 files`);

  /* cover art */
  let coverFile = null;
  try {
    coverFile = readdirSync(dir).find((f) => /\.(jpe?g|png|webp)$/i.test(f) && !/^\.DS_Store$/i.test(f));
  } catch {}
  let cover = '';
  if (coverFile) {
    const dest = join(COVERS, id + '.jpg');
    try { copyFileSync(join(dir, coverFile), dest); cover = 'assets/playlists/' + id + '.jpg'; }
    catch { cover = 'assets/playlists/' + id + '.jpg'; }
  }

  const durs = files.map((f) => durationOf(join(mp3dir, f)));

  playlists.push({
    id,
    price: PRICE[id] !== undefined ? PRICE[id] : DEFAULT_PRICE,
    title: albumTitle,
    album: albumTitle,
    artist: meta.artist || 'Charlie Chow',
    genre: readme.genre || 'Instrumental',
    cover,
    count: files.length,
    tracks,
    audioDir: d.name + '/MP3',
    files,
    dur: durs,
    desc: readme.desc,
    moods: readme.moods,
  });
  console.log(`  ${id}: ${files.length} tracks, "${albumTitle}", genre="${readme.genre || '-'}"`);
}

const header = `/* Shuimo Studio playlist catalog — GENERATED by tools/gen-playlists.mjs
   from the Playlist source folder (album.json + MP3 + README + cover).
   files[] = audio filenames on the host (audioBase in site-config.js + audioDir + file).
   dur[] = track length shown in the index; desc/moods feed the detail page.
   Regenerate after re-organising the Playlist folder; do not hand-edit audio fields. */
window.SHUIMO_PLAYLISTS = `;

const bundles = `

/* Store bundles — a bundle id is "bundle-<slug>"; buying it grants every member tape. */
window.SHUIMO_BUNDLES = [
  {
    "id": "bundle-trio-collection",
    "title": "The Trio Collection",
    "artist": "Shuimo Studio",
    "cover": "assets/playlists/trio-five.jpg",
    "price": 6.99,
    "members": ["trio-three", "trio-four", "trio-five"],
    "desc": "All three paid Trio tapes — 60 tracks of late-night jazz. Own the set, save $3."
  }
];
`;

writeFileSync(OUT, header + JSON.stringify(playlists, null, 2) + ';\n' + bundles);
console.log(`\nwrote ${playlists.length} playlists -> playlists.js`);
