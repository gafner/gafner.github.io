// A cloud of points drifting in a box, and three ways of cutting the box up
// by them: an octree of cubes, the Delaunay tetrahedra, and the cells of
// nearest points. The box is -1 to 1 on every axis.

import { createRandom } from "../random";
import type { Vec3 } from "./plane";

// The most points a scene can have; the shaders keep room for this many.
export const MOST_POINTS = 32;
// The most points the tetrahedra are worked out for, and the most edges
// that many points can have between them.
export const MOST_CORNERS = 12;
export const MOST_EDGES = (MOST_CORNERS * (MOST_CORNERS - 1)) / 2;
// How many times a cube can be cut into eight.
export const DEPTH = 5;

const AXES = [0, 1, 2] as const;

const at = <Item>(list: readonly Item[], index: number): Item => {
	const item = list[index];
	if (item === undefined) throw new Error(`nothing at ${index}`);
	return item;
};

const minus = (left: Vec3, right: Vec3): Vec3 => [
	left[0] - right[0],
	left[1] - right[1],
	left[2] - right[2],
];

const dot = (left: Vec3, right: Vec3): number =>
	left[0] * right[0] + left[1] * right[1] + left[2] * right[2];

const cross = (left: Vec3, right: Vec3): Vec3 => [
	left[1] * right[2] - left[2] * right[1],
	left[2] * right[0] - left[0] * right[2],
	left[0] * right[1] - left[1] * right[0],
];

// Each point swings on two slow waves along every axis, so where it is
// depends on the time alone.
type Swing = { rate: number; phase: number; slow: number; slowPhase: number };

export type Cloud = Swing[][];

export const cloudOf = (seed: number): Cloud => {
	const random = createRandom(seed);
	return Array.from({ length: MOST_POINTS }, () =>
		AXES.map(() => ({
			rate: 0.05 + 0.11 * random(),
			phase: 6.2832 * random(),
			slow: 0.013 + 0.03 * random(),
			slowPhase: 6.2832 * random(),
		})),
	);
};

export const pointsAt = (
	cloud: Cloud,
	count: number,
	seconds: number,
): Vec3[] =>
	cloud.slice(0, count).map((swings) => {
		const along = (axis: number): number => {
			const swing = at(swings, axis);
			return (
				0.56 * Math.sin(seconds * swing.rate + swing.phase) +
				0.34 * Math.sin(seconds * swing.slow + swing.slowPhase)
			);
		};
		return [along(0), along(1), along(2)];
	});

// The cube of the octree a place falls in: a cube holding more points than
// it may is cut into eight, down to DEPTH cuts. `octant` is which of the
// eight pieces of its parent it is.
export type Leaf = {
	centre: Vec3;
	half: number;
	depth: number;
	octant: number;
};

export const leafAt = (points: Vec3[], capacity: number, place: Vec3): Leaf => {
	const descend = (leaf: Leaf): Leaf => {
		const inside = points.filter((point) =>
			AXES.every(
				(axis) => Math.abs(point[axis] - leaf.centre[axis]) < leaf.half,
			),
		).length;
		if (inside <= capacity || leaf.depth === DEPTH) return leaf;
		const half = leaf.half / 2;
		const sides = AXES.map((axis) =>
			place[axis] >= leaf.centre[axis] ? 1 : 0,
		);
		return descend({
			centre: [
				leaf.centre[0] + half * (2 * at(sides, 0) - 1),
				leaf.centre[1] + half * (2 * at(sides, 1) - 1),
				leaf.centre[2] + half * (2 * at(sides, 2) - 1),
			],
			half,
			depth: leaf.depth + 1,
			octant: at(sides, 0) + 2 * at(sides, 1) + 4 * at(sides, 2),
		});
	};
	return descend({ centre: [0, 0, 0], half: 1, depth: 0, octant: 0 });
};

// How many cubes the whole octree has, and how deep the deepest is.
export const cubesOf = (
	points: Vec3[],
	capacity: number,
): { cubes: number; deepest: number } => {
	const count = (
		centre: Vec3,
		half: number,
		depth: number,
		within: Vec3[],
	): { cubes: number; deepest: number } => {
		const inside = within.filter((point) =>
			AXES.every((axis) => Math.abs(point[axis] - centre[axis]) < half),
		);
		if (inside.length <= capacity || depth === DEPTH) {
			return { cubes: 1, deepest: depth };
		}
		return Array.from({ length: 8 }, (_unused, octant) =>
			count(
				[
					centre[0] + (half / 2) * (2 * (octant & 1) - 1),
					centre[1] + (half / 2) * (2 * ((octant >> 1) & 1) - 1),
					centre[2] + (half / 2) * (2 * ((octant >> 2) & 1) - 1),
				],
				half / 2,
				depth + 1,
				inside,
			),
		).reduce((sum, part) => ({
			cubes: sum.cubes + part.cubes,
			deepest: Math.max(sum.deepest, part.deepest),
		}));
	};
	return count([0, 0, 0], 1, 0, points);
};

export type Ball = { centre: Vec3; radius: number };

