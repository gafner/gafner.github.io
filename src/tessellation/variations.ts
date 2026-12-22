// What a honeycomb is built of, and a way to make any number of them. A
// honeycomb is drawn as its edges; everything here is a way of dressing an
// edge. The numbers are kept small enough that nothing reaches the line the
// eye flies along.

import { createRandom } from "../random";

export type Solid = {
	// Thickness of the edges.
	radius: number;
	// How much an edge swells and thins along its length, and how many
	// swellings there are between its middle and its end.
	bead: number;
	beads: number;
	// Balls on the corners of the cells and on the middles of the edges.
	ball: number;
	mid: number;
	// How far the parts melt into each other where they meet.
	melt: number;
	fog: number;
	// How fast the colours change with distance.
	flow: number;
	// The lens: small is wide.
	focal: number;
	palette: number;
};

export const variationsOf = (
	count: number,
	palettes: number,
	seed: number,
): Solid[] => {
	const random = createRandom(seed);
	const between = (low: number, high: number): number =>
		low + (high - low) * random();
	const maybe = (chance: number, low: number, high: number): number =>
		random() < chance ? between(low, high) : 0;
	return Array.from({ length: count }, () => ({
		radius: 0.008 + 0.062 * random() ** 2,
		bead: maybe(0.55, 0.25, 0.7),
		beads: 1 + Math.floor(random() * 5),
		ball: maybe(0.7, 0.06, 0.26),
		mid: maybe(0.5, 0.04, 0.15),
		melt: maybe(0.75, 0.04, 0.2),
		fog: between(0.16, 0.42),
		flow: maybe(0.7, 0.1, 0.5),
		focal: between(0.5, 1.05),
		palette: Math.floor(random() * palettes),
	}));
};
