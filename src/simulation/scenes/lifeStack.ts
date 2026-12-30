// The Game of Life on a flat board, with every generation laid on top of
// the last: time runs upward, so a glider becomes a slanting rod and a
// blinker a column of crosses.

import { blockOf, LIT, type Note, type Scene, tone } from "../scene";

const SIZE = 64;
const TICK = 0.07;

// Rules as the neighbour counts that bring a dead cell to life and that
// keep a live one alive.
const RULES = [
	{ name: "Conway's Life, B3/S23", born: [3], stays: [2, 3], fill: 0.3 },
	{ name: "HighLife, B36/S23", born: [3, 6], stays: [2, 3], fill: 0.3 },
	{ name: "Maze, B3/S12345", born: [3], stays: [1, 2, 3, 4, 5], fill: 0.04 },
	{
		name: "Day and Night, B3678/S34678",
		born: [3, 6, 7, 8],
		stays: [3, 4, 6, 7, 8],
		fill: 0.5,
	},
] as const;

export const lifeStack: Scene = {
	name: "Life, generation on generation",
	formula:
		"a cell lives or dies by counting its eight neighbours; time runs upward",
	steps: 8,
	code: `// a flat board of cells, each alive or dead. every tick,
// for every cell at once:

count = how many of its eight neighbours are alive
if dead and count is 3
  it is born
if alive and count is 2 or 3
  it stays alive
otherwise
  it is dead

// the picture: the whole stack of boards moves down one
// layer and the new board is laid on top, so the height
// of a thing is its age. a glider moves one cell every
// four ticks and shows as a slanting rod.

// sound: the note is the number of cells born that tick`,
	begin: (random, turn) => {
		const rule = RULES[turn % RULES.length] ?? RULES[0];
		const block = blockOf(SIZE, false);
		const layer = SIZE * SIZE;
		// How many ticks each cell has been alive; 0 is dead.
		let board = new Uint8Array(layer);
		let spare = new Uint8Array(layer);
		const sow = (fill: number, reach: number): void => {
			const middle = SIZE / 2;
			const [left, top] = [
				Math.floor(random() * SIZE),
				Math.floor(random() * SIZE),
			];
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
			// The stack moves down a layer and the new board goes on top: young
			// cells in the first colour, old ones further along.
			block.cells.copyWithin(0, layer);
			const top = layer * (SIZE - 1);
			for (let cell = 0; cell < layer; cell++) {
				const age = board[cell] ?? 0;
				block.cells[top + cell] = age === 0 ? 0 : tone(Math.min(age / 12, 2));
			}
			// The layer below loses its lit newborns.
			for (let cell = top - layer; cell < top; cell++) {
				if (block.cells[cell] === LIT) block.cells[cell] = tone(0);
			}
			for (let cell = 0; cell < layer; cell++) {
				if (board[cell] === 1) block.cells[top + cell] = LIT;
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
				sow(0.45, 7);
				still = 0;
			},
			spent: () => ticks > 0 && (alive === 0 || still > 90),
		};
	},
};
