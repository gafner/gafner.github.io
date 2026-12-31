// The styles the tessellation page can wear. A style is some sets of
// colours, a way of bending and breaking up the geometry, and a finish
// laid over the picture, as a print or a screen of some year would give
// it. The numbers are the uniforms of the STYLE part of shaders.ts.

import { PALETTES, type Palette } from "./palettes";
import type { Vec3 } from "./plane";

export type Style = {
	name: string;
	palettes: Palette[];
	// How far the picture is bent, as a share of the screen, and how many
	// waves the bend has across it. Large and slow is liquid.
	warp: number;
	ripple: number;
	// The picture is made of square blocks this many pixels wide; 0 is none.
	pixel: number;
	// Multipliers on a scene's own rounding (which the page keeps under
	// 1.3, past which a tile rounds away to nothing), line widths, nested
	// outlines, dots and flow of colour.
	round: number;
	line: number;
	nest: number;
	dot: number;
	flow: number;
	// The colours go outward in flat rings that stand still, where they
	// would otherwise blend and move.
	stepped: boolean;
	// How a flat tile is filled: 0 flat, 1 hatched, 2 lit like a cushion.
	fill: number;
	// Patches of colour that ignore the tiles, as camouflage does.
	blotch: number;
	grain: number;
	// How much darker the corners of the screen are.
	vignette: number;
	// Colours are cut down to this many steps a channel; 0 leaves them.
	levels: number;
	// How much the steps are broken up by a pattern of dots.
	dither: number;
	// Newsprint dots this many pixels apart; 0 is none.
	halftone: number;
	// The dark lines of a picture tube.
	scan: number;
	// How a solid thing is lit: 0 moulded plastic, 1 flat bands, 2 lit only
	// at its rim, 3 hatched like an engraving.
	shading: number;
};

const set = (
	faces: [Vec3, Vec3, Vec3],
	ink: Vec3,
	dot: Vec3,
	ground: Vec3,
): Palette => ({ faces, ink, dot, ground });

// What a style is unless it says otherwise: the 60s look the page began
// with.
const PLAIN = {
	warp: 0.0035,
	ripple: 23,
	pixel: 0,
	round: 1,
	line: 1,
	nest: 1,
	dot: 1,
	flow: 1,
	stepped: false,
	fill: 0,
	blotch: 0,
	grain: 0.07,
	vignette: 0.32,
	levels: 0,
	dither: 0,
	halftone: 0,
	scan: 0,
	shading: 0,
};

const PAPER: Vec3 = [0.93, 0.9, 0.82];
const BLACK: Vec3 = [0.07, 0.07, 0.08];

