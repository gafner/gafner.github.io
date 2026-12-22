// Honeycombs of hyperbolic space. A regular honeycomb {p, q, r} is what four
// mirrors make of one edge; the mirrors bound a small tetrahedron, and
// folding any point back into it turns the whole of space into that one
// piece. Points and directions are 4-vectors on the hyperboloid
// x^2 + y^2 + z^2 - w^2 = -1.

export type Vec4 = readonly [number, number, number, number];

export type Honeycomb = {
	// Its name {p, q, r}: p-sided faces, q at a corner of a cell, r cells
	// about an edge.
	symbol: readonly [number, number, number];
	// Unit normals of the four mirrors, facing into the tetrahedron. The
	// centre of a cell is (0, 0, 0, 1); its edges lie on the last two.
	normals: readonly [Vec4, Vec4, Vec4, Vec4];
	// Cosine of the angle between the two mirrors that meet along an edge.
	cosine: number;
};

// Where the eye is and how it is turned: position, right, up, forward.
export type Frame = readonly [Vec4, Vec4, Vec4, Vec4];

const dot = (left: Vec4, right: Vec4): number =>
	left[0] * right[0] +
	left[1] * right[1] +
	left[2] * right[2] -
	left[3] * right[3];

const blend = (
	first: Vec4,
	firstShare: number,
	second: Vec4,
	secondShare: number,
): Vec4 => [
	first[0] * firstShare + second[0] * secondShare,
	first[1] * firstShare + second[1] * secondShare,
	first[2] * firstShare + second[2] * secondShare,
	first[3] * firstShare + second[3] * secondShare,
];

export const honeycombOf = (
	sides: number,
	around: number,
	cells: number,
): Honeycomb => {
	const second = -Math.cos(Math.PI / around) / Math.sin(Math.PI / sides);
	const third = Math.sqrt(1 - second ** 2);
	const fourth = -Math.cos(Math.PI / cells) / third;
	return {
		symbol: [sides, around, cells],
		normals: [
			[1, 0, 0, 0],
			[-Math.cos(Math.PI / sides), Math.sin(Math.PI / sides), 0, 0],
			[0, second, third, 0],
			[0, 0, fourth, -Math.sqrt(fourth ** 2 - 1)],
		],
		cosine: Math.cos(Math.PI / cells),
	};
};

// At the centre of a cell, looking out through the middle of a face.
export const START: Frame = [
	[0, 0, 0, 1],
	[1, 0, 0, 0],
	[0, 1, 0, 0],
	[0, 0, 1, 0],
];

const FOLD_ROUNDS = 40;

// Mirrors the frame back into the tetrahedron, and counts the times it
// went through the last mirror, the wall between two cells. The picture
// does not change: the honeycomb looks the same from every copy of a place.
const fold = (
	honeycomb: Honeycomb,
	frame: Frame,
): { frame: Frame; walls: number } => {
	let folded = frame;
	let walls = 0;
	for (let round = 0; round < FOLD_ROUNDS; round += 1) {
		const outside = honeycomb.normals.findIndex(
			(normal) => dot(folded[0], normal) < -1e-9,
		);
		const mirror = honeycomb.normals[outside];
		if (!mirror) return { frame: folded, walls };
		const mirrored = folded.map((vector) =>
			blend(vector, 1, mirror, -2 * dot(vector, mirror)),
		);
		folded = mirrored as unknown as Frame;
		walls += outside === 3 ? 1 : 0;
	}
	return { frame: folded, walls };
};

// Rounding creeps in over a long flight; this squares the frame up again.
const squared = (frame: Frame): Frame => {
	const position = blend(
		frame[0],
		1 / Math.sqrt(-dot(frame[0], frame[0])),
		frame[0],
		0,
	);
	const settled: Vec4[] = [];
	for (const vector of frame.slice(1)) {
		const clear = [...settled].reduce(
			(rest, other) => blend(rest, 1, other, -dot(rest, other)),
			blend(vector, 1, position, dot(vector, position)),
		);
		settled.push(blend(clear, 1 / Math.sqrt(dot(clear, clear)), clear, 0));
	}
	return [position, settled[0], settled[1], settled[2]] as Frame;
};

// The frame turned aside and up or down.
const turned = (frame: Frame, yaw: number, pitch: number): Frame => {
	const [position, right, up, forward] = frame;
	const ahead = blend(forward, Math.cos(yaw), right, Math.sin(yaw));
	const side = blend(right, Math.cos(yaw), forward, -Math.sin(yaw));
	return [
		position,
		side,
		blend(up, Math.cos(pitch), ahead, -Math.sin(pitch)),
		blend(ahead, Math.cos(pitch), up, Math.sin(pitch)),
	];
};

// Turns the eye, rolls it about its heading and moves it forward the way
// it now faces. Says how many walls between cells it went through.
export const roam = (
	honeycomb: Honeycomb,
	frame: Frame,
	distance: number,
	yaw: number,
	pitch: number,
	roll: number,
): { frame: Frame; walls: number } => {
	const [position, right, up, forward] = turned(frame, yaw, pitch);
	const lean = Math.cosh(distance);
	const push = Math.sinh(distance);
	const moved: Frame = [
		blend(position, lean, forward, push),
		blend(right, Math.cos(roll), up, Math.sin(roll)),
		blend(up, Math.cos(roll), right, -Math.sin(roll)),
		blend(position, push, forward, lean),
	];
	const landed = fold(honeycomb, moved);
	return { frame: squared(landed.frame), walls: landed.walls };
};

// The point where three of the mirrors meet.
const meeting = (first: Vec4, second: Vec4, third: Vec4): Vec4 => {
	const rows = [first, second, third].map((normal) => [
		normal[0],
		normal[1],
		normal[2],
		-normal[3],
	]);
	const minor = (skip: number): number => {
		const [top, middle, bottom] = rows.map((row) =>
			row.filter((_unused, column) => column !== skip),
		) as [number[], number[], number[]];
		const at = (row: number[], column: number): number => row[column] ?? 0;
		return (
			at(top, 0) *
				(at(middle, 1) * at(bottom, 2) - at(middle, 2) * at(bottom, 1)) -
			at(top, 1) *
				(at(middle, 0) * at(bottom, 2) - at(middle, 2) * at(bottom, 0)) +
			at(top, 2) *
				(at(middle, 0) * at(bottom, 1) - at(middle, 1) * at(bottom, 0))
		);
	};
	const raw: Vec4 = [minor(0), -minor(1), minor(2), -minor(3)];
	const size = Math.sqrt(-dot(raw, raw)) * (raw[3] < 0 ? -1 : 1);
	return blend(raw, 1 / size, raw, 0);
};

// The places of the tetrahedron that things can be hung on: a corner of
// the cell, the middle of an edge, and how far apart those two are.
export type Marks = { vertex: Vec4; edge: Vec4; edgeHalf: number };

export const marksOf = (honeycomb: Honeycomb): Marks => {
	const [first, second, third, fourth] = honeycomb.normals;
	const vertex = meeting(second, third, fourth);
	const edge = meeting(first, third, fourth);
	return { vertex, edge, edgeHalf: Math.acosh(-dot(vertex, edge)) };
};
