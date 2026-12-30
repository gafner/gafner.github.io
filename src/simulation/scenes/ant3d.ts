// Langton's ant let loose in a cube. It keeps a heading and a sense of
// which way is up, so it can turn right and left and also pitch up and
// down; the trail it leaves stays.

import { blockOf, LIT, type Note, type Scene, tone } from "../scene";

const SIZE = 48;
const CELLS = SIZE * SIZE * SIZE;
const MOST_ANTS = 6;
const LETTERS = "RLUD";

// A rule is a word of turns, one letter for each colour a cell can be,
// and `pace` is ant steps a second: enough to build something in half a
// minute.
const RULES = [
	{ word: "RULD", pace: 3000 },
	{ word: "RLUD", pace: 2600 },
	{ word: "RLU", pace: 2800 },
	{ word: "RUDL", pace: 5500 },
] as const;

type Way = [number, number, number];
type Ant = { column: number; layer: number; row: number; ahead: Way; up: Way };

const cross = (first: Way, second: Way): Way => [
	first[1] * second[2] - first[2] * second[1],
	first[2] * second[0] - first[0] * second[2],
	first[0] * second[1] - first[1] * second[0],
];

const opposite = (way: Way): Way => [-way[0], -way[1], -way[2]];

// R and L turn about the ant's up; U and D pitch, so the old up or down
// becomes the heading and up changes to match.
const turn = (ant: Ant, letter: string): void => {
	const { ahead, up } = ant;
	if (letter === "R") {
		ant.ahead = cross(ahead, up);
		return;
	}
	if (letter === "L") {
		ant.ahead = cross(up, ahead);
		return;
	}
	if (letter === "U") {
		ant.ahead = up;
		ant.up = opposite(ahead);
		return;
	}
	ant.ahead = opposite(up);
	ant.up = ahead;
};

const placeOf = (ant: Ant): number =>
	ant.column + SIZE * (ant.row + SIZE * ant.layer);

export const ant3d: Scene = {
	name: "An ant in three dimensions",
	formula:
		"the cell's colour says turn right, left, up or down; recolour it, step",
	steps: 6,
	code: `// a cube of cells, all empty (colour 0), wrapping at the
// walls, and one ant that knows which way it is heading
// and which way is up for it. the rule is a word such as
// RLUD, one letter for each colour. every step:

letter = the rule's letter for the colour of the ant's cell
if R or L
  turn right or left, about the ant's own up
if U
  pitch up: the heading becomes the old up,
  and up becomes the old backward
if D
  pitch down: the heading becomes the old down,
  and up becomes the old heading
the cell's colour goes up by one (the last wraps to empty)
step forward

// nothing here is random. some words build a tight knot,
// some a slab, and some settle into a highway that runs
// off through the wall and comes back in the other side.

// the picture: a cell is drawn in its colour, the ant lit.

// sound: the note is the way the ant last turned and how
// high it is`,
	begin: (random, turnOf) => {
		const rule = RULES[turnOf % RULES.length] ?? RULES[0];
		const colours = rule.word.length;
		const block = blockOf(SIZE, false);
		// The colour number of each cell; 0 is empty.
		const board = new Uint8Array(CELLS);
		const middle = SIZE / 2;
		const ants: Ant[] = [
			{
				column: middle,
				layer: middle,
				row: middle,
				ahead: [1, 0, 0],
				up: [0, 1, 0],
			},
		];
		let wait = 0;
		let steps = 0;
		let full = 0;
		let turned = 0;

		const byteOf = (colour: number): number =>
			colour === 0 ? 0 : tone(((colour - 1) * 3) / Math.max(colours - 1, 1));

		const step = (ant: Ant): void => {
			const cell = placeOf(ant);
			const colour = board[cell] ?? 0;
			const letter = rule.word[colour] ?? "R";
			turn(ant, letter);
			turned = LETTERS.indexOf(letter);
			const next = (colour + 1) % colours;
			board[cell] = next;
			block.cells[cell] = byteOf(next);
			if (colour === 0) full += 1;
			if (next === 0) full -= 1;
			ant.column = (ant.column + ant.ahead[0] + SIZE) % SIZE;
			ant.layer = (ant.layer + ant.ahead[1] + SIZE) % SIZE;
			ant.row = (ant.row + ant.ahead[2] + SIZE) % SIZE;
		};

		return {
			picture: block,
			advance: (elapsed) => {
				// The cells the ants were lit on go back to their own colours.
				for (const ant of ants) {
					const cell = placeOf(ant);
					block.cells[cell] = byteOf(board[cell] ?? 0);
				}
				wait += elapsed;
				const rounds = Math.floor(wait * rule.pace);
				wait -= rounds / rule.pace;
				for (let round = 0; round < rounds; round++) {
					for (const ant of ants) step(ant);
				}
				steps += rounds;
				for (const ant of ants) block.cells[placeOf(ant)] = LIT;
				const first = ants[0];
				if (!first || rounds === 0) return [];
				const note: Note = {
					step: turned + Math.floor((first.layer * 6) / SIZE),
					pan: (first.column / (SIZE - 1)) * 2 - 1,
				};
				return [note];
			},
			label: () =>
				`rule ${rule.word}   step ${steps}, ${((full / CELLS) * 100).toFixed(1)}% full`,
			poke: () => {
				if (ants.length >= MOST_ANTS) return;
				const axis = Math.floor(random() * 3);
				const sign = random() < 0.5 ? -1 : 1;
				const ahead: Way = [0, 0, 0];
				const up: Way = [0, 0, 0];
				ahead[axis] = sign;
				up[(axis + 1) % 3] = 1;
				ants.push({
					column: Math.floor(random() * SIZE),
					layer: Math.floor(random() * SIZE),
					row: Math.floor(random() * SIZE),
					ahead,
					up,
				});
			},
			spent: () => full > CELLS * 0.2,
		};
	},
};
