// Trajectories of two strange attractors, integrated once with RK4 and packed
// into one RGBA32F texture. Each row is one trajectory. All rows of a system
// start inside a small ball on the attractor, so reading along a row shows
// nearby starts diverging (sensitive dependence on initial conditions).

type Vec3 = readonly [number, number, number];
type Derivative = (point: Vec3) => Vec3;

type System = {
	derivative: Derivative;
	start: Vec3;
	stepSize: number;
	stride: number;
	center: Vec3;
	scale: number;
};

export const TRAJECTORY_STEPS = 1024;
export const TRAJECTORIES_PER_SYSTEM = 256;

const BURN_IN_STEPS = 2000;
const SEED_RADIUS = 0.3;

const lorenz: System = {
	derivative: ([px, py, pz]) => [
		10 * (py - px),
		px * (28 - pz) - py,
		px * py - (8 / 3) * pz,
	],
	start: [1, 1, 1],
	stepSize: 0.01,
	stride: 1,
	center: [0, 0, 25],
	scale: 1 / 25,
};

const THOMAS_DAMPING = 0.208186;

const thomas: System = {
	derivative: ([px, py, pz]) => [
		Math.sin(py) - THOMAS_DAMPING * px,
		Math.sin(pz) - THOMAS_DAMPING * py,
		Math.sin(px) - THOMAS_DAMPING * pz,
	],
	start: [1.1, 1.1, -0.01],
	stepSize: 0.05,
	stride: 2,
	center: [0, 0, 0],
	scale: 1 / 4,
};

const SYSTEMS: readonly System[] = [lorenz, thomas];

const offset = (point: Vec3, slope: Vec3, amount: number): Vec3 => [
	point[0] + slope[0] * amount,
	point[1] + slope[1] * amount,
	point[2] + slope[2] * amount,
];

const rk4Step = (system: System, point: Vec3): Vec3 => {
	const step = system.stepSize;
	const slope1 = system.derivative(point);
	const slope2 = system.derivative(offset(point, slope1, step / 2));
	const slope3 = system.derivative(offset(point, slope2, step / 2));
	const slope4 = system.derivative(offset(point, slope3, step));
	return [
		point[0] +
			(step / 6) * (slope1[0] + 2 * slope2[0] + 2 * slope3[0] + slope4[0]),
		point[1] +
			(step / 6) * (slope1[1] + 2 * slope2[1] + 2 * slope3[1] + slope4[1]),
		point[2] +
			(step / 6) * (slope1[2] + 2 * slope2[2] + 2 * slope3[2] + slope4[2]),
	];
};

const advance = (system: System, point: Vec3, steps: number): Vec3 => {
	let current = point;
	for (let index = 0; index < steps; index += 1) {
		current = rk4Step(system, current);
	}
	return current;
};

// Small deterministic generator so every visit draws the same picture.
const createRandom = (seed: number): (() => number) => {
	let state = seed;
	return () => {
		state = (state + 0x6d2b79f5) | 0;
		const mixed = Math.imul(state ^ (state >>> 15), 1 | state);
		const remixed =
			(mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
		return ((remixed ^ (remixed >>> 14)) >>> 0) / 4294967296;
	};
};

const writeSystem = (
	system: System,
	systemIndex: number,
	data: Float32Array,
): void => {
	const random = createRandom(systemIndex + 1);
	const origin = advance(system, system.start, BURN_IN_STEPS);
	for (let row = 0; row < TRAJECTORIES_PER_SYSTEM; row += 1) {
		let point: Vec3 = [
			origin[0] + (random() * 2 - 1) * SEED_RADIUS,
			origin[1] + (random() * 2 - 1) * SEED_RADIUS,
			origin[2] + (random() * 2 - 1) * SEED_RADIUS,
		];
		const rowStart =
			(systemIndex * TRAJECTORIES_PER_SYSTEM + row) * TRAJECTORY_STEPS * 4;
		for (let column = 0; column < TRAJECTORY_STEPS; column += 1) {
			const cell = rowStart + column * 4;
			data[cell] = (point[0] - system.center[0]) * system.scale;
			data[cell + 1] = (point[1] - system.center[1]) * system.scale;
			data[cell + 2] = (point[2] - system.center[2]) * system.scale;
			data[cell + 3] = 1;
			point = advance(system, point, system.stride);
		}
	}
};

export const createTrajectoryTexture = (
	gl: WebGL2RenderingContext,
): WebGLTexture => {
	const rows = SYSTEMS.length * TRAJECTORIES_PER_SYSTEM;
	const data = new Float32Array(rows * TRAJECTORY_STEPS * 4);
	SYSTEMS.forEach((system, systemIndex) => {
		writeSystem(system, systemIndex, data);
	});
	const texture = gl.createTexture();
	gl.bindTexture(gl.TEXTURE_2D, texture);
	gl.texImage2D(
		gl.TEXTURE_2D,
		0,
		gl.RGBA32F,
		TRAJECTORY_STEPS,
		rows,
		0,
		gl.RGBA,
		gl.FLOAT,
		data,
	);
	// Float textures are not linearly filterable without an extension; the
	// shader interpolates between two texelFetch samples itself.
	gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
	gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
	gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
	gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
	return texture;
};
