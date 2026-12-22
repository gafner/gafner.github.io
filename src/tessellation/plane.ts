// Tilings of a plane made by three mirrors. The mirrors bound a triangle
// with corners of pi/p, pi/q and pi/r; whether those add up to pi decides
// if the plane is flat or hyperbolic. One point in the triangle, mirrored
// for ever, gives the corners of a uniform tiling (Wythoff's construction).
//
// A point is a 3-vector: (x, y, 1) on the flat plane, a point of the
// hyperboloid x^2 + y^2 - w^2 = -1 in the hyperbolic one. A line is a
// 3-vector too, and line . point is the distance between them (its sinh in
// the hyperbolic plane). KAPPA says which: 0 flat, -1 hyperbolic.

export type Vec3 = readonly [number, number, number];

export type Triangle = {
	// The numbers p, q and r of its corners pi/p, pi/q and pi/r.
	turns: readonly [number, number, number];
	kappa: number;
	// The mirrors A, B and C. Corner P lies on A and B, Q on A and C, R on
	// B and C; P sits at the origin.
	mirrors: readonly [Vec3, Vec3, Vec3];
	corners: readonly [Vec3, Vec3, Vec3];
};

export type Placement = {
	generator: Vec3;
	// The lines from the generator square onto each mirror: the edges of the
	// tiling. Each is signed so the first corner it separates is negative.
	spokes: readonly [Vec3, Vec3, Vec3];
};

const dot = (left: Vec3, right: Vec3): number =>
	left[0] * right[0] + left[1] * right[1] + left[2] * right[2];

const cross = (left: Vec3, right: Vec3): Vec3 => [
	left[1] * right[2] - left[2] * right[1],
	left[2] * right[0] - left[0] * right[2],
	left[0] * right[1] - left[1] * right[0],
];

const scaled = (vector: Vec3, factor: number): Vec3 => [
	vector[0] * factor,
	vector[1] * factor,
	vector[2] * factor,
];

// The direction a line faces, as a vector.
const facing = (line: Vec3, kappa: number): Vec3 => [
	line[0],
	line[1],
	kappa * line[2],
];

const asPoint = (vector: Vec3, kappa: number): Vec3 => {
	const upright = vector[2] < 0 ? scaled(vector, -1) : vector;
	const size =
		kappa < 0
			? Math.sqrt(upright[2] ** 2 - upright[0] ** 2 - upright[1] ** 2)
			: upright[2];
	return scaled(upright, 1 / size);
};

const asLine = (vector: Vec3, kappa: number): Vec3 =>
	scaled(
		vector,
		1 / Math.sqrt(vector[0] ** 2 + vector[1] ** 2 + kappa * vector[2] ** 2),
	);

export const triangleOf = (
	cornerP: number,
	cornerQ: number,
	cornerR: number,
): Triangle => {
	const angleP = Math.PI / cornerP;
	const angleQ = Math.PI / cornerQ;
	const angleR = Math.PI / cornerR;
	const kappa = 1 / cornerP + 1 / cornerQ + 1 / cornerR < 1 - 1e-9 ? -1 : 0;
	const across =
		(-Math.cos(angleR) - Math.cos(angleQ) * Math.cos(angleP)) /
		Math.sin(angleP);
	const along = -Math.cos(angleQ);
	// On the flat plane the size is free: Q is put one unit from P.
	const height =
		kappa < 0 ? Math.sqrt(across ** 2 + along ** 2 - 1) : Math.sin(angleQ);
	const mirrorA: Vec3 = [0, 1, 0];
	const mirrorB: Vec3 = [Math.sin(angleP), -Math.cos(angleP), 0];
	const mirrorC: Vec3 = [across, along, height];
	return {
		turns: [cornerP, cornerQ, cornerR],
		kappa,
		mirrors: [mirrorA, mirrorB, mirrorC],
		corners: [
			asPoint(cross(mirrorA, mirrorB), kappa),
			asPoint(cross(mirrorA, mirrorC), kappa),
			asPoint(cross(mirrorB, mirrorC), kappa),
		],
	};
};

