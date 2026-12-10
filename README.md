# kugishi.com

Landing page for **Kugishi: Yakuza Tycoon**, a pachinko parlor tycoon set in 1970s Japan.

- `index.html` / `style.css` / `main.js`: the page, dialogs and links
- `parlor.js`: the 3D parlor floor (three.js from a CDN, all procedural, no model files)
- `pachinko.js`: the playable Tsukikage machine (plain canvas)
- `CNAME`: serves the site on kugishi.com through GitHub Pages

Links to fill in live at the top of `main.js` (`DEVLOG_URL`, `GAME_URL`).

Run locally with any static server, for example `python -m http.server`, then open http://localhost:8000.
