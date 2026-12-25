# kugishi.com

Landing page for **Kugishi: Yakuza Tycoon**, a pachinko parlor tycoon set in 1970s Japan.

- `index.html` / `style.css` / `main.js`: the page, dialogs and links
- `parlor.js`: the 3D parlor floor (three.js from a CDN; the room is procedural)
- `cabinets.js` / `models/`: the game's own 1970s cabinet models (about 170 KB in all) placed along the rows, with balls falling behind the glass. If they fail to load, the floor keeps simple box machines.
- `pachinko.js`: the playable Golden Dragon machine, a canvas port of the game's Rising Dragon premium board (same layout, physics, odds and pays)
- `play/`: the WebGL demo of the game (build of 2026-12-25), opened by "Play the demo" on the front page, still `noindex`
- `tour/`: pictures and clips for the game page, which sits under the parlor in `index.html` (`#tour`). The words follow the itch.io page, so change both together.
- `CNAME`: serves the site on kugishi.com through GitHub Pages

Links to fill in live at the top of `main.js` (`DEVLOG_URL`, `GAME_URL`).

Run locally with any static server, for example `python -m http.server`, then open http://localhost:8000.

## Visitor analytics

Page views are counted with [GoatCounter](https://www.goatcounter.com) (free, open source, no cookies, no personal data, so no cookie banner is needed). The snippet sits at the end of `<head>` in `index.html`, `play/index.html` and `404.html`; add it to any new page. The dashboard is at https://kugishi.goatcounter.com.

`play/index.html` also sends three events, so the dashboard shows how far visitors get with the demo: `demo-loaded`, `demo-failed` and `demo-mobile-blocked`. If a new WebGL build ever replaces `play/index.html`, copy the snippet and the `track(...)` calls back in.
