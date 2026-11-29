# External resources — what FuelPro ships that it did not write

Rule (owner, 2026-11-27): anything from outside is pinned to an exact version, recorded here with the reason, and must work offline.
FuelPro copies such files **into the repository** (`public/`) instead of loading them from a CDN at run time: nothing leaves the
station's browser, the service worker caches them after the first visit, and a pinned copy cannot change under us (so SRI is not
needed for them). A run-time CDN file, if ever used, must carry an exact version and an `integrity` (SRI) attribute and be listed here.

### Fonts (0.43, ADR-43): the M7 statements' face, Arial, in three layers
1. **The machine's own Arial**, by `local()` only (`local('Arial')`, `local('ArialMT')`, `local('Arial Bold')`, `local('Arial-BoldMT')`, `local('Arial Bold Italic')`, `local('Arial-BoldItalicMT')`). Arial is licensed by Monotype/Microsoft: **no Arial file is in the repository** and none may be added (`npm run ui-lint`, rule `font-file`, fails on any Microsoft/Monotype font file). Windows has Arial with its Arabic, so the station's laptop shows exactly the old statements' face.
2. **Open faces kept here** for machines without Arial (phones, the Linux server's PDF checks, the v2 Android app):

| File(s) in `public/fonts/` | Face | Source (pinned) | Size | Licence | Why |
|---|---|---|---|---|---|
| `arimo-latin-400-normal.woff2`, `arimo-latin-700-normal.woff2` | Arimo Regular, Bold (Latin, figures) | npm `@fontsource/arimo@5.3.0` | 11.2 + 11.2 KB | SIL OFL 1.1 (`LICENSE-arimo.txt`) | metric-compatible with Arial: every Latin letter and figure has Arial's width and height, so columns line up as with Arial |
| `noto-sans-arabic-arabic-400-normal.woff2`, `noto-sans-arabic-arabic-700-normal.woff2` | Noto Sans Arabic Regular, Bold | npm `@fontsource/noto-sans-arabic@5.3.0` | 47.7 + 49.1 KB | SIL OFL 1.1 (`LICENSE-noto-sans-arabic.txt`) | closest open face to Arial Bold's Arabic: low contrast and heavy at 700 (Noto Naskh 700 is calligraphic and reads light; IBM Plex is a different design). Scaled 93 % so its letters stand as tall as Arimo's capitals |

Both open faces carry Arial's vertical metrics (`ascent-override 90.5 %`, `descent-override 21.2 %`, `line-gap-override 3.3 %`), so a line is as high with Arial as with them. Titles in bold italic: Arial's own on Windows; elsewhere the browser slants the bold, Latin and Arabic alike.
3. `system-ui, sans-serif`.

Total shipped: **119 KB** (woff2), down from 193 KB. sha256 (first 16 hex): Arimo 400 `c1f056f51c99a65a`, 700 `181215e08de9ce41`; Noto Sans Arabic 400 `4e2ca0745c908761`, 700 `d2bf5ac762d07f76`. Re-download with `npm pack <package>@<version>` to compare.
Removed in 0.43: IBM Plex Sans Arabic and Noto Naskh Arabic (one face for the whole system, owner's decision).
The Artifact edition cannot load font files (its page allows Google Fonts only): there the system's Arial (Windows) or system-ui is used.
