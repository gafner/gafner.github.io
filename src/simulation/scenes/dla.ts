// Diffusion-limited aggregation: walkers wander at random and freeze the
// moment they touch the cluster. The tips catch nearly all of them, so
// the cluster grows as a branching coral and its hollows never fill.

import { blockOf, LIT, type Note, type Scene, tone } from "../scene";

const SIZE = 64;
const MIDDLE = SIZE / 2;
const WALKERS = 300;
// Walkers start this far beyond the cluster and are sent back to the start
// once they stray this far: the walk far away is time nobody sees.
const LAUNCH = 3;
const STRAY = 10;
// The most steps a walker takes in one frame.
const MOST_STEPS = 80;
// How many of the latest arrivals stay lit.
const NEWEST = 48;
// Seconds for the colour of new cells to go once round the palette.
const RING = 24;

type Place = [column: number, height: number, row: number];

// What the cluster grows from. `far` is how far out a place is from the
// seed, `start` a place that far out to drop a walker at, and `wall` how
// far out the walls are. A walker that leaves by a wrapped side comes back
// in at the other. The cluster may gain `pace * (reach + 6) ^ power` cells
// a second, so that it grows outward at an even speed.
type Shape = {
	name: string;
	sticks: number;
	pace: number;
	power: number;
	wall: number;
	wrapsSide: boolean;
	wrapsUp: boolean;
	far: (place: Place) => number;
	start: (away: number, random: () => number) => Place;
	seeds: () => Place[];
};

const fromMiddle = ([column, height, row]: Place): number =>
	Math.hypot(column - MIDDLE, height - MIDDLE, row - MIDDLE);

const onSphere = (away: number, random: () => number): Place => {
	const lift = 2 * random() - 1;
	const turn = 2 * Math.PI * random();
	const flat = Math.sqrt(1 - lift * lift);
	return [
		Math.round(MIDDLE + away * flat * Math.cos(turn)),
		Math.round(MIDDLE + away * lift),
		Math.round(MIDDLE + away * flat * Math.sin(turn)),
	];
};

const BALL = {
	wall: MIDDLE - 3,
	wrapsSide: false,
	wrapsUp: false,
	far: fromMiddle,
	start: onSphere,
	seeds: (): Place[] => [[MIDDLE, MIDDLE, MIDDLE]],
};

const FIRST: Shape = {
	...BALL,
	name: "a seed in the middle",
	sticks: 1,
	pace: 32,
	power: 0.2,
};

const SHAPES: readonly Shape[] = [
	FIRST,
	{
		name: "a seeded floor",
		sticks: 1,
		pace: 135,
		power: 0,
		wall: SIZE - 3,
		wrapsSide: true,
		wrapsUp: false,
		far: (place) => place[1],
		start: (away, random) => [
			Math.floor(random() * SIZE),
			Math.round(away),
			Math.floor(random() * SIZE),
		],
		seeds: () =>
			Array.from(
				Array(SIZE * SIZE).keys(),
				(cell): Place => [cell % SIZE, 0, Math.floor(cell / SIZE)],
			),
	},
	{
		...BALL,
		name: "a seed that seldom holds",
		sticks: 0.1,
		pace: 30,
		power: 0.5,
	},
	{
		name: "a seed line",
		sticks: 1,
		pace: 18,
		power: 0.5,
		wall: MIDDLE - 3,
		wrapsSide: false,
		wrapsUp: true,
		far: (place) => Math.hypot(place[0] - MIDDLE, place[2] - MIDDLE),
		start: (away, random) => {
			const turn = 2 * Math.PI * random();
			return [
				Math.round(MIDDLE + away * Math.cos(turn)),
				Math.floor(random() * SIZE),
				Math.round(MIDDLE + away * Math.sin(turn)),
			];
		},
		seeds: () =>
			Array.from(
				Array(SIZE).keys(),
				(height): Place => [MIDDLE, height, MIDDLE],
			),
	},
];

const AROUND: readonly Place[] = [
	[1, 0, 0],
	[-1, 0, 0],
	[0, 1, 0],
	[0, -1, 0],
	[0, 0, 1],
	[0, 0, -1],
];

const fold = (value: number, wraps: boolean): number =>
	wraps ? (value + SIZE) % SIZE : value;

// The cell's place in the block, or -1 outside it.
const cellAt = (column: number, height: number, row: number): number =>
	Math.min(column, height, row) >= 0 && Math.max(column, height, row) < SIZE
		? column + SIZE * (row + SIZE * height)
		: -1;

