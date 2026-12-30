// The Game of Life in a cube: a cell has twenty-six neighbours, not eight,
// and Conway's own numbers do not work there. These four rules do.

import { blockOf, LIT, type Note, type Scene, tone } from "../scene";

const SIZE = 32;
const PLANE = SIZE * SIZE;
const CELLS = SIZE * PLANE;

const span = (from: number, to: number): number[] => {
	const counts: number[] = [];
	for (let count = from; count <= to; count++) counts.push(count);
	return counts;
};

// Rules as the neighbour counts that keep a live cell alive and that bring
// a dead one to life, with the seed each needs to live for a while: how
// full the first blob is, how far it reaches, and the seconds to a tick.
const RULES = [
	{ name: "4555", stays: [4, 5], born: [5], fill: 0.16, reach: 20, tick: 0.15 },
	{
		name: "5766",
		stays: [5, 6, 7],
		born: [6],
		fill: 0.25,
		reach: 20,
		tick: 0.16,
	},
	{
		name: "clouds",
		stays: span(13, 26),
		born: [13, 14, 17, 18, 19],
		fill: 0.5,
		reach: 30,
		tick: 0.11,
	},
	{
		name: "amoeba",
		stays: span(9, 26),
		born: [5, 6, 7, 12, 13, 15],
		fill: 0.5,
		reach: 3,
		tick: 0.16,
	},
] as const;

// A table to look a neighbour count up in: 1 where the count is listed.
const tableOf = (counts: readonly number[]): Uint8Array => {
	const table = new Uint8Array(27);
	for (const count of counts) table[count] = 1;
	return table;
};

// How far apart two places are along one axis of a box that wraps.
const apart = (place: number, other: number): number => {
	const half = SIZE / 2;
	return Math.abs(((place - other + SIZE + half) % SIZE) - half);
};

