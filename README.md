# Patterns of Motion

A WebGL2 illustration of eight mathematical patterns of motion, live at https://gafner.github.io/.

262,144 particles, no simulation state: every particle's position is a closed-form
function of its id and the time, evaluated in the vertex shader. A transition is a
mix of two such functions.

Harmonograph, Lorenz attractor, Hopf fibration, phyllotaxis, pendulum wave,
Chladni plate, Thomas attractor, Kepler disc.

Click, space or arrow keys change the pattern. Drag to orbit. A pattern can be
linked directly, for example `/#hopf`.

Press `m` or the sound button to hear them. Each pattern has a voice made from
its own numbers: the harmonograph's 2 : 3 : 5 is a chord, each pendulum sounds at
the end of its swing, a plate mode rings at n^2 + m^2, a Kepler ring's pitch is
its orbital rate.

## Graphs in Motion

A second piece at https://gafner.github.io/graphs/: eight algorithms running live
on graphs. Unlike the particles, these are stateful, so each runs on the CPU as a
seeded generator and the GPU only draws the result.

Breadth-first search, depth-first search, Dijkstra then A*, Kruskal's spanning
tree, Delaunay triangulation, force-directed layout, PageRank by random surfers,
and a sorting network. Hue is set membership, brightness is recency, and the
counters are read from the algorithm's own state.

## Develop

Node 26 (latest LTS) and pnpm.

    pnpm install
    pnpm dev      # local server
    pnpm check    # lint and format check
    pnpm build    # typecheck and build into dist/

Pushing to `master` deploys through `.github/workflows/deploy.yml`.
