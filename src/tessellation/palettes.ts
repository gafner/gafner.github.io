// The sets of colours the tessellation and simulation pages paint with.

import type { Vec3 } from "./plane";

export type Colour = Vec3;

// A set of colours: three for the faces, one for lines and gaps, one for
// dots, and the ground the hyperbolic disk or a honeycomb sits on. A click
// moves a scene on to the next set.
export type Palette = {
	faces: [Colour, Colour, Colour];
	ink: Colour;
	dot: Colour;
	ground: Colour;
};

export const PALETTES: Palette[] = [
	// Poster: orange, magenta and mustard on cream.
	{
		faces: [
			[0.95, 0.45, 0.1],
			[0.85, 0.1, 0.45],
			[0.93, 0.72, 0.15],
		],
		ink: [0.2, 0.08, 0.05],
		dot: [0.96, 0.9, 0.76],
		ground: [0.96, 0.9, 0.76],
	},
	// Kitchen: avocado, harvest gold and burnt orange.
	{
		faces: [
			[0.45, 0.52, 0.15],
			[0.89, 0.66, 0.13],
			[0.8, 0.35, 0.1],
		],
		ink: [0.22, 0.13, 0.06],
		dot: [0.95, 0.89, 0.74],
		ground: [0.95, 0.89, 0.74],
	},
	// Ballroom: purple, hot pink and turquoise on night.
	{
		faces: [
			[0.42, 0.15, 0.6],
			[0.97, 0.3, 0.55],
			[0.1, 0.7, 0.68],
		],
		ink: [0.12, 0.05, 0.2],
		dot: [0.98, 0.83, 0.3],
		ground: [0.12, 0.05, 0.2],
	},
	// Cartoon: yellow, blue and red.
	{
		faces: [
			[0.98, 0.83, 0.1],
			[0.1, 0.35, 0.75],
			[0.88, 0.18, 0.15],
		],
		ink: [0.1, 0.1, 0.25],
		dot: [0.97, 0.93, 0.82],
		ground: [0.97, 0.93, 0.82],
	},
	// Lava lamp.
	{
		faces: [
			[0.95, 0.3, 0.12],
			[0.98, 0.62, 0.1],
			[0.4, 0.08, 0.3],
		],
		ink: [0.16, 0.04, 0.1],
		dot: [0.98, 0.83, 0.3],
		ground: [0.16, 0.04, 0.1],
	},
	// Lounge: olive, teal and cream on brown.
	{
		faces: [
			[0.5, 0.5, 0.2],
			[0.05, 0.5, 0.5],
			[0.95, 0.88, 0.7],
		],
		ink: [0.25, 0.14, 0.08],
		dot: [0.95, 0.45, 0.1],
		ground: [0.3, 0.16, 0.08],
	},
];
