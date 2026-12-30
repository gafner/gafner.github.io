// What a simulation is to the page. A scene begins a run; the run owns a
// picture, which is either a block of cells or a heap of beads, and changes
// it a little every frame. The page draws whatever the picture holds.
// Everything lives in a box that is -1 to 1 along every axis, y upward.

import type { Vec3 } from "../tessellation/plane";

// A cube of cells, `size` to a side. A cell is one byte: 0 is empty, 255
// is lit, and 1 to 254 are colours, LOOP of them to one turn through the
// three colours of the palette (so 1, 1 + LOOP / 3 and 1 + 2 * LOOP / 3
// are the three pure colours). The cell at (x, y, z) is at
// x + size * (z + size * y): a whole layer of one height is one run of
// bytes, so a stack of layers can be moved up or down in one go.
// A smooth block is not drawn as cubes: each byte is a density, and the
// surface where it passes half way (128) is drawn.
export type Block = {
	kind: "block";
	size: number;
	cells: Uint8Array;
	smooth: boolean;
};

export const LOOP = 96;
export const LIT = 255;

// The byte for a place along the colours: 0, 1 and 2 are the three pure
// colours and 3 is the first again.
export const tone = (slot: number): number =>
	1 + (((Math.round((slot * LOOP) / 3) % 254) + 254) % 254);

export const blockOf = (size: number, smooth: boolean): Block => ({
	kind: "block",
	size,
	cells: new Uint8Array(size * size * size),
	smooth,
});

// Round beads. Bead number n is at spots[4n], [4n+1], [4n+2] with radius
// spots[4n+3]; slots[n] is its place along the colours (0, 1, 2 pure, and
// anything between a blend; a negative slot is lit). Only the first
// `count` are drawn.
export type Beads = {
	kind: "beads";
	count: number;
	spots: Float32Array;
	slots: Float32Array;
};

export const MOST_BEADS = 8000;

export const beadsOf = (): Beads => ({
	kind: "beads",
	count: 0,
	spots: new Float32Array(MOST_BEADS * 4),
	slots: new Float32Array(MOST_BEADS),
});

// The line the pointer lies on: from the eye, through the place on the
// screen it is at.
export type Pointer = { eye: Vec3; ray: Vec3 };

// A sound the run asks for: a step of the scene's scale, and where it sits
// from left (-1) to right (1). The page plays only a few of them a second.
export type Note = { step: number; pan: number };

export type Run = {
	picture: Block | Beads;
	// Moves the run on by one frame of `elapsed` seconds (never more than a
	// tenth) and says what should sound.
	advance: (elapsed: number, pointer: Pointer | null) => Note[];
	// One short line about the state of the run, for the caption.
	label: () => string;
	// A click: stir it up.
	poke: () => void;
	// True once the run has nothing more to show; the page starts another.
	spent: () => boolean;
};

export type Scene = {
	name: string;
	formula: string;
	// The algorithm in plain words and pseudocode, shown on demand.
	code: string;
	// Notes to the octave on this scene's scale.
	steps: number;
	// A flat board on the middle layer of a block: looked at from straight
	// above, and not turned until it is dragged.
	flat?: boolean;
	// Begins a run. `turn` counts the runs of this scene so far, from 0, and
	// picks the variation; all randomness comes from `random`.
	begin: (random: () => number, turn: number) => Run;
};
