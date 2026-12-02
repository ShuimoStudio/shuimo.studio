#!/usr/bin/env bash
# Shuimo Studio website — pre-deploy preflight.
# Fast static checks always run; Playwright smoke suite runs unless --no-test.
# Usage: ./preflight.sh [--no-test]
set -u
cd "$(dirname "$0")"
FAIL=0
say()  { printf '\033[1m== %s ==\033[0m\n' "$1"; }
ok()   { printf '  \033[32m✓\033[0m %s\n' "$1"; }
bad()  { printf '  \033[31m✗ %s\033[0m\n' "$1"; FAIL=1; }
warn() { printf '  \033[33m!\033[0m %s\n' "$1"; }

say "1/6 JavaScript syntax"
JS_OK=1
for f in script.js site-config.js hexagrams.js faces81.js playlists.js \
         app/app.js app/games.js app/games-play.js app/face.js app/hex64.js \
         app/qm.js app/rules.js app/shim.js app/worldview.js; do
  [ -f "$f" ] || continue
  if node --check "$f" >/dev/null 2>&1; then ok "$f"; else bad "$f (syntax)"; JS_OK=0; fi
done
[ "$JS_OK" = 1 ] || exit 1

say "2/6 Secret / credential leak scan"
# Patterns that must never ship to production. Excludes node_modules, tests, docs.
PATTERNS="sk-[A-Za-z0-9_-]{20,}|AIza[0-9A-Za-z_-]{35}|AKIA[0-9A-Z]{16}|BEGIN [A-Z ]*PRIVATE KEY|hy_token|hy_user|LLM_API_KEY|STRIX_LLM"
HITS=$(grep -rInE "$PATTERNS" --include='*.js' --include='*.html' --include='*.css' \
       --exclude-dir=node_modules --exclude-dir=tests --exclude-dir=test-results . \
       | grep -v 'worldview.prompt.txt' || true)
if [ -n "$HITS" ]; then bad "possible secrets found:"; echo "$HITS" | head -20; else ok "no secret patterns"; fi

say "3/6 Referenced local assets exist"
python3 - > /tmp/preflight-missing.txt <<'PY'
import re, os, glob
refs = set()
for f in glob.glob('*.html') + glob.glob('app/*.html') + glob.glob('*.js') + glob.glob('app/*.js'):
    s = open(f, encoding='utf8', errors='ignore').read()
    for m in re.findall(r'(?:src|href)\s*=\s*["\']([^"\'#?]+)', s):
        if not m.startswith(('http', 'data:', 'javascript', 'mailto:', 'about:', 'blob:', '#')):
            refs.add(m)
    for m in re.findall(r'["\']((?:assets|app)/[^"\']+\.(?:png|jpe?g|webp|m4a|mp3|wav|css|js|json|html|woff2?|ttf))["\']', s):
        refs.add(m)
for r in sorted(refs):
    # app/*.html references resolve relative to app/
    cands = [r]
    if not os.path.exists(r):
        cands.append(os.path.join('app', r))
        cands.append(os.path.join('app', os.path.basename(r)))
    if not any(os.path.exists(c) for c in cands):
        # skip dynamic/template fragments
        if '${' in r or r.startswith('/'):
            continue
        print(r)
PY
MISSING=$(cat /tmp/preflight-missing.txt)
if [ -n "$MISSING" ]; then bad "missing assets:"; echo "$MISSING"; else ok "all local refs resolve"; fi

say "4/6 Dev-only files excluded from deploy"
NEED_EXCLUDED="worldview.prompt.txt|worldview.tiers.json|test_duckai|tests/|playwright.config"
for ig in .vercelignore .netlifyignore; do
  if [ -f "$ig" ] && grep -qE "$NEED_EXCLUDED" "$ig"; then ok "$ig covers private/test files"; else bad "$ig missing exclusions"; fi
done
# hard fail if private prompt file would be deployed by a naive upload
if [ -f app/worldview.prompt.txt ] && ! grep -q "worldview.prompt.txt" .vercelignore .netlifyignore 2>/dev/null; then
  bad "app/worldview.prompt.txt is NOT excluded — fix .vercelignore/.netlifyignore"
fi

say "5/6 Public copy sanity (dev flags, I/II track names)"
FLAGS=$(grep -rIn "⚠️\|TODO\|FIXME\|Paste checkout\|Verify author" --include='*.html' index.html playlist.html app/*.html 2>/dev/null || true)
if [ -n "$FLAGS" ]; then warn "possible dev leftovers:"; echo "$FLAGS" | head -10; else ok "no dev flags in public copy"; fi
python3 - > /tmp/preflight-badnames.txt <<'PY'
import re
s = open('playlists.js').read()
names = re.findall(r'^\s+"([^"]+)",?\s*$', s, re.M)
for n in names:
    if n != 'World War I' and re.search(r'\s(I|II|III|IV|V|VI|VII|VIII|IX|X)\s*$', n):
        print(n)
PY
BADNAMES=$(cat /tmp/preflight-badnames.txt)
if [ -n "$BADNAMES" ]; then warn "I/II-style track names:"; echo "$BADNAMES"; else ok "track naming rule clean"; fi

say "6/6 Dependency audit"
if [ -f package-lock.json ]; then
  if npm audit --audit-level=high --omit=dev >/tmp/preflight-audit.txt 2>&1; then
    ok "npm audit clean (high+)"
  else
    warn "npm audit findings — see /tmp/preflight-audit.txt"
    tail -15 /tmp/preflight-audit.txt
  fi
else
  warn "no package-lock.json — skipped"
fi

if [ "${1:-}" != "--no-test" ]; then
  say "Playwright smoke suite (npm run verify)"
  npm run verify || FAIL=1
else
  warn "--no-test: skipped npm run verify"
fi

echo
if [ "$FAIL" = 0 ]; then echo "PREFLIGHT PASSED"; else echo "PREFLIGHT FAILED"; exit 1; fi
