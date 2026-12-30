# Extracted Website — https://www.bitwip.fr/en

- **Extracted**: 2026-12-28T07:15:31.130Z
- **Pages**: 1 · **Files**: 252 · **Failed**: 5
- **Detected stack**: Google Analytics, Google Tag Manager

## Quick Start (One-Click / Zero Install)

- **Windows**: Double-click `start.bat`
- **macOS / Linux**: Run `./start.sh` (or `bash start.sh`)
- **Any OS (Terminal)**:
  ```bash
  node server.js
  # or: npm start
  ```

Opens automatically at `http://localhost:3000`.

## Notes

- All HTML, CSS (`url()` and `@import`), and `importmap` URLs were rewritten to relative local paths.
- Assets referenced inside JavaScript bundles (ES modules, chunks, images, fonts, `.glb`/`.gltf`, `.hdr`, `.ktx2`, `.wasm`, shaders, audio) were recursively discovered and saved.
- Dynamic server/API calls to `www.bitwip.fr` cannot run offline without a backend mock.
- See `_failed-assets.txt` for any external/blocked URLs that could not be fetched.