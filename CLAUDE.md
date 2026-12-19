# gafner.github.io

Personal site: two WebGL2 pieces, particles at `/` and graph algorithms at `/graphs/`. TypeScript, Vite (multi-page, see `vite.config.ts`), no runtime dependencies.

- `src/shaders.ts`: all GLSL. A pattern is one function of (particle id, time). The `switch` in `evaluate` must match the order of `PATTERNS` in `src/patterns.ts`.
- `src/attractors.ts`: Lorenz and Thomas trajectories, integrated once on the CPU into a float texture.
- `src/main.ts`: render loop, transitions, input for the particle piece.
- `src/sound.ts`: Web Audio voices for the particle piece, off until toggled. `VOICES` must match the order of `PATTERNS`. A voice is advanced once per frame with the pattern time, so sound and picture share a clock.
- `src/trails.ts`: the glow both pieces share (half-float ping-pong targets, fade, tone map).
- `src/graphs/`: the graph piece. A scene (`scenes/*.ts`) builds a graph and returns a generator; each `yield` is one visible step. Scenes write only through `store.ts`, whose header states the colour grammar. Register a new scene in `SCENES` in `src/graphs/main.ts`.
- Randomness in scenes comes from the seeded `random` they are given, never `Math.random`.
- Check a visual change in a real browser at real time. Headless virtual time renders almost no frames, so trails and brightness look wrong.
- Default branch is `master`. Pushing to it deploys to GitHub Pages.
