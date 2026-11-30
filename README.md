# Patterns of Motion

A WebGL2 illustration of eight mathematical patterns of motion, live at https://gafner.github.io/.

262,144 particles, no simulation state: every particle's position is a closed-form
function of its id and the time, evaluated in the vertex shader. A transition is a
mix of two such functions.

Harmonograph, Lorenz attractor, Hopf fibration, phyllotaxis, pendulum wave,
Chladni plate, Thomas attractor, Kepler disc.

Click, space or arrow keys change the pattern. Drag to orbit. A pattern can be
linked directly, for example `/#hopf`.

## Develop

Node 26 (latest LTS) and pnpm.

    pnpm install
    pnpm dev      # local server
    pnpm check    # lint and format check
    pnpm build    # typecheck and build into dist/

Pushing to `master` deploys through `.github/workflows/deploy.yml`.
