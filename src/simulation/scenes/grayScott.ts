// Gray-Scott reaction and diffusion: an eater that lives on a food. Both
// spread, the food faster; where the eater is thick it eats the food
// around it bare and has to move on, and that alone draws spots, tubes
// and sheets.

import { blockOf, type Note, type Scene } from "../scene";

const SIZE = 56;
const LAYER = SIZE * SIZE;
const CELLS = SIZE * LAYER;
// How fast each spreads to the six cells around; the food at twice the
// speed of the eater. Six times either must stay under 1.
const FOOD_SPREAD = 0.09;
const EATER_SPREAD = 0.045;
// Steps a second, and the most in one frame.
const RATE = 240;
const MOST_STEPS = 6;
// The eater is about 0.4 inside a pattern and 0 outside: the drawn
// surface is where it passes this.
const SURFACE = 0.16;
const TO_BYTE = 128 / SURFACE;
// Fewer bytes than this changing in a frame counts as standing still.
const QUIET = 12;
const NOTE_GAP = 0.6;

const KINDS = [
	{ name: "tubes", feed: 0.03, kill: 0.064 },
	{ name: "blobs", feed: 0.022, kill: 0.059 },
	{ name: "sponge", feed: 0.05, kill: 0.065 },
	{ name: "restless", feed: 0.02, kill: 0.055 },
] as const;

export const grayScott: Scene = {
	name: "Reaction and diffusion",
	formula: "an eater spreads slowly and eats a food that spreads fast",
	steps: 5,
	code: `// two amounts in every cell: food and eater. every step,
// for every cell at once:

eaten = food * eater * eater
food  += spread of food  - eaten + feed * (1 - food)
eater += spread of eater + eaten - (feed + kill) * eater

// spread: the sum of the six cells around, less six
// times the cell itself, times a speed. the food spreads
// twice as fast as the eater.

// two eaters and a food make three eaters, so the eater
// grows where it is thick. it eats its own ground bare,
// and lives on only at its edges, where food still
// drifts in. feed and kill decide whether that leaves
// spots, tubes or sheets. the walls hold no food.

// the picture: the surface where the eater passes 0.16

// sound: the note is how much of the box the eater fills`,
	begin: (random, turn) => {
		const kind = KINDS[turn % KINDS.length] ?? KINDS[0];
		const block = blockOf(SIZE, true);
		let food = new Float32Array(CELLS);
		let eater = new Float32Array(CELLS);
		let foodNext = new Float32Array(CELLS);
		let eaterNext = new Float32Array(CELLS);
		// Food everywhere but in the walls, which stay bare in both copies
		// because a step never writes them: the pattern keeps clear of them.
		for (let layer = 1; layer < SIZE - 1; layer++) {
			for (let row = 1; row < SIZE - 1; row++) {
				const from = 1 + SIZE * (row + SIZE * layer);
				food.fill(1, from, from + SIZE - 2);
			}
		}

		// Balls with their middles where `along` says on each axis, `reach`
		// cells across the half, each cell of them set to so much eater and so
		// much food.
		const balls = (
			count: number,
			reach: number,
			along: () => number,
			eaters: number,
			foods: number,
		): void => {
			for (let blob = 0; blob < count; blob++) {
				const middle = along() + SIZE * along() + LAYER * along();
				for (let layer = -reach; layer <= reach; layer++) {
					for (let row = -reach; row <= reach; row++) {
						for (let column = -reach; column <= reach; column++) {
							if (Math.hypot(layer, row, column) > reach) continue;
							const cell = middle + column + SIZE * row + LAYER * layer;
							eater[cell] = eaters;
							food[cell] = foods;
						}
					}
				}
			}
		};
		const anywhere = (): number => 8 + Math.floor(random() * (SIZE - 16));
		// Near one wall or the one facing it, so that the ball fills a corner.
		const cornered = (): number => (random() < 0.5 ? 16 : SIZE - 17);
		// A little eater to start from, on ground it has half eaten.
		balls(4, 3, anywhere, 0.5, 0.25);

		const step = (): void => {
			const { feed } = kind;
			const loss = kind.feed + kind.kill;
			for (let layer = 1; layer < SIZE - 1; layer++) {
				for (let row = 1; row < SIZE - 1; row++) {
					const from = 1 + SIZE * (row + SIZE * layer);
					for (let cell = from; cell < from + SIZE - 2; cell++) {
						const here = food[cell] ?? 0;
						const lives = eater[cell] ?? 0;
						const eaten = here * lives * lives;
						foodNext[cell] =
							here +
							FOOD_SPREAD *
								((food[cell - 1] ?? 0) +
									(food[cell + 1] ?? 0) +
									(food[cell - SIZE] ?? 0) +
									(food[cell + SIZE] ?? 0) +
									(food[cell - LAYER] ?? 0) +
									(food[cell + LAYER] ?? 0) -
									6 * here) -
							eaten +
							feed * (1 - here);
						eaterNext[cell] =
							lives +
							EATER_SPREAD *
								((eater[cell - 1] ?? 0) +
									(eater[cell + 1] ?? 0) +
									(eater[cell - SIZE] ?? 0) +
									(eater[cell + SIZE] ?? 0) +
									(eater[cell - LAYER] ?? 0) +
									(eater[cell + LAYER] ?? 0) -
									6 * lives) +
							eaten -
							loss * lives;
					}
				}
			}
			[food, foodNext] = [foodNext, food];
			[eater, eaterNext] = [eaterNext, eater];
		};

		let clock = 0;
		let owed = 0;
		let steps = 0;
		// How many cells are inside the surface, and for how long the picture
		// has stood still.
		let inside = 0;
		let still = 0;
		let sinceNote = 0;

		// Writes the eater out as densities and counts what changed.
		const show = (): number => {
			const { cells } = block;
			let changed = 0;
			let count = 0;
			for (let cell = 0; cell < CELLS; cell++) {
				const dense = Math.min((eater[cell] ?? 0) * TO_BYTE, 255) | 0;
				if (dense !== cells[cell]) changed += 1;
				if (dense >= 128) count += 1;
				cells[cell] = dense;
			}
			inside = count;
			return changed;
		};

		return {
			picture: block,
			advance: (elapsed) => {
				clock += elapsed;
				owed = Math.min(owed + elapsed * RATE, MOST_STEPS);
				while (owed >= 1) {
					owed -= 1;
					steps += 1;
					step();
				}
				still = show() < QUIET ? still + elapsed : 0;
				sinceNote += elapsed;
				if (sinceNote < NOTE_GAP || inside === 0) return [];
				sinceNote = 0;
				const notes: Note[] = [
					{ step: Math.round((120 * inside) / CELLS) % 15, pan: 0 },
				];
				return notes;
			},
			label: () =>
				`${kind.name}, feed ${kind.feed} kill ${kind.kill}   step ${steps}, ${Math.round((100 * inside) / CELLS)}% eater`,
			// A big bite out of a corner of the pattern, which grows back into
			// it, and a little new eater in case nothing was left.
			poke: () => {
				balls(1, 15, cornered, 0, 1);
				balls(2, 3, anywhere, 0.5, 0.25);
				still = 0;
			},
			// Died out, or settled.
			spent: () => clock > 2 && (inside === 0 || still > 5),
		};
	},
};