// The point whose distances to the three mirrors are in the given ratio.
// A zero puts it on that mirror; equal weights give edges of equal length.
export const place = (triangle: Triangle, weights: Vec3): Placement => {
	const [mirrorA, mirrorB, mirrorC] = triangle.mirrors;
	const [cornerP, cornerQ, cornerR] = triangle.corners;
	const mix: Vec3 = [
		weights[0] * cross(mirrorB, mirrorC)[0] +
			weights[1] * cross(mirrorC, mirrorA)[0] +
			weights[2] * cross(mirrorA, mirrorB)[0],
		weights[0] * cross(mirrorB, mirrorC)[1] +
			weights[1] * cross(mirrorC, mirrorA)[1] +
			weights[2] * cross(mirrorA, mirrorB)[1],
		weights[0] * cross(mirrorB, mirrorC)[2] +
			weights[1] * cross(mirrorC, mirrorA)[2] +
			weights[2] * cross(mirrorA, mirrorB)[2],
	];
	const generator = asPoint(mix, triangle.kappa);
	const spoke = (mirror: Vec3, from: Vec3, toward: Vec3): Vec3 => {
		const line = asLine(
			cross(generator, facing(mirror, triangle.kappa)),
			triangle.kappa,
		);
		return scaled(line, dot(line, toward) - dot(line, from) < 0 ? -1 : 1);
	};
	return {
		generator,
		spokes: [
			spoke(mirrorA, cornerP, cornerQ),
			spoke(mirrorB, cornerP, cornerR),
			spoke(mirrorC, cornerQ, cornerR),
		],
	};
};

// A slow wander of the whole plane, as a matrix in column order: a slide on
// the flat plane, a boost in the hyperbolic one.
export const drift = (
	kappa: number,
	distance: number,
	heading: number,
): number[] => {
	const cosine = Math.cos(heading);
	const sine = Math.sin(heading);
	if (kappa === 0) {
		return [1, 0, 0, 0, 1, 0, distance * cosine, distance * sine, 1];
	}
	const lean = Math.cosh(distance);
	const push = Math.sinh(distance);
	return [
		1 + (lean - 1) * cosine * cosine,
		(lean - 1) * cosine * sine,
		push * cosine,
		(lean - 1) * cosine * sine,
		1 + (lean - 1) * sine * sine,
		push * sine,
		push * cosine,
		push * sine,
		lean,
	];
};

// A motion of the plane, nine numbers in column order.
export type Motion = readonly number[];

export const STILL: Motion = [1, 0, 0, 0, 1, 0, 0, 0, 1];

export const times = (left: Motion, right: Motion): number[] =>
	Array.from({ length: 9 }, (_unused, slot) => {
		const row = slot % 3;
		const column = (slot - row) / 3;
		return [0, 1, 2].reduce(
			(sum, step) =>
				sum + (left[step * 3 + row] ?? 0) * (right[column * 3 + step] ?? 0),
			0,
		);
	});

export const moved = (motion: Motion, point: Vec3): Vec3 => {
	const row = (index: number): number =>
		(motion[index] ?? 0) * point[0] +
		(motion[3 + index] ?? 0) * point[1] +
		(motion[6 + index] ?? 0) * point[2];
	return [row(0), row(1), row(2)];
};

// The point of the plane shown at a place on the screen, measured from the
// middle in the units of the picture. Nothing lies outside the disk.
export const lifted = (
	kappa: number,
	across: number,
	up: number,
): Vec3 | null => {
	if (kappa === 0) return [across, up, 1];
	const inside = 1 - across * across - up * up;
	if (inside < 0.02) return null;
	return [(2 * across) / inside, (2 * up) / inside, (2 - inside) / inside];
};

// The slide that carries one point to another along the line between them.
// In the hyperbolic plane that is two half turns: about the first point and
// about the point midway.
export const carry = (kappa: number, from: Vec3, toward: Vec3): number[] => {
	if (kappa === 0) {
		return [1, 0, 0, 0, 1, 0, toward[0] - from[0], toward[1] - from[1], 1];
	}
	const halfTurn = (about: Vec3): number[] =>
		Array.from({ length: 9 }, (_unused, slot) => {
			const row = slot % 3;
			const column = (slot - row) / 3;
			const sign = column === 2 ? -1 : 1;
			return (
				(row === column ? -1 : 0) -
				2 * (about[row] ?? 0) * (about[column] ?? 0) * sign
			);
		});
	const midway = asPoint(
		[from[0] + toward[0], from[1] + toward[1], from[2] + toward[2]],
		kappa,
	);
	return times(halfTurn(midway), halfTurn(from));
};

