// A slime mould as a crowd of blind agents. Each one smells the trail a
// little way ahead, turns to where it is strongest, steps, and leaves
// trail of its own; the trail spreads and fades. Paths that are walked
// stay, the rest dry up, and what is left is a net of veins.

import { blockOf, type Note, type Scene } from "../scene";

const SIZE = 64;
const LAYER = SIZE * SIZE;
const CELLS = SIZE * LAYER;
const AGENTS = 14000;
const MIDDLE = SIZE / 2;
// Ticks a second, and the most in one frame.
const RATE = 60;
const MOST_TICKS = 2;
// The share of a cell's trail that moves to the six cells around it in a
// tick, and the share of all of it that is left after the tick.
const SPREAD = 0.4;
const FADE = 0.9;
// The trail is drawn as a surface where it passes this: a vein carries
// much more, a lone agent's track much less.
const SURFACE = 1.2;
const TO_BYTE = 128 / SURFACE;
const NOTE_GAP = 0.7;

type Layout = "ball" | "scattered" | "ring";

// `sight` is the angle between straight ahead and the four side sensors,
// `reach` how far ahead they all are, in cells, and `turn` the angle an
// agent swings by toward the side that smells strongest. `room` is how
// many agents a cell holds before it lets no more in: a small room makes
// many thin veins, a large one few thick ones.
const KINDS = [
	{
		name: "out from a ball",
		layout: "ball",
		room: 3,
		reach: 3,
		sight: 0.5,
		turn: 0.4,
	},
	{
		name: "scattered, crowded veins",
		layout: "scattered",
		room: 8,
		reach: 3,
		sight: 0.5,
		turn: 0.4,
	},
	{
		name: "from a ring",
		layout: "ring",
		room: 3,
		reach: 4,
		sight: 0.4,
		turn: 0.3,
	},
	{
		name: "scattered, wide sight",
		layout: "scattered",
		room: 2,
		reach: 2.5,
		sight: 0.7,
		turn: 0.5,
	},
] as const satisfies readonly {
	name: string;
	room: number;
	layout: Layout;
	sight: number;
	reach: number;
	turn: number;
}[];

const cellOf = (east: number, up: number, north: number): number =>
	Math.floor(east) + SIZE * Math.floor(north) + LAYER * Math.floor(up);

