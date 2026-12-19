import { WORLD_HALF_HEIGHT, WORLD_HALF_WIDTH } from "./store";

export type Points = { xs: number[]; ys: number[] };
export type Link = readonly [number, number];

type Void = { centerX: number; centerY: number; radius: number };

// Scatters points with a minimum spacing (dart throwing on a grid), leaving a
// few circular voids so that anything spreading over the graph has to bend.
export const scatterPoints = (
	random: () => number,
	target: number,
	voidCount: number,
): Points => {
	const area = 4 * WORLD_HALF_WIDTH * WORLD_HALF_HEIGHT;
	const spacing = 0.78 * Math.sqrt(area / target);
	const voids: Void[] = Array.from({ length: voidCount }, () => ({
		centerX: (random() * 2 - 1) * WORLD_HALF_WIDTH * 0.75,
		centerY: (random() * 2 - 1) * WORLD_HALF_HEIGHT * 0.7,
		radius: 0.12 + random() * 0.16,
	}));
	const columns = Math.ceil((2 * WORLD_HALF_WIDTH) / spacing);
	const rows = Math.ceil((2 * WORLD_HALF_HEIGHT) / spacing);
	const cells = new Int32Array(columns * rows).fill(-1);
	const xs: number[] = [];
	const ys: number[] = [];

	const tooClose = (pointX: number, pointY: number): boolean => {
		const column = Math.floor((pointX + WORLD_HALF_WIDTH) / spacing);
		const row = Math.floor((pointY + WORLD_HALF_HEIGHT) / spacing);
		for (let nearRow = row - 1; nearRow <= row + 1; nearRow += 1) {
			for (
				let nearColumn = column - 1;
				nearColumn <= column + 1;
				nearColumn += 1
			) {
				if (nearRow < 0 || nearRow >= rows) continue;
				if (nearColumn < 0 || nearColumn >= columns) continue;
				const other = cells[nearRow * columns + nearColumn] ?? -1;
				if (other < 0) continue;
				const gapX = (xs[other] ?? 0) - pointX;
				const gapY = (ys[other] ?? 0) - pointY;
				if (gapX * gapX + gapY * gapY < spacing * spacing) return true;
			}
		}
		return false;
	};

	const attempts = target * 30;
	for (
		let attempt = 0;
		attempt < attempts && xs.length < target;
		attempt += 1
	) {
		const pointX = (random() * 2 - 1) * WORLD_HALF_WIDTH * 0.999;
		const pointY = (random() * 2 - 1) * WORLD_HALF_HEIGHT * 0.999;
		const inVoid = voids.some(
			(hole) =>
				Math.hypot(pointX - hole.centerX, pointY - hole.centerY) < hole.radius,
		);
		if (inVoid || tooClose(pointX, pointY)) continue;
		const column = Math.floor((pointX + WORLD_HALF_WIDTH) / spacing);
		const row = Math.floor((pointY + WORLD_HALF_HEIGHT) / spacing);
		cells[row * columns + column] = xs.length;
		xs.push(pointX);
		ys.push(pointY);
	}
	return { xs, ys };
};

export type Triangle = {
	corners: readonly [number, number, number];
	centerX: number;
	centerY: number;
	radiusSquared: number;
};

export type Triangulation = {
	// Live triangles, including those still attached to the bounding triangle.
	triangles: Triangle[];
	// Inserts one point and returns the triangles created around it.
	insert: (point: number) => Triangle[];
	// True for the three helper corners of the bounding triangle.
	isHelper: (point: number) => boolean;
};

const circumscribe = (
	xs: readonly number[],
	ys: readonly number[],
	first: number,
	second: number,
	third: number,
): Triangle => {
	const firstX = xs[first] ?? 0;
	const firstY = ys[first] ?? 0;
	const secondX = (xs[second] ?? 0) - firstX;
	const secondY = (ys[second] ?? 0) - firstY;
	const thirdX = (xs[third] ?? 0) - firstX;
	const thirdY = (ys[third] ?? 0) - firstY;
	const scale = 2 * (secondX * thirdY - secondY * thirdX);
	const secondNorm = secondX * secondX + secondY * secondY;
	const thirdNorm = thirdX * thirdX + thirdY * thirdY;
	const offsetX = (thirdY * secondNorm - secondY * thirdNorm) / scale;
	const offsetY = (secondX * thirdNorm - thirdX * secondNorm) / scale;
	return {
		corners: [first, second, third],
		centerX: firstX + offsetX,
		centerY: firstY + offsetY,
		radiusSquared: offsetX * offsetX + offsetY * offsetY,
	};
};

