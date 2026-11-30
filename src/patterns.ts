// The order of this list is the pattern index the vertex shader switches on.

export type Pattern = {
	slug: string;
	name: string;
	formula: string;
	palette: readonly [number, number, number];
	gain: number;
	pitch: number;
	distance: number;
	trailSeconds: number;
};

export const PATTERNS: readonly Pattern[] = [
	{
		slug: "harmonograph",
		name: "Harmonograph",
		formula: "x(t) = sin(a t + p) exp(-d t), three axes near 2 : 3 : 5",
		palette: [0.0, 0.1, 0.2],
		gain: 1.0,
		pitch: 0.35,
		distance: 3.1,
		trailSeconds: 0.35,
	},
	{
		slug: "lorenz",
		name: "Lorenz attractor",
		formula: "x' = 10 (y - x),  y' = x (28 - z) - y,  z' = x y - 8/3 z",
		palette: [0.0, 0.15, 0.35],
		gain: 1.1,
		pitch: 0.15,
		distance: 3.0,
		trailSeconds: 0.5,
	},
	{
		slug: "hopf",
		name: "Hopf fibration",
		formula: "S3 -> S2, each point of the sphere is a linked circle",
		palette: [0.5, 0.83, 0.75],
		gain: 0.9,
		pitch: 0.5,
		distance: 3.4,
		trailSeconds: 0.25,
	},
	{
		slug: "phyllotaxis",
		name: "Phyllotaxis",
		formula: "angle(n) = n * 2 pi / phi^2,  radius(n) = sqrt(n / N)",
		palette: [0.75, 0.45, 0.9],
		gain: 0.6,
		pitch: 0.95,
		distance: 3.2,
		trailSeconds: 0.3,
	},
	{
		slug: "pendulum-wave",
		name: "Pendulum wave",
		formula: "theta_k(t) = A cos(2 pi (40 + k) t / T),  length ~ 1 / f^2",
		palette: [0.02, 0.08, 0.3],
		gain: 0.7,
		pitch: 0.7,
		distance: 3.9,
		trailSeconds: 0.4,
	},
	{
		slug: "chladni",
		name: "Chladni plate",
		formula: "cos(n pi x) cos(m pi y) - cos(m pi x) cos(n pi y) = 0",
		palette: [0.6, 0.75, 0.9],
		gain: 0.6,
		pitch: 1.05,
		distance: 3.7,
		trailSeconds: 0.25,
	},
	{
		slug: "thomas",
		name: "Thomas attractor",
		formula: "x' = sin y - b x,  y' = sin z - b y,  z' = sin x - b z",
		palette: [0.75, 0.55, 0.4],
		gain: 1.1,
		pitch: 0.6,
		distance: 3.3,
		trailSeconds: 0.5,
	},
	{
		slug: "kepler",
		name: "Kepler disc",
		formula: "angular speed ~ r^(-3/2), a straight bar winds into spirals",
		palette: [0.85, 0.5, 0.95],
		gain: 0.4,
		pitch: 0.95,
		distance: 3.4,
		trailSeconds: 0.3,
	},
];