export const dla: Scene = {
	name: "Growth by sticking",
	formula:
		"walkers wander at random and freeze where they first touch the cluster",
	steps: 6,
	code: `// one frozen seed, and walkers set loose around it.
// every step, for every walker:

move one cell along a random axis
if it has strayed far from the cluster
  start it again just outside the cluster
if it is next to a frozen cell
  it freezes there, with some chance
  and a new walker starts in its place

// a walker coming from outside meets the tips long
// before it finds a way into the hollows, so the tips
// grow and fork and the hollows stay empty: a coral.

// the picture: a cell keeps the colour of the moment it
// froze, so the colours are growth rings. the newest
// are lit.

// sound: the note is how far from the seed a cell froze`,
	begin: (random, turn) => {
		const shape = SHAPES[turn % SHAPES.length] ?? FIRST;
		const block = blockOf(SIZE, false);
		// 1 where a cell has a frozen neighbour: a walker there may freeze.
		const beside = new Uint8Array(SIZE * SIZE * SIZE);
		// Walker number n is at spots[3n], [3n+1], [3n+2]; it may be outside
		// the block.
		const spots = new Int16Array(WALKERS * 3);
		// The latest arrivals and the colour each takes once it is no longer
		// among them.
		const fresh = new Int32Array(NEWEST).fill(-1);
		const hues = new Uint8Array(NEWEST);
		let oldest = 0;
		let clock = 0;
		let stuck = 0;
		// How many cells the cluster may hold by now.
		let owed = 0;
		// How far out the cluster has got.
		let reach = 0;
		let latest: Place = [MIDDLE, MIDDLE, MIDDLE];

		const freeze = (column: number, height: number, row: number): void => {
			const cell = cellAt(column, height, row);
			const hue = tone((3 * clock) / RING);
			const faded = fresh[oldest] ?? -1;
			if (faded >= 0) block.cells[faded] = hues[oldest] ?? hue;
			fresh[oldest] = cell;
			hues[oldest] = hue;
			oldest = (oldest + 1) % NEWEST;
			block.cells[cell] = LIT;
			for (const [east, up, north] of AROUND) {
				const next = cellAt(
					fold(column + east, shape.wrapsSide),
					fold(height + up, shape.wrapsUp),
					fold(row + north, shape.wrapsSide),
				);
				if (next >= 0) beside[next] = 1;
			}
			reach = Math.max(reach, shape.far([column, height, row]));
			latest = [column, height, row];
		};

		const launch = (walker: number): void => {
			spots.set(shape.start(reach + LAUNCH, random), walker * 3);
		};

		const step = (walker: number): void => {
			const pick = Math.floor(random() * 6);
			const shift = pick % 2 === 0 ? 1 : -1;
			const axis = pick >> 1;
			const column = fold(
				(spots[walker * 3] ?? 0) + (axis === 0 ? shift : 0),
				shape.wrapsSide,
			);
			const height = fold(
				(spots[walker * 3 + 1] ?? 0) + (axis === 1 ? shift : 0),
				shape.wrapsUp,
			);
			const row = fold(
				(spots[walker * 3 + 2] ?? 0) + (axis === 2 ? shift : 0),
				shape.wrapsSide,
			);
			if (shape.far([column, height, row]) > reach + STRAY) {
				launch(walker);
				return;
			}
			const cell = cellAt(column, height, row);
			// A walker that was not held may not walk into the cluster.
			if (cell >= 0 && block.cells[cell] !== 0) return;
			spots[walker * 3] = column;
			spots[walker * 3 + 1] = height;
			spots[walker * 3 + 2] = row;
			if (cell < 0 || beside[cell] === 0) return;
			if (random() >= shape.sticks) return;
			freeze(column, height, row);
			stuck += 1;
			launch(walker);
		};

		for (const [column, height, row] of shape.seeds()) {
			freeze(column, height, row);
		}
		for (let walker = 0; walker < WALKERS; walker++) launch(walker);

		return {
			picture: block,
			advance: (elapsed) => {
				clock += elapsed;
				owed += elapsed * shape.pace * (reach + 6) ** shape.power;
				const before = stuck;
				for (let turns = 0; turns < MOST_STEPS && stuck < owed; turns++) {
					for (let walker = 0; walker < WALKERS; walker++) step(walker);
				}
				const notes: Note[] = [];
				if (stuck > before) {
					notes.push({
						step: Math.floor(shape.far(latest) / 2),
						pan: Math.max(-1, Math.min(1, (latest[0] - MIDDLE) / MIDDLE)),
					});
				}
				return notes;
			},
			label: () => `${shape.name}   ${stuck} cells, ${WALKERS} walkers`,
			// A burst of growth all at once.
			poke: () => {
				owed += 200;
			},
			spent: () => reach >= shape.wall,
		};
	},
};