// Bowyer-Watson: to insert a point, remove every triangle whose circumcircle
// contains it, then fan new triangles from the point to the rim of the hole.
export const createTriangulation = (points: Points): Triangulation => {
	const xs = [...points.xs, -20, 20, 0];
	const ys = [...points.ys, -10, -10, 20];
	const helperStart = points.xs.length;
	const triangulation: Triangulation = {
		triangles: [
			circumscribe(xs, ys, helperStart, helperStart + 1, helperStart + 2),
		],
		insert: (point) => {
			const pointX = xs[point] ?? 0;
			const pointY = ys[point] ?? 0;
			const kept: Triangle[] = [];
			const rim = new Map<string, Link>();
			for (const triangle of triangulation.triangles) {
				const gapX = pointX - triangle.centerX;
				const gapY = pointY - triangle.centerY;
				if (gapX * gapX + gapY * gapY >= triangle.radiusSquared) {
					kept.push(triangle);
					continue;
				}
				// An edge shared by two removed triangles is interior to the
				// hole; only edges seen once are on its rim.
				const [first, second, third] = triangle.corners;
				for (const [from, to] of [
					[first, second],
					[second, third],
					[third, first],
				] as const) {
					const key = from < to ? `${from}:${to}` : `${to}:${from}`;
					if (!rim.delete(key)) rim.set(key, [from, to]);
				}
			}
			const created = [...rim.values()].map(([from, to]) =>
				circumscribe(xs, ys, from, to, point),
			);
			triangulation.triangles = [...kept, ...created];
			return created;
		},
		isHelper: (point) => point >= helperStart,
	};
	return triangulation;
};

export const triangleLinks = (
	triangles: readonly Triangle[],
	isHelper: (point: number) => boolean,
): Link[] => {
	const links = new Map<string, Link>();
	for (const triangle of triangles) {
		const [first, second, third] = triangle.corners;
		for (const [from, to] of [
			[first, second],
			[second, third],
			[third, first],
		] as const) {
			if (isHelper(from) || isHelper(to)) continue;
			const low = Math.min(from, to);
			const high = Math.max(from, to);
			links.set(`${low}:${high}`, [low, high]);
		}
	}
	return [...links.values()];
};

export const delaunayLinks = (points: Points): Link[] => {
	const triangulation = createTriangulation(points);
	points.xs.forEach((_unused, point) => {
		triangulation.insert(point);
	});
	return triangleLinks(triangulation.triangles, triangulation.isHelper);
};

export const linkLength = (points: Points, [from, to]: Link): number =>
	Math.hypot(
		(points.xs[from] ?? 0) - (points.xs[to] ?? 0),
		(points.ys[from] ?? 0) - (points.ys[to] ?? 0),
	);

// A planar mesh over the points: Delaunay links, minus the long ones that
// would bridge a void or run along the hull.
export const meshLinks = (points: Points): Link[] => {
	const links = delaunayLinks(points);
	const lengths = links.map((link) => linkLength(points, link));
	const sorted = [...lengths].sort((low, high) => low - high);
	const median = sorted[Math.floor(sorted.length / 2)] ?? 0;
	return links.filter((_unused, index) => (lengths[index] ?? 0) < median * 1.9);
};

export const adjacency = (
	nodeCount: number,
	links: readonly Link[],
): number[][] => {
	// Each entry is a flat list of (neighbour, link index) pairs.
	const neighbours: number[][] = Array.from({ length: nodeCount }, () => []);
	links.forEach(([from, to], index) => {
		neighbours[from]?.push(to, index);
		neighbours[to]?.push(from, index);
	});
	return neighbours;
};
