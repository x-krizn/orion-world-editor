# GitHub Pages Deployment Guide

**Orion World Editor** is configured for deployment to a standard GitHub Pages repository subpath (`https://<user>.github.io/<repo>/`) using relative `./` asset paths (`base: './'` in `vite.config.ts`).

## One-Time GitHub Setup

1. Push this repository to GitHub (default branch `main` or `master`).
2. Open **Settings → Pages** in the repository.
3. Under **Build and deployment → Source**, select **GitHub Actions**.
4. Every push to `main`/`master` (or manual run via **Actions → Deploy to GitHub Pages → Run workflow**) will typecheck, build, verify, and publish `./dist`.

## Published Routes

- **`./`** — Standalone **Orion World Editor** (Overworld, Dungeons, Procedural layers, live bordering room ASCII seams, drag-to-move rooms, adjacent room placement, and attached instances).
- **`./wiki/`** — Generated **Orion Code Wiki** (`index.html` + `index.json`).
- **`./version.json`** — Build metadata stamp (`version`, `label`, `commit`, `ref`, `builtAt`).

## Local Verification

```bash
npm install --legacy-peer-deps
npm run lint
npm run build
```

All built asset links in `dist/index.html` must remain relative (`./assets/`, `./fonts/`, `./manifest.json`) so the site works on any repository name or fork.

## Bundled Font Licensing

The ASCII map canvas, seam context preview, and room text editor use a locally bundled copy of **UnifontExMono** (`public/fonts/UnifontExMono.woff2` + `public/fonts/UnifontExMono.css`) for offline reliability. The verbatim GPLv2 license notice is included at `public/fonts/LICENSE` and copied to `dist/fonts/LICENSE` during build.
