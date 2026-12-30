// The Game of Life as it is usually seen: one flat board, looked at from
// straight above.

import { blockOf, LIT, type Note, type Scene, tone } from "../scene";

const SIZE = 96;
const TICK = 0.08;

// Rules as the neighbour counts that bring a dead cell to life and that
// keep a live one alive.
const RULES = [
	{ name: "Conway's Life, B3/S23", born: [3], stays: [2, 3], fill: 0.3 },
	{ name: "HighLife, B36/S23", born: [3, 6], stays: [2, 3], fill: 0.3 },
	{ name: "Maze, B3/S12345", born: [3], stays: [1, 2, 3, 4, 5], fill: 0.02 },
	{
		name: "Day and Night, B3678/S34678",
		born: [3, 6, 7, 8],
		stays: [3, 4, 6, 7, 8],
		fill: 0.5,
	},
] as const;

export const life2d: Scene = {
	name: "The Game of Life",
	formula: "a cell lives or dies by counting its eight neighbours",
	steps: 8,
	flat: true,
	code: `// a flat board of cells, each alive or dead. every tick,
// for every cell at once:

count = how many of its eight neighbours are alive
if dead and count is 3
  it is born
if alive and count is 2 or 3
  it stays alive
otherwise
  it is dead

// nothing else. gliders, blinkers and the rest are not in
// the rule; they are what the rule does.

// the picture: a cell just born is lit, and a cell's
// colour moves on as it grows old

// sound: the note is the number of cells born that tick`,
	begin: (random, turn) => {
		const rule = RULES[turn % RULES.length] ?? RULES[0];
		const block = blockOf(SIZE, false);
		const layer = SIZE * SIZE;
		// The one layer of the block the board is shown on.
		const shown = layer * (SIZE / 2);
		// How many ticks each cell has been alive; 0 is dead.
		let board = new Uint8Array(layer);
		let spare = new Uint8Array(layer);
		// Fills a square patch of the board, `reach` cells each way from a
		// place picked at random, or the whole board.
		const sow = (fill: number, reach: number): void => {
			const middle = SIZE / 2;
			const left = Math.floor(random() * SIZE);
			const top = Math.floor(random() * SIZE);
			for (let row = 0; row < SIZE; row++) {
				for (let column = 0; column < SIZE; column++) {
					const near =
						reach >= middle ||
						(Math.abs(((column - left + SIZE + middle) % SIZE) - middle) <
							reach &&
							Math.abs(((row - top + SIZE + middle) % SIZE) - middle) < reach);
					if (near && random() < fill) board[column + SIZE * row] = 1;
				}
			}
		};
		sow(rule.fill, SIZE);
		let wait = 0;
		let ticks = 0;
		let alive = 0;
		let born = 0;
		// How long the number alive has stood still.
		let still = 0;

		const tick = (): void => {
			born = 0;
			let count = 0;
			for (let row = 0; row < SIZE; row++) {
				const above = ((row + SIZE - 1) % SIZE) * SIZE;
				const level = row * SIZE;
				const below = ((row + 1) % SIZE) * SIZE;
				for (let column = 0; column < SIZE; column++) {
					const west = (column + SIZE - 1) % SIZE;
					const east = (column + 1) % SIZE;
					const around =
						Math.min(board[above + west] ?? 0, 1) +
						Math.min(board[above + column] ?? 0, 1) +
						Math.min(board[above + east] ?? 0, 1) +
						Math.min(board[level + west] ?? 0, 1) +
						Math.min(board[level + east] ?? 0, 1) +
						Math.min(board[below + west] ?? 0, 1) +
						Math.min(board[below + column] ?? 0, 1) +
						Math.min(board[below + east] ?? 0, 1);
					const age = board[level + column] ?? 0;
					const lives =
						age > 0
							? (rule.stays as readonly number[]).includes(around)
							: (rule.born as readonly number[]).includes(around);
					spare[level + column] = lives ? Math.min(age + 1, 200) : 0;
					if (lives) count += 1;
					if (lives && age === 0) born += 1;
				}
			}
			[board, spare] = [spare, board];
			still = count === alive ? still + 1 : 0;
			alive = count;
			ticks += 1;
			for (let cell = 0; cell < layer; cell++) {
				const age = board[cell] ?? 0;
				block.cells[shown + cell] =
					age === 0 ? 0 : age === 1 ? LIT : tone(Math.min(age / 12, 2));
			}
		};

		return {
			picture: block,
			advance: (elapsed) => {
				wait += elapsed;
				const notes: Note[] = [];
				while (wait > TICK) {
					wait -= TICK;
					tick();
					if (born > 0 && ticks % 2 === 0) {
						notes.push({ step: born % 17, pan: 0 });
					}
				}
				return notes;
			},
			label: () => `${rule.name}   generation ${ticks}, ${alive} alive`,
			poke: () => {
				sow(0.45, 8);
				still = 0;
			},
			spent: () => ticks > 0 && (alive === 0 || still > 90),
		};
	},
};
