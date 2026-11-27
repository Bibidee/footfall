# Fonts

Self-hosted, so the page makes no request to a font host. All three families are licensed under the SIL Open Font
License 1.1; the licence texts (with the copyright notices of each family) are in `licenses/`.

| Family | Use | Files | Source |
|---|---|---|---|
| Big Shoulders Display (Google Inc.) | display and headings | `big-shoulders-display-latin-{700,800}-normal.woff2` | `@fontsource/big-shoulders-display` 5.3.0 |
| IBM Plex Sans (IBM Corp.) | body and labels | `ibm-plex-sans-latin-{400,500,600}-normal.woff2` | `@fontsource/ibm-plex-sans` 5.3.0 |
| IBM Plex Mono (IBM Corp.) | addresses, hashes, receipts | `ibm-plex-mono-latin-{400,500}-normal.woff2` | `@fontsource/ibm-plex-mono` 5.3.0 |

The files are unmodified copies of the Latin subsets published by Fontsource. They are loaded with `next/font/local`
(see `../../lib/fonts.ts`).
