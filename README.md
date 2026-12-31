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

## Painted pieces

Drawn as paint on canvas instead of light: an endless A* search over a world
that keeps zooming out at `/endless/`, and a Delaunay triangulation growing
point by point at `/delaunay/`.

The Delaunay page never finishes: points keep arriving further out, the view
pulls back, and the old middle shrinks into a knot and is forgotten. On the
graphs page, breadth-first search, depth-first search and the Delaunay scene
likewise run on a plane with no edge and are left after about a minute; the
force layout and PageRank run on graphs that keep gaining nodes up to a
ceiling.

## Simulation

`/simulation/`: simple rules, each run in a box and left to get on with it.
The Game of Life three ways: flat, with its generations stacked into a tower,
and in three dimensions; Langton's ant the same three ways; a sandpile cut in half to show its inside; growth by sticking;
reaction and diffusion; slime mould; a tree growing toward food; a flock;
gravity; cloth. Each run restarts into its next variation and palette when it
has nothing more to show. Click to stir, drag to turn the box, `r` to
restart. The runs play their own notes on the tessellation page's synth.

## Fractals

`/fractals/`: the famous ones, each worked out afresh for every pixel of every
frame, so its knobs can be turned while it is looked at. The Mandelbrot set
(power, starting point, patience), a Julia set (the constant, the power),
the burning ship (how far it is folded), Newton's basins (number of roots,
length and swerve of the step), the period-doubling diagram (the shape of
the hump), Lyapunov's map (the order the two rates take turns in), the Koch
snowflake (mirror angle, shrink), the Mandelbulb and the Menger sponge. Drag
to move a flat one or turn a solid one, wheel to go in and out.

Every page has a menu of all the pages in its corner. Visits are counted with
Cloudflare Web Analytics (no cookies), on the live site only.

## Tessellation

`/tessellation/`: tilings made by mirroring one small piece. Flat triangle
tilings and the uniform tilings one triangle gives, the rhombitriheptagonal
tiling and its dual in the hyperbolic disk, and a flight through four
honeycombs of hyperbolic space ({3,5,3}, {5,3,4}, {4,3,5}, {5,3,5}), each with
fifty generated looks. Then three ways of cutting a box up by a cloud of
drifting points: Delaunay tetrahedra with the empty ball of one shown as
glass, an octree of cubes, and the cells of nearest points under four
measures of distance (taxi, straight, between, cube); hover a point to play
it, drag to turn the box. Every scene can be worn in eighteen styles (the
`style` switch; left on auto it moves on by itself): the page's own sixties
poster, psychedelic, liquid, op art, 1919, dazzle, deco, newsprint, 1944,
esoteric, blueprint, stained glass, memphis, new wave, cold dark, rave,
handheld and vapour. A style is its own colours, how far lines bend, how
round, fat or nested the shapes are, and a finish (grain, pixels, few
colours, halftone dots, scan lines, hatching). The eye flies the way the pointer turns it. The shapes drift all the time. Hover a tile to play it, click to
ring it, change the shape and send new colours out from it, drag to move the plane; in the honeycombs the pointer turns the eye.
The keyboard on the page (and the letter keys) plays the scene's scale on a
subtractive synth voice (a sub bass or an acid line), and a held key lights
every tile on that step. The scale can be the octave in equal steps, the
overtones N to 2N, or their mirror image, the undertones. A 16-step sequencer
starts on the Euclidean rhythm of the tiling's number; click a step to turn
it on or off and pick it, then play keys to write notes into it. The filter
follows the height of the pointer and can wobble once or N times a bar.
Each scene is played on a scale with as many equal steps to the octave as the
tiling has turns about its main point (6, 12, 8, 7, 5). Arrow keys or the
prev and next buttons move between scenes.

## Road maps

A* on real roads with freeways off limits: the lower 48 states at `/usa/` and
Europe at `/europe/`. Pick two cities and the route is listed road by road.

The road networks come from a small API, a Cloudflare Worker in `worker/`:

    GET https://maps.gafner.dev/v1/regions
    GET https://maps.gafner.dev/v1/regions/<id>/roads

US roads and all outlines are from Natural Earth (public domain). European
roads are from OpenStreetMap, (c) OpenStreetMap contributors, under the ODbL.

## Develop

Node 26 (latest LTS) and pnpm.

    pnpm install
    pnpm dev      # local server
    pnpm check    # lint and format check
    pnpm build    # typecheck and build into dist/
    pnpm maps:dev     # the map API on localhost:8787, needed by the map pages
    pnpm maps:deploy  # publish the map API (needs Cloudflare credentials)

Pushing to `master` deploys through `.github/workflows/deploy.yml`.
