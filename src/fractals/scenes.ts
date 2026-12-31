// The fractals of the page, in the order of the shader's uScene, and the
// knobs each one is given. A knob's place in `knobs` is its place in the
// shader's uKnob.

export type Knob = {
	name: string;
	least: number;
	most: number;
	start: number;
	step: number;
	// How the value reads beside the knob, where a bare number says little.
	names?: readonly string[];
};

export type Scene = {
	name: string;
	rule: string;
	knobs: readonly Knob[];
	// A flat scene opens on `centre`, the shorter side of the screen `span`
	// across. A solid one is circled by the eye at `distance`.
	solid: boolean;
	centre: readonly [number, number];
	span: number;
	distance: number;
};

const TAU = 2 * Math.PI;

const flat = (
	name: string,
	rule: string,
	centre: readonly [number, number],
	span: number,
	knobs: readonly Knob[],
): Scene => ({ name, rule, knobs, solid: false, centre, span, distance: 0 });

const carved = (
	name: string,
	rule: string,
	distance: number,
	knobs: readonly Knob[],
): Scene => ({
	name,
	rule,
	knobs,
	solid: true,
	centre: [0, 0],
	span: 1,
	distance,
});

export const SCENES: readonly Scene[] = [
	flat(
		"Mandelbrot set",
		"z -> z^p + c from z = start, for every c: black where z never flies off",
		[-0.6, 0],
		2.8,
		[
			{ name: "power", least: 1.5, most: 6, start: 2, step: 0.01 },
			{ name: "start", least: -0.8, most: 0.8, start: 0, step: 0.005 },
			{ name: "patience", least: 20, most: 480, start: 160, step: 1 },
		],
	),
	flat(
		"Julia set",
		"the same z -> z^p + c, with one c for the whole picture and z the place",
		[0, 0],
		3.3,
		[
			{ name: "turn of c", least: 0, most: TAU, start: 2.14, step: 0.002 },
			{ name: "size of c", least: 0, most: 1.2, start: 0.7885, step: 0.002 },
			{ name: "power", least: 2, most: 5, start: 2, step: 0.01 },
		],
	),
	flat(
		"Burning ship",
		"z -> (|Re z| + i |Im z|)^p + c: the Mandelbrot set, folded every round",
		[-0.45, 0.45],
		3.3,
		[
			{ name: "fold", least: 0, most: 1, start: 1, step: 0.005 },
			{ name: "power", least: 2, most: 4, start: 2, step: 0.01 },
		],
	),
	flat(
		"Newton's basins",
		"z -> z - a (z^n - 1) / (n z^(n-1)): coloured by the root each place falls to",
		[0, 0],
		3,
		[
			{ name: "roots", least: 3, most: 9, start: 3, step: 1 },
			{ name: "stride", least: 0.3, most: 1.95, start: 1, step: 0.005 },
			{ name: "swerve", least: -1, most: 1, start: 0, step: 0.005 },
		],
	),
	flat(
		"Period doubling",
		"x -> r x (1 - x), again and again: where x ends up, for every r",
		[3.2, 0.5],
		1.15,
		[
			{ name: "peak", least: 1.1, most: 5, start: 2, step: 0.01 },
			{ name: "sine", least: 0, most: 1, start: 0, step: 0.005 },
		],
	),
	flat(
		"Lyapunov's map",
		"x -> r x (1 - x) with r taking turns between a (across) and b (up): order shines, chaos is dark",
		[3, 3],
		2.1,
		[
			{
				name: "turns",
				least: 0,
				most: 5,
				start: 2,
				step: 1,
				names: ["ab", "aab", "abb", "aabab", "babaa", "aaaaaabbbbbb"],
			},
			{ name: "start", least: 0.02, most: 0.98, start: 0.5, step: 0.005 },
		],
	),
	flat(
		"Koch snowflake",
		"fold the plane over a mirror, shrink it, and again: every side grows a tooth",
		[0, -0.12],
		1.7,
		[
			{ name: "mirror", least: 1.58, most: 2.62, start: TAU / 3, step: 0.002 },
			{ name: "shrink", least: 2.2, most: 4, start: 3, step: 0.005 },
		],
	),
	carved(
		"Mandelbulb",
		"z -> z^p + c in three dimensions, the power taken on the angles of a globe",
		4.7,
		[
			{ name: "power", least: 2, most: 12, start: 8, step: 0.02 },
			{ name: "lean", least: -1.6, most: 1.6, start: 0, step: 0.01 },
		],
	),
	carved(
		"Menger sponge",
		"cut a cross out of a cube, then out of each of the twenty cubes left",
		5.4,
		[
			{ name: "holes", least: 2.2, most: 3.8, start: 3, step: 0.01 },
			{ name: "twist", least: -1, most: 1, start: 0, step: 0.01 },
		],
	),
];
