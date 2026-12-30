// The abelian sandpile in a cube: a cell holds up to five grains, and one
// with six gives a grain to each of its six neighbours. A big heap on one
// cell relaxes into a ball with a pattern inside, so only half is drawn.

import { blockOf, LIT, type Note, type Scene, tone } from "../scene";

const SIZE = 64;
const PLANE = SIZE * SIZE;
const CELLS = SIZE * PLANE;
const MIDDLE = SIZE / 2;
// A cell with this many grains topples.
const FULL = 6;
// The most topplings in one frame, whatever the pace asks for.
const MOST = 60000;

// Each variation: where the grains go, as columns off the middle; how many
// start on each place; how many more each gets every second, up to `most`
// in all; and how many topplings a second are worked through.
const KINDS = [
	{ name: "one heap", places: [0], heap: 350000, feed: 0, most: 0, pace: 1e6 },
	{
		name: "two heaps",
		places: [-9, 9],
		heap: 150000,
		feed: 0,
		most: 0,
		pace: 8e5,
	},
	{
		name: "a steady trickle",
		places: [0],
		heap: 0,
		feed: 10000,
		most: 350000,
		pace: 3e6,
	},
] as const;

export const sandpile: Scene = {
	name: "Sandpile",
	formula: "a cell with six grains gives one to each of its six neighbours",
	steps: 6,
	code: `// a cube of cells, each holding some grains of sand,
// and a heap of hundreds of thousands on the middle cell.
// again and again, for any cell that is too full:

if a cell holds 6 grains or more
  it topples: it loses 6,
  and each of its 6 neighbours gains 1
  (a grain pushed out through a wall is lost)

// a toppling can overfill the neighbours, which topple in
// turn: an avalanche. it always ends, and the pile it
// ends as does not depend on the order the cells were
// toppled in. that is what "abelian" means here.

// cells waiting to topple are kept in a queue, and only
// so many are toppled each frame, so the avalanche can be
// watched.

// the picture: the pattern is inside, so only half of the
// cube is drawn. a cell's colour is its number of grains,
// 0 to 5; a cell still too full is lit.

// sound: the note rises with the number of cells waiting
// to topple`,
	begin: (random, turn) => {
		const kind = KINDS[turn % KINDS.length] ?? KINDS[0];
		const block = blockOf(SIZE, false);
		const grains = new Int32Array(CELLS);
		// Cells that have ever held a grain: the pile, as against the air.
		const reached = new Uint8Array(CELLS);
		// The cells waiting to topple, as a ring: each is in it at most once.
		const queue = new Int32Array(CELLS);
		const queued = new Uint8Array(CELLS);
		let head = 0;
		let waiting = 0;
		let dropped = 0;
		let topplings = 0;
		let owed = 0;
		let feeding = 0;
		let frames = 0;
		// The column of the last cell to topple, for where the note sits.
		let last = MIDDLE;

		const give = (cell: number, count: number): void => {
			const held = (grains[cell] ?? 0) + count;
			grains[cell] = held;
			reached[cell] = 1;
			if (held < FULL || queued[cell] === 1) return;
			queued[cell] = 1;
			queue[(head + waiting) % CELLS] = cell;
			waiting += 1;
		};

		const drop = (cell: number, count: number): void => {
			give(cell, count);
			dropped += count;
		};

		const topple = (): void => {
			const cell = queue[head] ?? 0;
			head = (head + 1) % CELLS;
			waiting -= 1;
			queued[cell] = 0;
			const column = cell % SIZE;
			const row = Math.floor(cell / SIZE) % SIZE;
			const layer = Math.floor(cell / PLANE);
			if (column > 0) give(cell - 1, 1);
			if (column < SIZE - 1) give(cell + 1, 1);
			if (row > 0) give(cell - SIZE, 1);
			if (row < SIZE - 1) give(cell + SIZE, 1);
			if (layer > 0) give(cell - PLANE, 1);
			if (layer < SIZE - 1) give(cell + PLANE, 1);
			// Taking the six away last puts the cell back in the queue if it
			// is still too full.
			give(cell, -FULL);
			last = column;
		};

		// Only the half of the cube with z up to the middle is drawn.
		const paint = (): void => {
			for (let layer = 0; layer < SIZE; layer++) {
				for (let row = 0; row <= MIDDLE; row++) {
					const start = SIZE * (row + SIZE * layer);
					for (let column = 0; column < SIZE; column++) {
						const cell = start + column;
						const held = grains[cell] ?? 0;
						block.cells[cell] =
							reached[cell] === 0 ? 0 : held >= FULL ? LIT : tone(held / 2);
					}
				}
			}
		};

		const middleOf = (offset: number): number =>
			MIDDLE + offset + SIZE * (MIDDLE + SIZE * MIDDLE);
		for (const offset of kind.places) drop(middleOf(offset), kind.heap);
		paint();

		return {
			picture: block,
			advance: (elapsed) => {
				frames += 1;
				// The trickle: whole grains only, the rest carried over.
				feeding += dropped < kind.most ? kind.feed * elapsed : 0;
				const fed = Math.floor(feeding);
				feeding -= fed;
				if (fed > 0) {
					for (const offset of kind.places) drop(middleOf(offset), fed);
				}
				owed = Math.min(owed + kind.pace * elapsed, MOST);
				const budget = Math.min(Math.floor(owed), MOST);
				let toppled = 0;
				while (toppled < budget && waiting > 0) {
					topple();
					toppled += 1;
				}
				owed = waiting > 0 ? owed - toppled : 0;
				topplings += toppled;
				if (toppled === 0) return [];
				paint();
				if (frames % 8 !== 0) return [];
				const note: Note = {
					step: Math.round(Math.log2(1 + waiting)),
					pan: (last / (SIZE - 1)) * 2 - 1,
				};
				return [note];
			},
			label: () =>
				`${kind.name}   ${dropped} grains, ${topplings} topplings, ${waiting} waiting`,
			poke: () => {
				// Somewhere in the drawn half, away from the walls.
				const column = 12 + Math.floor(random() * (SIZE - 24));
				const layer = 12 + Math.floor(random() * (SIZE - 24));
				const row = 12 + Math.floor(random() * (MIDDLE - 12));
				drop(column + SIZE * (row + SIZE * layer), 4000);
				paint();
			},
			spent: () => waiting === 0 && dropped >= kind.most && topplings > 0,
		};
	},
};