export const STYLES: Style[] = [
	{ ...PLAIN, name: "sixties poster", palettes: PALETTES },
	// A light show: everything swims, and the colours never rest.
	{
		...PLAIN,
		name: "psychedelic",
		palettes: [
			set(
				[
					[1, 0.1, 0.6],
					[0.1, 0.9, 0.4],
					[1, 0.85, 0],
				],
				[0.25, 0, 0.5],
				[0, 0.9, 1],
				[0.25, 0, 0.5],
			),
			set(
				[
					[1, 0.35, 0],
					[0.55, 0, 1],
					[0, 0.85, 0.9],
				],
				[0.05, 0, 0.2],
				[1, 1, 0.2],
				[0.05, 0, 0.2],
			),
			set(
				[
					[0.6, 1, 0],
					[1, 0.2, 0.75],
					[0.1, 0.3, 1],
				],
				[0.1, 0, 0.3],
				[1, 0.6, 0],
				[1, 0.95, 0.6],
			),
		],
		warp: 0.045,
		ripple: 6,
		round: 1.3,
		line: 1.4,
		nest: 1.6,
		flow: 2.2,
		fill: 2,
		blotch: 0.6,
		grain: 0.04,
	},
	// Lava: no straight line survives.
	{
		...PLAIN,
		name: "liquid",
		palettes: [
			set(
				[
					[0.95, 0.3, 0.1],
					[0.98, 0.65, 0.1],
					[0.5, 0.05, 0.3],
				],
				[0.15, 0.02, 0.1],
				[1, 0.9, 0.5],
				[0.15, 0.02, 0.1],
			),
			set(
				[
					[0.05, 0.45, 0.6],
					[0.1, 0.75, 0.7],
					[0.03, 0.2, 0.4],
				],
				[0.01, 0.08, 0.15],
				[0.8, 1, 0.9],
				[0.01, 0.08, 0.15],
			),
			set(
				[
					[0.9, 0.85, 0.75],
					[0.75, 0.6, 0.65],
					[0.55, 0.65, 0.6],
				],
				[0.3, 0.22, 0.25],
				[1, 1, 1],
				[0.9, 0.85, 0.75],
			),
		],
		warp: 0.07,
		ripple: 3.5,
		round: 1.3,
		line: 1.6,
		nest: 0,
		flow: 1.4,
		fill: 2,
		blotch: 2.5,
		grain: 0.05,
	},
	// Black and white lines that the eye cannot hold still.
	{
		...PLAIN,
		name: "op art",
		palettes: [
			set(
				[
					[0.96, 0.96, 0.94],
					[0.05, 0.05, 0.06],
					[0.96, 0.96, 0.94],
				],
				[0.05, 0.05, 0.06],
				[0.05, 0.05, 0.06],
				[0.96, 0.96, 0.94],
			),
			set(
				[
					[0.05, 0.05, 0.06],
					[0.96, 0.96, 0.94],
					[0.85, 0.1, 0.1],
				],
				[0.05, 0.05, 0.06],
				[0.96, 0.96, 0.94],
				[0.05, 0.05, 0.06],
			),
		],
		warp: 0.03,
		ripple: 9,
		round: 0,
		line: 0.3,
		nest: 3.5,
		flow: 1.2,
		grain: 0.02,
		vignette: 0.1,
		shading: 1,
		stepped: true,
	},
	// 1919: red, yellow, blue and black on paper, ruled with a set square.
	{
		...PLAIN,
		name: "1919",
		palettes: [
			set(
				[
					[0.82, 0.14, 0.1],
					[0.95, 0.78, 0.1],
					[0.1, 0.25, 0.6],
				],
				BLACK,
				PAPER,
				PAPER,
			),
			set([BLACK, [0.82, 0.14, 0.1], PAPER], BLACK, PAPER, PAPER),
			set(
				[
					[0.95, 0.93, 0.88],
					[0.82, 0.14, 0.1],
					[0.1, 0.25, 0.6],
				],
				BLACK,
				[0.95, 0.78, 0.1],
				[0.95, 0.93, 0.88],
			),
		],
		warp: 0,
		round: 0,
		line: 2.2,
		nest: 0,
		flow: 0.9,
		grain: 0.09,
		vignette: 0.15,
		shading: 1,
		stepped: true,
	},
	// The painted ships of 1918: stripes that hide a shape by breaking it.
	{
		...PLAIN,
		name: "dazzle",
		palettes: [
			set(
				[
					[0.93, 0.93, 0.9],
					[0.08, 0.09, 0.1],
					[0.45, 0.55, 0.62],
				],
				[0.08, 0.09, 0.1],
				[0.93, 0.93, 0.9],
				[0.35, 0.42, 0.47],
			),
			set(
				[
					[0.2, 0.3, 0.45],
					[0.9, 0.9, 0.86],
					[0.08, 0.09, 0.1],
				],
				[0.08, 0.09, 0.1],
				[0.9, 0.9, 0.86],
				[0.55, 0.63, 0.66],
			),
		],
		warp: 0.02,
		ripple: 4,
		round: 0,
		line: 0.6,
		nest: 2.2,
		flow: 0.8,
		fill: 1,
		grain: 0.08,
		shading: 1,
		stepped: true,
	},
	// Gold leaf on black, jade and ivory.
	{
		...PLAIN,
		name: "deco",
		palettes: [
			set(
				[BLACK, [0.8, 0.65, 0.3], [0.92, 0.88, 0.78]],
				[0.8, 0.65, 0.3],
				[0.92, 0.88, 0.78],
				BLACK,
			),
			set(
				[
					[0.05, 0.3, 0.27],
					[0.92, 0.88, 0.78],
					[0.8, 0.65, 0.3],
				],
				BLACK,
				[0.8, 0.65, 0.3],
				[0.05, 0.3, 0.27],
			),
		],
		warp: 0,
		round: 0,
		line: 0.8,
		nest: 3,
		flow: 0.7,
		grain: 0.05,
		vignette: 0.45,
		shading: 1,
		stepped: true,
	},
	// A newspaper photograph: everything is dots of one ink.
	{
		...PLAIN,
		name: "newsprint",
		palettes: [
			set(
				[
					[0.85, 0.82, 0.75],
					[0.45, 0.44, 0.42],
					[0.2, 0.2, 0.2],
				],
				[0.08, 0.08, 0.08],
				[0.75, 0.1, 0.1],
				[0.85, 0.82, 0.75],
			),
			set(
				[
					[0.75, 0.1, 0.1],
					[0.85, 0.82, 0.75],
					[0.3, 0.3, 0.3],
				],
				[0.08, 0.08, 0.08],
				[0.85, 0.82, 0.75],
				[0.85, 0.82, 0.75],
			),
		],
		warp: 0.002,
		round: 0.5,
		line: 1.3,
		nest: 0.5,
		flow: 0.6,
		grain: 0.1,
		halftone: 6,
	},
	// 1944: drab paint, camouflage and cheap wartime printing.
	{
		...PLAIN,
		name: "1944",
		palettes: [
			set(
				[
					[0.33, 0.35, 0.2],
					[0.6, 0.53, 0.36],
					[0.24, 0.22, 0.17],
				],
				[0.1, 0.09, 0.07],
				[0.78, 0.72, 0.58],
				[0.78, 0.72, 0.58],
			),
			// A poster: red, navy and cream.
			set(
				[
					[0.72, 0.13, 0.1],
					[0.12, 0.17, 0.3],
					[0.88, 0.82, 0.68],
				],
				[0.1, 0.09, 0.07],
				[0.88, 0.82, 0.68],
				[0.88, 0.82, 0.68],
			),
			// The blackout, and a searchlight.
			set(
				[
					[0.08, 0.1, 0.14],
					[0.13, 0.15, 0.19],
					[0.05, 0.06, 0.09],
				],
				[0.9, 0.82, 0.45],
				[0.95, 0.92, 0.75],
				[0.03, 0.04, 0.06],
			),
		],
		warp: 0.012,
		ripple: 5,
		round: 1.3,
		nest: 0,
		flow: 0.3,
		blotch: 1.6,
		grain: 0.1,
		vignette: 0.4,
		levels: 5,
		dither: 0.6,
		halftone: 5,
		shading: 1,
	},
	// An engraving from a book of secrets: gold on night, or ink on vellum.
	{
		...PLAIN,
		name: "esoteric",
		palettes: [
			set(
				[
					[0.07, 0.05, 0.18],
					[0.12, 0.07, 0.25],
					[0.04, 0.03, 0.1],
				],
				[0.85, 0.68, 0.3],
				[0.95, 0.9, 0.7],
				[0.03, 0.02, 0.07],
			),
			set(
				[
					[0.9, 0.84, 0.68],
					[0.84, 0.76, 0.58],
					[0.78, 0.68, 0.5],
				],
				[0.3, 0.1, 0.08],
				[0.6, 0.1, 0.1],
				[0.9, 0.84, 0.68],
			),
			set(
				[
					[0.03, 0.15, 0.12],
					[0.05, 0.22, 0.16],
					[0.02, 0.08, 0.07],
				],
				[0.85, 0.68, 0.3],
				[0.7, 0.95, 0.8],
				[0.01, 0.05, 0.04],
			),
		],
		warp: 0.002,
		round: 0.6,
		line: 0.5,
		nest: 2.5,
		dot: 1.5,
		flow: 0.5,
		fill: 1,
		grain: 0.08,
		vignette: 0.55,
		shading: 3,
	},
	// A plan: white lines on blue.
	{
		...PLAIN,
		name: "blueprint",
		palettes: [
			set(
				[
					[0.07, 0.2, 0.5],
					[0.09, 0.25, 0.56],
					[0.06, 0.17, 0.44],
				],
				[0.85, 0.92, 1],
				[1, 1, 1],
				[0.07, 0.2, 0.5],
			),
			set(
				[
					[0.87, 0.8, 0.66],
					[0.82, 0.74, 0.6],
					[0.9, 0.84, 0.72],
				],
				[0.35, 0.2, 0.3],
				[0.35, 0.2, 0.3],
				[0.87, 0.8, 0.66],
			),
		],
		warp: 0,
		round: 0,
		line: 0.5,
		nest: 1.5,
		flow: 0.3,
		grain: 0.06,
		shading: 3,
	},
	// Leaded glass with the sun behind it.
	{
		...PLAIN,
		name: "stained glass",
		palettes: [
			set(
				[
					[0.75, 0.08, 0.12],
					[0.08, 0.25, 0.7],
					[0.95, 0.7, 0.1],
				],
				[0.03, 0.03, 0.04],
				[0.9, 0.95, 1],
				[0.03, 0.03, 0.04],
			),
			set(
				[
					[0.1, 0.5, 0.25],
					[0.45, 0.1, 0.55],
					[0.95, 0.55, 0.1],
				],
				[0.03, 0.03, 0.04],
				[1, 0.95, 0.8],
				[0.03, 0.03, 0.04],
			),
		],
		warp: 0.006,
		ripple: 30,
		round: 1.2,
		line: 2.6,
		nest: 0,
		fill: 2,
		grain: 0.05,
		vignette: 0.5,
	},
	// Squiggles and pastels: a record sleeve of 1984.
	{
		...PLAIN,
		name: "memphis",
		palettes: [
			set(
				[
					[1, 0.45, 0.6],
					[0.3, 0.8, 0.75],
					[1, 0.85, 0.3],
				],
				[0.08, 0.08, 0.1],
				[1, 1, 1],
				[0.97, 0.95, 0.9],
			),
			set(
				[
					[0.35, 0.5, 1],
					[1, 0.55, 0.3],
					[0.6, 0.9, 0.5],
				],
				[0.08, 0.08, 0.1],
				[1, 1, 1],
				[0.97, 0.95, 0.9],
			),
		],
		warp: 0,
		round: 0.4,
		line: 1.3,
		nest: 0.5,
		dot: 1.8,
		fill: 1,
		grain: 0.03,
		vignette: 0.15,
		shading: 1,
	},
	// Neon tubes in the dark, seen on a television.
	{
		...PLAIN,
		name: "new wave",
		palettes: [
			set(
				[
					[0.07, 0.02, 0.15],
					[0.02, 0.08, 0.16],
					[0.12, 0.02, 0.1],
				],
				[1, 0.15, 0.75],
				[0.1, 1, 0.95],
				[0.02, 0.01, 0.06],
			),
			set(
				[
					[0.02, 0.08, 0.16],
					[0.1, 0.03, 0.18],
					[0.02, 0.12, 0.12],
				],
				[0.1, 0.95, 1],
				[1, 0.95, 0.2],
				[0.01, 0.02, 0.06],
			),
			set(
				[
					[0.05, 0.1, 0.02],
					[0.12, 0.03, 0.12],
					[0.02, 0.06, 0.1],
				],
				[0.6, 1, 0.1],
				[1, 0.3, 0.6],
				[0.01, 0.03, 0.02],
			),
		],
		warp: 0,
		round: 0,
		line: 0.7,
		nest: 0.6,
		grain: 0.03,
		vignette: 0.45,
		scan: 0.35,
		shading: 2,
	},
	// Cold wave: almost nothing, and that thin.
	{
		...PLAIN,
		name: "cold dark",
		palettes: [
			set(
				[
					[0.05, 0.07, 0.1],
					[0.08, 0.11, 0.15],
					[0.03, 0.04, 0.07],
				],
				[0.55, 0.7, 0.8],
				[0.85, 0.92, 1],
				[0.02, 0.03, 0.05],
			),
			set(
				[
					[0.1, 0.1, 0.11],
					[0.15, 0.15, 0.16],
					[0.06, 0.06, 0.07],
				],
				[0.6, 0.08, 0.1],
				[0.85, 0.85, 0.85],
				[0.03, 0.03, 0.035],
			),
		],
		warp: 0.002,
		round: 0,
		line: 0.45,
		nest: 0.5,
		flow: 0.4,
		grain: 0.1,
		vignette: 0.6,
		shading: 2,
	},
	// A rave flyer of 1992: few colours, big blocks, a pattern of dots.
	{
		...PLAIN,
		name: "rave",
		palettes: [
			set(
				[
					[0.1, 1, 0.3],
					[1, 0.1, 0.8],
					[1, 1, 0],
				],
				[0, 0, 0],
				[1, 1, 1],
				[0, 0, 0.1],
			),
			set(
				[
					[0, 0.7, 0.7],
					[0.5, 0.2, 0.75],
					[0.95, 0.95, 0.95],
				],
				[0.1, 0.05, 0.25],
				[1, 0.4, 0.6],
				[0.95, 0.95, 0.95],
			),
		],
		warp: 0.012,
		ripple: 9,
		pixel: 6,
		round: 0,
		line: 1.2,
		flow: 1.6,
		grain: 0,
		vignette: 0.15,
		levels: 4,
		dither: 0.5,
		shading: 1,
		stepped: true,
	},
	// Four shades of green, or of amber, in blocks.
	{
		...PLAIN,
		name: "handheld",
		palettes: [
			set(
				[
					[0.55, 0.67, 0.06],
					[0.19, 0.38, 0.19],
					[0.61, 0.74, 0.06],
				],
				[0.06, 0.22, 0.06],
				[0.61, 0.74, 0.06],
				[0.61, 0.74, 0.06],
			),
			set(
				[
					[0.25, 0.13, 0.02],
					[0.5, 0.28, 0.03],
					[0.12, 0.06, 0.01],
				],
				[1, 0.7, 0.1],
				[1, 0.85, 0.4],
				[0.08, 0.04, 0.01],
			),
		],
		warp: 0,
		pixel: 5,
		round: 0,
		line: 1.4,
		nest: 0.5,
		flow: 0.8,
		grain: 0,
		vignette: 0.1,
		levels: 4,
		dither: 0.5,
		shading: 1,
		stepped: true,
	},
	// Pink and turquoise in a haze, on a screen that is slightly wrong.
	{
		...PLAIN,
		name: "vapour",
		palettes: [
			set(
				[
					[1, 0.45, 0.75],
					[0.35, 0.85, 0.95],
					[0.6, 0.4, 0.95],
				],
				[0.15, 0.05, 0.35],
				[1, 1, 0.6],
				[0.1, 0.03, 0.25],
			),
			set(
				[
					[1, 0.75, 0.6],
					[0.55, 0.9, 0.85],
					[1, 0.6, 0.8],
				],
				[0.3, 0.15, 0.45],
				[1, 1, 1],
				[1, 0.88, 0.9],
			),
		],
		warp: 0.01,
		ripple: 12,
		round: 1.2,
		nest: 1.3,
		flow: 1.5,
		fill: 2,
		grain: 0.04,
		scan: 0.2,
		shading: 1,
	},
];

// Where a place on the screen is taken to be once a style has bent the
// picture: the same sum as seen() in shaders.ts, so the pointer still
// finds the tile it is over. The screen is measured from its middle, the
// shorter side 1 across.
export const bent = (
	style: Style,
	screen: [number, number],
	seconds: number,
): [number, number] => {
	const [across, up] = screen;
	const { warp, ripple } = style;
	return [
		across +
			warp *
				(Math.sin(up * ripple + seconds * 0.7) +
					0.5 * Math.sin(up * ripple * 2.65 - seconds)),
		up +
			warp *
				(Math.sin(across * ripple * 0.83 - seconds * 0.6) +
					0.5 * Math.sin(across * ripple * 2.3 + seconds)),
	];
};
