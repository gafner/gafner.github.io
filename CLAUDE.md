# gafner.github.io

Personal site: a WebGL2 particle piece. TypeScript, Vite, no runtime dependencies.

- `src/shaders.ts`: all GLSL. A pattern is one function of (particle id, time). The `switch` in `evaluate` must match the order of `PATTERNS` in `src/patterns.ts`.
- `src/attractors.ts`: Lorenz and Thomas trajectories, integrated once on the CPU into a float texture.
- `src/main.ts`: render loop, trails (half-float ping-pong targets), transitions, input.
- Check a visual change in a real browser at real time. Headless virtual time renders almost no frames, so trails and brightness look wrong.
- Default branch is `master`. Pushing to it deploys to GitHub Pages.
