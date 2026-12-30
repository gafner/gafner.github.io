// Langton's ant on a flat board, with the board laid on top of its own
// past every so many steps: time runs upward, so the ant's long muddle and
// then its highway show as one shape.

import { blockOf, LIT, type Note, type Scene, tone } from "../scene";

const SIZE = 64;
const MOST_ANTS = 8;

// A rule is a word of turns, one letter for each colour a cell can be.
// `pace` is ant steps a second, `every` the steps between two layers of
// the stack, and `enough` the steps that show what the rule does.
const RULES = [
	{ word: "RL", pace: 420, every: 104, enough: 17000 },
	{ word: "LLRR", pace: 2600, every: 650, enough: 150000 },
	{ word: "RLR", pace: 1200, every: 300, enough: 70000 },
	{ word: "LRRRRRLLR", pace: 2400, every: 600, enough: 140000 },
	{ word: "RRLLLRLLLRRR", pace: 1600, every: 400, enough: 95000 },
] as const;

// The four ways an ant can face, as steps along the columns and the rows.
// Each is a right turn from the one before.
const ALONG = [1, 0, -1, 0] as const;
const ACROSS = [0, 1, 0, -1] as const;

type Ant = { column: number; row: number; facing: number };

export const antStack: Scene = {
	name: "Langton's ant, step on step",
	formula:
		"turn right on white, left on black, flip the cell, step; time runs upward",
	steps: 4,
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
// time two cells further along a diagonal.

// with more colours the rule is a word such as LLRR:
// the cell's colour picks the letter, the ant turns that
// way, and the colour goes up by one (the last wraps to
// the first).

// the picture: every so many steps the whole stack of
// boards moves down one layer and the present board is
// laid on top, so the height of a thing is its age.
// cells the ant has just walked on are lit, and so is the
// ant, on the top.

// sound: the note is where the ant is as each layer is laid`,
	begin: (random, turn) => {
		const rule = RULES[turn % RULES.length] ?? RULES[0];
		const colours = rule.word.length;
		const block = blockOf(SIZE, false);
		const layer = SIZE * SIZE;
		const top = layer * (SIZE - 1);
		// The colour number of each cell; 0 is the white it starts as.
		const board = new Uint8Array(layer);
		// Cells an ant has stood on since the last layer was laid.
		const fresh = new Uint8Array(layer);
		const ants: Ant[] = [{ column: SIZE / 2, row: SIZE / 2, facing: 3 }];
		let wait = 0;
		let steps = 0;

		// The present board goes on the top layer, with or without the ants.
		// Cells just walked on are lit, so each layer of the stack keeps the
		// path the ant took while it was the top.
		const paint = (withAnts: boolean): void => {
			for (let cell = 0; cell < layer; cell++) {
				const colour = board[cell] ?? 0;
				block.cells[top + cell] =
					colour === 0
						? 0
						: fresh[cell] === 1
							? LIT
							: tone(((colour - 1) * 3) / Math.max(colours - 1, 1));
			}
			if (!withAnts) return;
			for (const ant of ants) {
				block.cells[top + ant.column + SIZE * ant.row] = LIT;
			}
		};

		const step = (ant: Ant): void => {
			const cell = ant.column + SIZE * ant.row;
			const colour = board[cell] ?? 0;
			ant.facing = (ant.facing + (rule.word[colour] === "R" ? 1 : 3)) % 4;
			board[cell] = (colour + 1) % colours;
			fresh[cell] = 1;
			ant.column = (ant.column + (ALONG[ant.facing] ?? 0) + SIZE) % SIZE;
			ant.row = (ant.row + (ACROSS[ant.facing] ?? 0) + SIZE) % SIZE;
		};

		return {
			picture: block,
			advance: (elapsed) => {
				wait += elapsed;
				const rounds = Math.floor(wait * rule.pace);
				wait -= rounds / rule.pace;
				const notes: Note[] = [];
				for (let round = 0; round < rounds; round++) {
					for (const ant of ants) step(ant);
					steps += 1;
					if (steps % rule.every !== 0) continue;
					// The board as it is now, without the ants, becomes the past.
					paint(false);
					block.cells.copyWithin(0, layer);
					fresh.fill(0);
					const first = ants[0];
					if (!first) continue;
					notes.push({
						step: Math.floor(first.column / 8) + first.facing,
						pan: (first.column / (SIZE - 1)) * 2 - 1,
					});
				}
				paint(true);
				return notes;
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