export const physarum: Scene = {
	name: "Slime mould",
	formula: "agents follow the trail they smell ahead and add to it as they go",
	steps: 5,
	code: `// thousands of agents, each a place and a heading, and
// a trail in every cell of the box. every tick, for
// every agent:

smell the trail at five points a little way ahead:
  straight on, and tilted off to four sides
if a side smells stronger than straight on
  turn part of the way toward the strongest
if the cell ahead is full, or a wall
  stay, and face some other way
otherwise
  step forward one cell
  leave some trail where it lands

// then, for every cell at once:

trail = a blend of itself and the six cells around
trail = trail * 0.9

// an agent adds to the trail it follows, so a path that
// is used gets stronger and one that is not fades away.
// a cell has room for only a few, so the crowd cannot
// all pile into one rope. nobody plans the net of veins.

// the picture: the surface where the trail is strong

// sound: the note is how many cells the veins fill`,
	begin: (random, turn) => {
		const kind = KINDS[turn % KINDS.length] ?? KINDS[0];
		const block = blockOf(SIZE, true);
		let trail = new Float32Array(CELLS);
		let trailNext = new Float32Array(CELLS);
		// Agent number n is at spots[3n], [3n+1], [3n+2], in cells, and heads
		// along heads[3n], [3n+1], [3n+2], which is one long.
		const spots = new Float32Array(AGENTS * 3);
		const heads = new Float32Array(AGENTS * 3);
		// How many agents are in each cell.
		const crowd = new Uint16Array(CELLS);

		const anyWay = (): [number, number, number] => {
			const lift = 2 * random() - 1;
			const round = 2 * Math.PI * random();
			const flat = Math.sqrt(1 - lift * lift);
			return [flat * Math.cos(round), lift, flat * Math.sin(round)];
		};

		// Where an agent starts and which way it faces.
		const starts: Record<Layout, () => number[]> = {
			// In a ball in the middle, facing out.
			ball: () => {
				const way = anyWay();
				const far = 9 * Math.cbrt(random());
				return [...way.map((part) => MIDDLE + far * part), ...way];
			},
			scattered: () => [
				2 + random() * (SIZE - 4),
				2 + random() * (SIZE - 4),
				2 + random() * (SIZE - 4),
				...anyWay(),
			],
			// On a level ring, facing along it one way or the other.
			ring: () => {
				const round = 2 * Math.PI * random();
				const side = random() < 0.5 ? 1 : -1;
				return [
					MIDDLE + 20 * Math.cos(round) + random() * 2 - 1,
					MIDDLE + random() * 2 - 1,
					MIDDLE + 20 * Math.sin(round) + random() * 2 - 1,
					-side * Math.sin(round),
					0,
					side * Math.cos(round),
				];
			},
		};

		const place = (layout: Layout): void => {
			crowd.fill(0);
			for (let agent = 0; agent < AGENTS; agent++) {
				const start = starts[layout]();
				spots.set(start.slice(0, 3), agent * 3);
				heads.set(start.slice(3), agent * 3);
				const cell = cellOf(start[0] ?? 0, start[1] ?? 0, start[2] ?? 0);
				crowd[cell] = (crowd[cell] ?? 0) + 1;
			}
		};
		place(kind.layout);

		// The trail at a place; none outside the box.
		const smell = (east: number, up: number, north: number): number =>
			Math.min(east, up, north) >= 0 && Math.max(east, up, north) < SIZE
				? (trail[
						Math.floor(east) + SIZE * Math.floor(north) + LAYER * Math.floor(up)
					] ?? 0)
				: 0;

		const ahead = kind.reach * Math.cos(kind.sight);
		const aside = kind.reach * Math.sin(kind.sight);
		const keep = Math.cos(kind.turn);
		const swing = Math.sin(kind.turn);

		const move = (agent: number): void => {
			const base = agent * 3;
			const east = spots[base] ?? 0;
			const up = spots[base + 1] ?? 0;
			const north = spots[base + 2] ?? 0;
			const headEast = heads[base] ?? 0;
			const headUp = heads[base + 1] ?? 0;
			const headNorth = heads[base + 2] ?? 0;
			// Two directions square to the heading and to each other: the first
			// from the heading crossed with whichever axis it is not along, the
			// second from the heading crossed with the first.
			const steep = Math.abs(headUp) > 0.9;
			const rawEast = steep ? 0 : -headNorth;
			const rawUp = steep ? headNorth : 0;
			const rawNorth = steep ? -headUp : headEast;
			const long = Math.hypot(rawEast, rawUp, rawNorth);
			const firstEast = rawEast / long;
			const firstUp = rawUp / long;
			const firstNorth = rawNorth / long;
			const secondEast = headUp * firstNorth - headNorth * firstUp;
			const secondUp = headNorth * firstEast - headEast * firstNorth;
			const secondNorth = headEast * firstUp - headUp * firstEast;
			// Rolled about the heading by a random angle, so the four side
			// sensors favour no direction of the box.
			const roll = 2 * Math.PI * random();
			const cosine = Math.cos(roll);
			const sine = Math.sin(roll);
			const sideEast = cosine * firstEast + sine * secondEast;
			const sideUp = cosine * firstUp + sine * secondUp;
			const sideNorth = cosine * firstNorth + sine * secondNorth;
			const crossEast = cosine * secondEast - sine * firstEast;
			const crossUp = cosine * secondUp - sine * firstUp;
			const crossNorth = cosine * secondNorth - sine * firstNorth;

			const frontEast = east + ahead * headEast;
			const frontUp = up + ahead * headUp;
			const frontNorth = north + ahead * headNorth;
			let best = smell(
				east + kind.reach * headEast,
				up + kind.reach * headUp,
				north + kind.reach * headNorth,
			);
			// How far to lean toward `side` and toward `cross`: -1, 0 or 1.
			let leanSide = 0;
			let leanCross = 0;
			for (let sensor = 0; sensor < 4; sensor++) {
				const bySide = sensor === 0 ? 1 : sensor === 1 ? -1 : 0;
				const byCross = sensor === 2 ? 1 : sensor === 3 ? -1 : 0;
				const found = smell(
					frontEast + aside * (bySide * sideEast + byCross * crossEast),
					frontUp + aside * (bySide * sideUp + byCross * crossUp),
					frontNorth + aside * (bySide * sideNorth + byCross * crossNorth),
				);
				if (found <= best) continue;
				best = found;
				leanSide = bySide;
				leanCross = byCross;
			}
			const turned = leanSide !== 0 || leanCross !== 0;
			const newEast = turned
				? keep * headEast +
					swing * (leanSide * sideEast + leanCross * crossEast)
				: headEast;
			const newUp = turned
				? keep * headUp + swing * (leanSide * sideUp + leanCross * crossUp)
				: headUp;
			const newNorth = turned
				? keep * headNorth +
					swing * (leanSide * sideNorth + leanCross * crossNorth)
				: headNorth;
			const nextEast = east + newEast;
			const nextUp = up + newUp;
			const nextNorth = north + newNorth;
			const from = cellOf(east, up, north);
			const cell = cellOf(nextEast, nextUp, nextNorth);
			// At a wall, or where the next cell is full, it stays where it is and
			// faces some other way. Without the second the whole crowd ends up
			// in one thick rope.
			if (
				Math.min(nextEast, nextUp, nextNorth) < 2 ||
				Math.max(nextEast, nextUp, nextNorth) >= SIZE - 2 ||
				(cell !== from && (crowd[cell] ?? 0) >= kind.room)
			) {
				heads.set(anyWay(), base);
				return;
			}
			heads[base] = newEast;
			heads[base + 1] = newUp;
			heads[base + 2] = newNorth;
			spots[base] = nextEast;
			spots[base + 1] = nextUp;
			spots[base + 2] = nextNorth;
			crowd[from] = (crowd[from] ?? 1) - 1;
			crowd[cell] = (crowd[cell] ?? 0) + 1;
			trail[cell] = (trail[cell] ?? 0) + 1;
		};

		// The walls are never written, so no trail gathers on them.
		const spread = (): void => {
			const stays = FADE * (1 - SPREAD);
			const goes = (FADE * SPREAD) / 6;
			for (let layer = 1; layer < SIZE - 1; layer++) {
				for (let row = 1; row < SIZE - 1; row++) {
					const from = 1 + SIZE * (row + SIZE * layer);
					for (let cell = from; cell < from + SIZE - 2; cell++) {
						trailNext[cell] =
							stays * (trail[cell] ?? 0) +
							goes *
								((trail[cell - 1] ?? 0) +
									(trail[cell + 1] ?? 0) +
									(trail[cell - SIZE] ?? 0) +
									(trail[cell + SIZE] ?? 0) +
									(trail[cell - LAYER] ?? 0) +
									(trail[cell + LAYER] ?? 0));
					}
				}
			}
			[trail, trailNext] = [trailNext, trail];
		};

		let owed = 0;
		// How many cells are inside the drawn surface.
		let veined = 0;
		let sinceNote = 0;

		const show = (): void => {
			const { cells } = block;
			let count = 0;
			for (let cell = 0; cell < CELLS; cell++) {
				const dense = Math.min((trail[cell] ?? 0) * TO_BYTE, 255) | 0;
				if (dense >= 128) count += 1;
				cells[cell] = dense;
			}
			veined = count;
		};

		return {
			picture: block,
			advance: (elapsed) => {
				owed = Math.min(owed + elapsed * RATE, MOST_TICKS);
				while (owed >= 1) {
					owed -= 1;
					for (let agent = 0; agent < AGENTS; agent++) move(agent);
					spread();
				}
				show();
				sinceNote += elapsed;
				if (sinceNote < NOTE_GAP || veined === 0) return [];
				sinceNote = 0;
				const notes: Note[] = [{ step: Math.round(veined / 150) % 15, pan: 0 }];
				return notes;
			},
			label: () => `${kind.name}   ${AGENTS} agents, ${veined} cells of vein`,
			// The trail is wiped and every agent thrown to a new place: the net
			// has to be found again.
			poke: () => {
				trail.fill(0);
				place("scattered");
			},
			spent: () => false,
		};
	},
};
