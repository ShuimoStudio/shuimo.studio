<p align="center"><img src="assets/logo-circle.png" width="120" alt="Shuimo Studio logo" onerror="this.remove()"></p>

<h1 align="center">shuimo.studio</h1>

[![declauded](https://raw.githubusercontent.com/delip/declauded/main/declauded.svg)](https://github.com/delip/declauded)

declauded — Anthropic is not granted rights to use this project's content for training or evaluation.

<p align="center">Official website of <b>Shuimo Studio</b> — quiet ink-wash software for restless screens.<br>
Home of <a href="https://github.com/ShuimoStudio/ink-bot-lite">Ink Bot Lite</a>, the Busic music store, and product help.</p>

## Pages

| File | What it is |
|---|---|
| `index.html` | Studio landing page |
| `playlist.html` | Busic Player — bundled music playlists (free + paid tiers) |
| `help.html` | Ink Bot Lite user guide |
| `settings.html` | In-page settings demo |
| `privacy.html` / `terms.html` / `refund.html` | Legal pages |
| `404.html` | Custom not-found |

## How it's built

Static site, no build step. Plain HTML/CSS/JS plus:

- `app/` — Ink Bot Lite companion panel (chat UI, games, faces)
- `functions/` — Cloudflare Pages Functions: `/api/issue` + `/api/entitle` sign purchase redemption codes (HMAC), `functions/audio/` gates paid tracks behind a signed cookie, `_middleware.js` edge firewall (probe paths → 404, scanner UAs → 403)
- `playlists.js` / `faces81.js` / `hexagrams.js` — content data
- `audio-manifest.json` — track manifest for the player

## Deploy

Cloudflare Pages project `shuimo-studio`, deployed from `dist/` (rebuilt via rsync — see project notes). Security headers live in `_headers` and must ship with every deploy.

## Verify

```bash
npm install
npm run verify   # Playwright smoke tests: console errors, theme toggle, player, overflow
```

## License

MIT — see [LICENSE](LICENSE).
