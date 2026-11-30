# Mistfall

A short, stylized horror/slasher demo in 3D for the browser. Chibi characters, an abandoned fairy-tale village, and a lot of fog.

Built with Vite, React, TypeScript, React Three Fiber and Rapier. Design and specifications live in [`docs/`](docs/) (Swedish).

## Getting started

```bash
npm install
npm run dev          # http://localhost:5173  (debug tools are on in dev)
```

Open `/?debug=0` to hide debug tools, or `/?debug` to show them in a production build.

| Script | What it does |
|---|---|
| `npm run dev` | Dev server |
| `npm run build` | Type-check and production build to `dist/` |
| `npm test` | Unit tests (Vitest) |
| `npm run lint` / `npm run format` | ESLint / Prettier |
| `npm run assets` | Optimize every `.glb` in `assets-src/` into `public/assets/` and rebuild `assets.json` |

## Asset pipeline

1. Put raw models (Tripo export cleaned up in Blender) in `assets-src/<category>/…glb`, e.g. `assets-src/models/props/prop_lantern_A.glb`.
2. Run `npm run assets`. Each model gets dedup/prune/weld, textures resized to the category limit (characters and levels 2048, props 1024, `props/small` 512), KTX2 textures (ETC1S colour, UASTC normals) and meshopt geometry.
3. Output lands at the same relative path under `public/assets/`, and `public/assets/assets.json` lists every file with its size for the loading screen.
4. Load models in code with `useModel(url)` from `src/core/gltf.ts`, which sets up KTX2 and meshopt decoding.

Raw `.glb` and `.blend` files in `assets-src/` are git-ignored (they are big); only the optimized output is committed.

## Code map

- `src/core/loop.ts` fixed 60 Hz step, `timeScale`, per-entity hit-stop (`localFreeze`)
- `src/core/input.ts` actions, pointer lock, 150 ms input buffer
- `src/core/events.ts` typed event bus
- `src/core/assets.ts` manifest, preloading with byte progress
- `src/debug/` debug scene, perf panel, leva (lazy-loaded, never in the shipped game)

Folder layout follows [docs/03-teknisk-arkitektur.md](docs/03-teknisk-arkitektur.md) §2.
