# Chess client

Angular 21 (zoneless) frontend using `@thehoperitual/ui`.

- `npm ci` then `npm start` serves on http://localhost:4200 (backend URL: `src/environments`).
- `npm test` runs the Vitest unit tests (`npx ng test --watch=false` for a single run).
- `npm run build` outputs `dist/client/browser` (Stockfish files are copied to `engine/`); deploy with Firebase Hosting (`firebase.json`).
- `src/theme/chess-theme.css` is generated: `UI_REPO=<path to thehoperitual-ui clone> node scripts/generate-theme.mjs` (needs `esbuild`, which ships with the Angular build).