const mirrored = (point: Vec3, mirror: Vec3, kappa: number): Vec3 => {
	const side = 2 * dot(mirror, point);
	return [
		point[0] - side * mirror[0],
		point[1] - side * mirror[1],
		point[2] - side * kappa * mirror[2],
	];
};

const FOLD_LIMIT = 400;

// The mirrors that fold a point into the triangle, in order. Their number is
// how many mirrors lie between the point and the triangle.
export const flipsOf = (triangle: Triangle, point: Vec3): number[] => {
	const flips: number[] = [];
	let folded = point;
	for (let round = 0; round < FOLD_LIMIT; round += 1) {
		const behind = triangle.mirrors.findIndex(
			(mirror) => dot(mirror, folded) < -1e-9,
		);
		const mirror = triangle.mirrors[behind];
		if (!mirror) return flips;
		folded = mirrored(folded, mirror, triangle.kappa);
		flips.push(behind);
	}
	return flips;
};

export const flipped = (
	triangle: Triangle,
	point: Vec3,
	flips: readonly number[],
): Vec3 =>
	flips.reduce((carried, index) => {
		const mirror = triangle.mirrors[index];
		return mirror ? mirrored(carried, mirror, triangle.kappa) : carried;
	}, point);

export const mirrorsBetween = (
	triangle: Triangle,
	from: Vec3,
	toward: Vec3,
): number =>
	flipsOf(triangle, flipped(triangle, toward, flipsOf(triangle, from))).length;

export type Tile = { face: number; centre: Vec3 };

// The tile a point is in: which kind of face, and the point the face is
// built around. For a tiling drawn by its mirrors (`cells`) the tiles are
// the pieces around each copy of the generator instead.
export const tileAt = (
	triangle: Triangle,
	placement: Placement,
	cells: boolean,
	point: Vec3,
): Tile => {
	const flips = flipsOf(triangle, point);
	const folded = flipped(triangle, point, flips);
	const [first, second, third] = placement.spokes.map((spoke) =>
		dot(spoke, folded),
	) as [number, number, number];
	const face = first < 0 && second < 0 ? 0 : first >= 0 && third < 0 ? 1 : 2;
	const middle = cells ? placement.generator : triangle.corners[face];
	return {
		face: cells ? 0 : face,
		centre: flipped(triangle, middle ?? placement.generator, flips.reverse()),
	};
};

// The same picture from a copy of the same place nearer the first triangle,
// so the numbers stay small however far the plane has been dragged. Returns
// the mirrors used, for anything else that must follow.
export const settled = (
	triangle: Triangle,
	motion: Motion,
): { motion: Motion; flips: number[] } => {
	const column = (index: number): Vec3 => [
		motion[index * 3] ?? 0,
		motion[index * 3 + 1] ?? 0,
		motion[index * 3 + 2] ?? 0,
	];
	const found = flipsOf(triangle, column(2));
	if (found.length < 2) return { motion, flips: [] };
	// An even count, so light and dark triangles do not swap.
	const flips = found.length % 2 === 1 ? [...found, 0] : found;
	const [right, up, middle] = [0, 1, 2].map((index) =>
		flipped(triangle, column(index), flips),
	) as [Vec3, Vec3, Vec3];
	if (triangle.kappa === 0) {
		return { motion: [...right, ...up, ...middle], flips };
	}
	// Rounding creeps in; square the three columns up again.
	const form = (left: Vec3, other: Vec3): number =>
		left[0] * other[0] + left[1] * other[1] - left[2] * other[2];
	const add = (left: Vec3, other: Vec3, share: number): Vec3 => [
		left[0] + other[0] * share,
		left[1] + other[1] * share,
		left[2] + other[2] * share,
	];
	const centre = scaled(middle, 1 / Math.sqrt(-form(middle, middle)));
	const clearRight = add(right, centre, form(right, centre));
	const squareRight = scaled(
		clearRight,
		1 / Math.sqrt(form(clearRight, clearRight)),
	);
	const clearUp = add(
		add(up, centre, form(up, centre)),
		squareRight,
		-form(up, squareRight),
	);
	const squareUp = scaled(clearUp, 1 / Math.sqrt(form(clearUp, clearUp)));
	return { motion: [...squareRight, ...squareUp, ...centre], flips };
};