export const life3d: Scene = {
	name: "Life in three dimensions",
	formula:
		"a cell in a cube lives or dies by counting its twenty-six neighbours",
	steps: 26,
	code: `// a cube of cells, each alive or dead, wrapping at the
// walls. every tick, for every cell at once:

count = how many of its twenty-six neighbours are alive
if dead and count is in the rule's "born" list
  it is born
if alive and count is in the rule's "stays" list
  it stays alive
otherwise
  it is dead

// Conway's 3 and 2-or-3 die out or explode in a cube.
// rules that work, as stays / born:
//   4555     4-5 / 5
//   5766     5-7 / 6
//   clouds   13-26 / 13-14, 17-19
//   amoeba   9-26 / 5-7, 12-13, 15

// counting twenty-six neighbours for every cell is slow,
// so add up three in a row along x, then three of those
// along z, then three of those along y, and take the
// cell itself away.

// the picture: newborn cells are lit, and a cell's colour
// moves along the palette as it ages and with how many
// neighbours it has.

// sound: the note is the number of cells born that tick`,
	begin: (random, turn) => {
		// Clouds and amoeba last longest, so they come first.
		const rule = RULES[(turn + 2) % RULES.length] ?? RULES[0];
		const stays = tableOf(rule.stays);
		const born = tableOf(rule.born);
		const fill = rule.fill;
		const pace = rule.tick;
		const block = blockOf(SIZE, false);
		// How many ticks each cell has been alive; 0 is dead.
		let ages = new Uint8Array(CELLS);
		let spare = new Uint8Array(CELLS);
		// Live cells in each run of three along x, then in each three by three.
		const threes = new Uint8Array(CELLS);
		const nines = new Uint8Array(CELLS);

		// A ball of random cells around one place.
		const sow = (
			density: number,
			reach: number,
			middle: [number, number, number],
		): void => {
			for (let layer = 0; layer < SIZE; layer++) {
				for (let row = 0; row < SIZE; row++) {
					for (let column = 0; column < SIZE; column++) {
						const far = Math.hypot(
							apart(column, middle[0]),
							apart(layer, middle[1]),
							apart(row, middle[2]),
						);
						if (far < reach && random() < density) {
							const cell = column + SIZE * (row + SIZE * layer);
							ages[cell] = 1;
							block.cells[cell] = LIT;
						}
					}
				}
			}
		};
		sow(fill, rule.reach, [SIZE / 2, SIZE / 2, SIZE / 2]);

		let wait = 0;
		let ticks = 0;
		let alive = 0;
		let births = 0;
		// Where along x the newborn cells are, on average, from -1 to 1.
		let lean = 0;
		// The number alive at each of the last four ticks, and how long it has
		// only repeated them: still things and short cycles both count as
		// nothing changing.
		const lately = new Int32Array(4).fill(-1);
		let still = 0;

		const tick = (): void => {
			for (let start = 0; start < CELLS; start += SIZE) {
				for (let column = 0; column < SIZE; column++) {
					const west = start + ((column + SIZE - 1) % SIZE);
					const east = start + ((column + 1) % SIZE);
					threes[start + column] =
						Math.min(ages[west] ?? 0, 1) +
						Math.min(ages[start + column] ?? 0, 1) +
						Math.min(ages[east] ?? 0, 1);
				}
			}
			for (let layer = 0; layer < SIZE; layer++) {
				const base = layer * PLANE;
				for (let row = 0; row < SIZE; row++) {
					const north = base + ((row + SIZE - 1) % SIZE) * SIZE;
					const level = base + row * SIZE;
					const south = base + ((row + 1) % SIZE) * SIZE;
					for (let column = 0; column < SIZE; column++) {
						nines[level + column] =
							(threes[north + column] ?? 0) +
							(threes[level + column] ?? 0) +
							(threes[south + column] ?? 0);
					}
				}
			}
			let count = 0;
			let leaning = 0;
			births = 0;
			for (let layer = 0; layer < SIZE; layer++) {
				const below = ((layer + SIZE - 1) % SIZE) * PLANE;
				const level = layer * PLANE;
				const above = ((layer + 1) % SIZE) * PLANE;
				for (let place = 0; place < PLANE; place++) {
					const age = ages[level + place] ?? 0;
					const around =
						(nines[below + place] ?? 0) +
						(nines[level + place] ?? 0) +
						(nines[above + place] ?? 0) -
						Math.min(age, 1);
					const lives = (age > 0 ? stays[around] : born[around]) === 1;
					spare[level + place] = lives ? Math.min(age + 1, 200) : 0;
					// A newborn is lit; after that the colour moves along with the
					// cell's age and with how crowded it is.
					block.cells[level + place] = !lives
						? 0
						: age === 0
							? LIT
							: tone(Math.min(age / 12, 1) + around / 6);
					if (!lives) continue;
					count += 1;
					if (age > 0) continue;
					births += 1;
					leaning += place % SIZE;
				}
			}
			[ages, spare] = [spare, ages];
			lean = births > 0 ? (leaning / births / (SIZE - 1)) * 2 - 1 : 0;
			still = lately.includes(count) ? still + 1 : 0;
			lately[ticks % lately.length] = count;
			alive = count;
			ticks += 1;
		};

		return {
			picture: block,
			advance: (elapsed) => {
				wait += elapsed;
				const notes: Note[] = [];
				while (wait > pace) {
					wait -= pace;
					tick();
					if (births > 0) notes.push({ step: births % 27, pan: lean });
				}
				return notes;
			},
			label: () => `rule ${rule.name}   generation ${ticks}, ${alive} alive`,
			poke: () => {
				sow(Math.max(fill, 0.3), 6, [
					Math.floor(random() * SIZE),
					Math.floor(random() * SIZE),
					Math.floor(random() * SIZE),
				]);
				still = 0;
			},
			spent: () =>
				ticks > 0 && (alive === 0 || still > 40 || alive > CELLS * 0.6),
		};
	},
};
