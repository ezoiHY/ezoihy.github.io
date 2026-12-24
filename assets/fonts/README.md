# Geist

The site is set in Geist, one variable font for headings, text and controls. It is self-hosted: no font service or CDN is contacted.

| File | Contents | Size | SHA-256 |
| --- | --- | --- | --- |
| `geist-latin.woff2` | Geist 1.401, Latin subset, weights 100–900 | 28,356 bytes | `1b5ebfb3a01a97343ac96873e6d59a8cb285c66012b6a1ac509cb2765e995ba8` |

- Copyright 2024 The Geist Project Authors, <https://github.com/vercel/geist-font>. Licensed under the SIL Open Font License 1.1; the full text is in [OFL.txt](OFL.txt).
- The file is an unmodified copy of the one shipped inside the `next` 16.4.6 package (`dist/next-devtools/server/font/geist-latin.woff2`), taken from a local installation on December 24, 2026.
- `assets/css/studio.css` declares the font and two metric-matched Arial faces that hold the layout while it loads. Their `size-adjust` values come from measuring the site's own copy: 102.3% at weight 400 and 104.6% at weight 500.
- To return to the system font, remove `Geist,"Geist Fallback",` from `--system` in `studio.css` and the preload line in `_layouts/default.liquid`.

The accompanying mono and extended Latin files are not used and are not included.
