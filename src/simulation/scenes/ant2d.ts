// Langton's ant as it is usually seen: one flat board, looked at from
// straight above.

import { blockOf, LIT, type Note, type Scene, tone } from "../scene";

const SIZE = 96;
const MOST_ANTS = 8;

// A rule is a word of turns, one letter for each colour a cell can be.
// `pace` is ant steps a second and `enough` the steps that show what the
// rule does.
const RULES = [
	{ word: "RL", pace: 420, enough: 22000 },
	{ word: "LLRR", pace: 2600, enough: 150000 },
	{ word: "RLR", pace: 1200, enough: 70000 },
	{ word: "LRRRRRLLR", pace: 2400, enough: 140000 },
	{ word: "RRLLLRLLLRRR", pace: 1600, enough: 95000 },
] as const;

// The four ways an ant can face, as steps along the columns and the rows.
// Each is a right turn from the one before.
const ALONG = [1, 0, -1, 0] as const;
const ACROSS = [0, 1, 0, -1] as const;

type Ant = { column: number; row: number; facing: number };

export const ant2d: Scene = {
	name: "Langton's ant",
	formula: "turn right on white, left on black, flip the cell, step",
	steps: 4,
	flat: true,
	code: `// a flat board of cells, all white, and one ant.
// every step:

if the ant's cell is white
  turn right
if it is black
  turn left
flip the cell
step forward

// for about ten thousand steps it makes a muddle. then,
// with nothing changed in the rule, it starts to build a
// "highway": the same 104 steps again and again, each
// time two cells further along a diagonal. nobody has
// proved that it always must.

// with more colours the rule is a word such as LLRR:
// the cell's colour picks the letter, the ant turns that
// way, and the colour goes up by one (the last wraps to
// the first).

// sound: the note is the way the ant faces and where it is`,
	begin: (random, turn) => {
		const rule = RULES[turn % RULES.length] ?? RULES[0];
		const colours = rule.word.length;
		const block = blockOf(SIZE, false);
		const layer = SIZE * SIZE;
		// The one layer of the block the board is shown on.
		const shown = layer * (SIZE / 2);
		// The colour number of each cell; 0 is the white it starts as.
		const board = new Uint8Array(layer);
		const ants: Ant[] = [{ column: SIZE / 2, row: SIZE / 2, facing: 3 }];
		let wait = 0;
		let steps = 0;
		let sung = 0;

		const paint = (cell: number): void => {
			const colour = board[cell] ?? 0;
			block.cells[shown + cell] =
				colour === 0 ? 0 : tone(((colour - 1) * 3) / Math.max(colours - 1, 1));
		};

		const step = (ant: Ant): void => {
			const cell = ant.column + SIZE * ant.row;
			const colour = board[cell] ?? 0;
			ant.facing = (ant.facing + (rule.word[colour] === "R" ? 1 : 3)) % 4;
			board[cell] = (colour + 1) % colours;
			paint(cell);
			ant.column = (ant.column + (ALONG[ant.facing] ?? 0) + SIZE) % SIZE;
			ant.row = (ant.row + (ACROSS[ant.facing] ?? 0) + SIZE) % SIZE;
		};

		return {
			picture: block,
			advance: (elapsed) => {
				wait += elapsed;
				const rounds = Math.floor(wait * rule.pace);
				wait -= rounds / rule.pace;
				// The cells the ants stood on last frame go back to their colour.
				for (const ant of ants) paint(ant.column + SIZE * ant.row);
				for (let round = 0; round < rounds; round++) {
					for (const ant of ants) step(ant);
					steps += 1;
				}
				for (const ant of ants) {
					block.cells[shown + ant.column + SIZE * ant.row] = LIT;
				}
				sung += elapsed;
				const first = ants[0];
				if (!first || sung < 0.25) return [];
				sung = 0;
				const note: Note = {
					step: Math.floor(first.column / 12) + first.facing,
					pan: (first.column / (SIZE - 1)) * 2 - 1,
				};
				return [note];
			},
			label: () =>
				`rule ${rule.word}   step ${steps}, ${ants.length} ${ants.length === 1 ? "ant" : "ants"}`,
			poke: () => {
				if (ants.length >= MOST_ANTS) return;
				ants.push({
					column: Math.floor(random() * SIZE),
					row: Math.floor(random() * SIZE),
					facing: Math.floor(random() * 4),
				});
			},
			spent: () => steps > rule.enough,
		};
	},
};
