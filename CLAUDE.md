# gafner.github.io

Personal site: WebGL2 pieces, particles at `/`, graph algorithms at `/graphs/`, painted pieces and road maps on their own pages. TypeScript, Vite (multi-page, see `vite.config.ts`), no runtime dependencies.

- `src/shaders.ts`: all GLSL. A pattern is one function of (particle id, time). The `switch` in `evaluate` must match the order of `PATTERNS` in `src/patterns.ts`.
- `src/attractors.ts`: Lorenz and Thomas trajectories, integrated once on the CPU into a float texture.
- `src/main.ts`: render loop, transitions, input for the particle piece.
- `src/sound.ts`: Web Audio voices for the particle piece, off until toggled. `VOICES` must match the order of `PATTERNS`. A voice is advanced once per frame with the pattern time, so sound and picture share a clock.
- `src/trails.ts`: the glow both pieces share (half-float ping-pong targets, fade, tone map).
- `src/graphs/`: the graph piece. A scene (`scenes/*.ts`) builds a graph and returns a generator; each `yield` is one visible step. Scenes write only through `store.ts`, whose header states the colour grammar. Register a new scene in `SCENES` in `src/graphs/main.ts`.
- `src/endless/paint.ts` and `renderer.ts`: the painter the newer pages share. A painting is an append-only triangle list drawn in order; `tooth` 1 gives canvas grain, 0 flat print.
- `src/endless/`, `src/delaunay/`: painted pieces at `/endless/` and `/delaunay/`.
- `src/tessellation/`: tilings at `/tessellation/`, drawn per pixel by folding the pixel's point into the piece the mirrors bound. `plane.ts` is the three-mirror math for flat and hyperbolic planes (Wythoff's construction), `space.ts` the four-mirror math and flight for honeycombs of hyperbolic space; the uniforms in `shaders.ts` mirror those two. `chime.ts` is the sound: an acid-style sawtooth lead and a sub bass, on a scale of `steps` equal parts to the octave; a tile's step is the number of mirrors between it and the middle of the picture, and the shader's `uRing` lights the tiles on the step of a held key. `variations.ts` generates each honeycomb's looks from a seed (the parts of `Solid` are the uniforms of the space shader). `sequence.ts` seeds the 16-step sequencer, which `main.ts` runs off the audio clock from the render loop. `main.ts` owns the input: hover picks a tile (`tileAt`), a click sends a colour ripple from it, a drag moves the plane. Add a scene to `SCENES` in `main.ts`; `#<number>` in the address opens one directly.
- `src/usa/map.ts`: the road map page (search, drawing, panel). `src/usa/main.ts` and `src/europe/main.ts` only supply a region id, cities and wording. `src/usa/roads.ts` reads the binary road file; its layout must match the end of `scripts/build-roads.mjs`.
- `worker/`: the map API on the personal Cloudflare account (`gafner`), serving `worker/data/<region>-roads.bin.gz`. Only gafner.github.io and localhost:5199 may read it from a page. Run `pnpm maps:dev` next to `pnpm dev`.
- Rebuilding map data: `node scripts/build-roads.mjs <usa|europe> <roads> <areas> <out>` then `gzip -9 -n` into `worker/data/`. `usa` takes Natural Earth shapefile basenames; `europe` takes a GeoJSON-lines export of OpenStreetMap ways (`osmium tags-filter` for motorway, trunk, primary and their links plus `route=ferry`, then `osmium export -f geojsonseq`) and Natural Earth 50m countries. The raw inputs are not in the repo.
- Randomness in scenes comes from the seeded `random` they are given, never `Math.random`.
- Check a visual change in a real browser at real time. Headless virtual time renders almost no frames, so trails and brightness look wrong.
- Default branch is `master`. Pushing to it deploys to GitHub Pages.
