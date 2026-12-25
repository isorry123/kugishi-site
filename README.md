# kugishi.com

Landing page for **Kugishi: Yakuza Tycoon**, a pachinko parlor tycoon set in 1970s Japan.

- `index.html` / `style.css` / `main.js`: the page, dialogs and links
- `parlor.js`: the 3D parlor floor (three.js from a CDN; the room is procedural)
- `cabinets.js` / `models/`: the game's own 1970s cabinet models (about 170 KB in all) placed along the rows, with balls falling behind the glass. If they fail to load, the floor keeps simple box machines.
- `pachinko.js`: the playable Golden Dragon machine, a canvas port of the game's Rising Dragon premium board (same layout, physics, odds and pays)
- `play/`: a small page that forwards old links to the game on itch.io, where the demo lives now
- `tour/`: pictures and clips for the game page, which sits under the parlor in `index.html` (`#tour`). The words follow the itch.io page, so change both together.
- `itch/2026-12/`: pictures the itch.io description loads from here, so don't move or delete them (the older ones in `itch/` are for the page before it)
- `og-2026-12.jpg`: the picture shown when the site is shared (`og.png` is the old one)
- `CNAME`: serves the site on kugishi.com through GitHub Pages

The trailer link lives at the top of `main.js` (`TRAILER_URL`); every trailer button and the TV use it. The dev vlog playlist used to play on the TV: set `DEVLOG_ON_TV` to true to bring that back.

Run locally with any static server, for example `python -m http.server`, then open http://localhost:8000.

## Visitor analytics

Page views are counted with [GoatCounter](https://www.goatcounter.com) (free, open source, no cookies, no personal data, so no cookie banner is needed). The snippet sits at the end of `<head>` in `index.html`, `play/index.html` and `404.html`; add it to any new page. The dashboard is at https://kugishi.goatcounter.com.
