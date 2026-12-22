# Deberz score (PWA)

A site without a server: everything is stored in the phone's localStorage, and after the first visit it works offline.

## Checks
```
node --test tests/scoring.test.mjs     # scoring rule tests
node tests/simulate.mjs 200            # simulates 800 real games (deck, deal, tricks) and checks the scores
python3 -m http.server 8123            # locally: http://localhost:8123
```

## Publishing and installing (no app stores)
Any static https hosting works: GitHub Pages, Netlify, Cloudflare Pages; just upload this folder.
- **Android (Chrome):** open the site → menu ⋮ → "Install app" / "Add to Home screen".
- **iPhone (Safari):** open the site → "Share" → "Add to Home Screen". Safari only. The installed app keeps data more reliably than a tab.
- Data can be saved to a file (Teams → "Save a backup") and loaded on another phone.

When you change files, bump `VERSION` in `sw.js`, otherwise the phone shows the old cached version.