// The ball through four points, or none when they lie almost in a plane.
const ballThrough = (corners: [Vec3, Vec3, Vec3, Vec3]): Ball | null => {
	const [first, second, third, fourth] = corners;
	const left = minus(second, first);
	const middle = minus(third, first);
	const right = minus(fourth, first);
	const volume = dot(left, cross(middle, right));
	if (Math.abs(volume) < 1e-7) return null;
	const scaled = (vector: Vec3, by: number): Vec3 => [
		vector[0] * by,
		vector[1] * by,
		vector[2] * by,
	];
	const parts = [
		scaled(cross(middle, right), dot(left, left)),
		scaled(cross(right, left), dot(middle, middle)),
		scaled(cross(left, middle), dot(right, right)),
	];
	const offset: Vec3 = [
		(at(parts, 0)[0] + at(parts, 1)[0] + at(parts, 2)[0]) / (2 * volume),
		(at(parts, 0)[1] + at(parts, 1)[1] + at(parts, 2)[1]) / (2 * volume),
		(at(parts, 0)[2] + at(parts, 1)[2] + at(parts, 2)[2]) / (2 * volume),
	];
	return {
		centre: [first[0] + offset[0], first[1] + offset[1], first[2] + offset[2]],
		radius: Math.sqrt(dot(offset, offset)),
	};
};

export type Tetrahedron = {
	corners: [number, number, number, number];
	ball: Ball;
};

export type Delaunay = {
	tetrahedra: Tetrahedron[];
	// Pairs of points joined by an edge of some tetrahedron.
	edges: [number, number][];
};

// Every four points whose ball holds no other point: Delaunay's rule, tried
// on every four in turn. Fine for a dozen points, hopeless for many.
export const delaunayOf = (points: Vec3[]): Delaunay => {
	const tetrahedra: Tetrahedron[] = [];
	const total = points.length;
	for (let first = 0; first < total; first++) {
		for (let second = first + 1; second < total; second++) {
			for (let third = second + 1; third < total; third++) {
				for (let fourth = third + 1; fourth < total; fourth++) {
					const ball = ballThrough([
						at(points, first),
						at(points, second),
						at(points, third),
						at(points, fourth),
					]);
					if (!ball) continue;
					const reach = (ball.radius - 1e-9) ** 2;
					const empty = points.every((point, other) => {
						if ([first, second, third, fourth].includes(other)) return true;
						const gap = minus(point, ball.centre);
						return dot(gap, gap) >= reach;
					});
					if (empty) {
						tetrahedra.push({ corners: [first, second, third, fourth], ball });
					}
				}
			}
		}
	}
	const joined = new Set<number>();
	for (const { corners } of tetrahedra) {
		for (const low of corners) {
			for (const high of corners) {
				if (low < high) joined.add(low * total + high);
			}
		}
	}
	return {
		tetrahedra,
		edges: [...joined]
			.sort((left, right) => left - right)
			.map((code) => [Math.floor(code / total), code % total]),
	};
};

// Where the eye is and how it is turned: it circles the middle of the box,
// always facing it.
export type View = { eye: Vec3; right: Vec3; up: Vec3; forward: Vec3 };

export const viewOf = (yaw: number, pitch: number, distance: number): View => {
	const forward: Vec3 = [
		-Math.cos(pitch) * Math.sin(yaw),
		-Math.sin(pitch),
		-Math.cos(pitch) * Math.cos(yaw),
	];
	const right: Vec3 = [Math.cos(yaw), 0, -Math.sin(yaw)];
	return {
		eye: [
			-distance * forward[0],
			-distance * forward[1],
			-distance * forward[2],
		],
		right,
		up: cross(right, forward),
		forward,
	};
};

// Where a point shows on the screen, in the shader's measure: 0 in the
// middle, the shorter side of the screen 1 across.
export const screenOf = (
	view: View,
	focal: number,
	point: Vec3,
): [number, number] => {
	const from = minus(point, view.eye);
	const depth = Math.max(dot(from, view.forward), 1e-6);
	return [
		(focal * dot(from, view.right)) / depth,
		(focal * dot(from, view.up)) / depth,
	];
};

// What a scene of the cloud is built of; a scene moves through a list of
// these.
export type Mist = {
	// How many points there are.
	count: number;
	// Thickness of the bars and size of the balls on the points.
	radius: number;
	ball: number;
	fog: number;
	// How fast the colours change with distance.
	flow: number;
	palette: number;
	// The octree: how many points a cube may hold, how far each cube is
	// drawn inside its own room, and whether it is a solid block or a frame.
	capacity: number;
	inset: number;
	block: number;
	// The cells: the power in the measure of distance. 1 walks along the
	// axes, 2 is the usual straight line, and a large power takes the longest
	// of the three steps, which makes the ball a cube.
	power: number;
};

export const POWERS = [16, 2, 1, 4] as const;

export const mistsOf = (
	count: number,
	palettes: number,
	seed: number,
	most: number,
): Mist[] => {
	const random = createRandom(seed);
	const between = (low: number, high: number): number =>
		low + (high - low) * random();
	return Array.from({ length: count }, (_unused, turn) => ({
		count: Math.round(between(0.45, 1) * most),
		radius: between(0.008, 0.026),
		ball: between(0.03, 0.07),
		fog: between(0.05, 0.16),
		flow: random() < 0.6 ? between(0.15, 0.6) : 0,
		palette: Math.floor(random() * palettes),
		capacity: 1 + Math.floor(random() * 2),
		inset: between(0.04, 0.2),
		block: random() < 0.3 ? 1 : 0,
		power: at(POWERS, turn % POWERS.length),
	}));
};
