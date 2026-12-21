// An endless plane of irregular cells. Nothing is stored: whether a site
// exists, where it is and whether it is a wall are all pure functions of its
// (row, column), so the plane can be asked about anywhere, at any time.
//
// Sites are scattered evenly in log-polar space, which makes cells grow in
// proportion to their distance from the origin. Zooming out therefore never
// changes how the plane looks, and can go on for ever. A cell is the Voronoi
// region of its site; cells that share an edge are neighbours.

export const TAU = 2 * Math.PI;
// Distance between rows, in units of log radius. Also the size of a cell
// relative to its distance from the origin.
export const SPACING = 0.08;
export const COLUMNS = Math.round(TAU / SPACING);
const COLUMN_ANGLE = TAU / COLUMNS;
const REACH = 4;

export type Cell = {
	id: number;
	row: number;
	logRadius: number;
	angle: number;
	siteX: number;
	siteY: number;
	// Rough width of the cell, in the same units as its coordinates.
	size: number;
	wall: boolean;
	cornerXs: number[];
	cornerYs: number[];
	// For corner k, the cell across the edge from corner k to corner k + 1,
	// or -1 where the cell was cut off by its bounding shape.
	across: number[];
};

export type World = {
	// Coordinates are relative to this log radius, so they stay small.
	base: () => number;
	// Moves the base outward and forgets every cell computed against the old one.
	rebase: (amount: number) => void;
	cell: (id: number) => Cell | null;
	// The open cell nearest a point given in log-polar coordinates.
	openCellNear: (logRadius: number, angle: number) => Cell | null;
	rowOf: (id: number) => number;
};

const wrap = (value: number, size: number): number =>
	((value % size) + size) % size;

export const createWorld = (seed: number): World => {
	const hash = (first: number, second: number, salt: number): number => {
		// Reassigned at each mixing step.
		let mixed =
			Math.imul(first ^ 0x9e3779b9, 0x85ebca6b) ^
			Math.imul(second + 0x7f4a7c15, 0xc2b2ae35) ^
			Math.imul(salt + seed * 31 + 1, 0x27d4eb2f);
		mixed ^= mixed >>> 15;
		mixed = Math.imul(mixed, 0x2c1b3c6d);
		mixed ^= mixed >>> 12;
		mixed = Math.imul(mixed, 0x297a2d39);
		mixed ^= mixed >>> 15;
		return (mixed >>> 0) / 4294967296;
	};

	// Smooth noise over the plane, seamless around the origin.
	const noise = (
		logRadius: number,
		angle: number,
		frequency: number,
		periods: number,
		salt: number,
	): number => {
		const along = logRadius * frequency;
		const around = (wrap(angle, TAU) / TAU) * periods;
		const alongCell = Math.floor(along);
		const aroundCell = Math.floor(around);
		const alongBlend = (along - alongCell) ** 2 * (3 - 2 * (along - alongCell));
		const aroundBlend =
			(around - aroundCell) ** 2 * (3 - 2 * (around - aroundCell));
		const corner = (alongStep: number, aroundStep: number): number =>
			hash(alongCell + alongStep, wrap(aroundCell + aroundStep, periods), salt);
		const near = corner(0, 0) + (corner(1, 0) - corner(0, 0)) * alongBlend;
		const far = corner(0, 1) + (corner(1, 1) - corner(0, 1)) * alongBlend;
		return near + (far - near) * aroundBlend;
	};

	// Each row is turned by its own random angle, so columns never line up
	// into spokes.
	const rowTurn = (row: number): number => hash(row, 0, 7) * TAU;

	const siteLogRadius = (row: number, column: number): number =>
		(row + 0.5 + (hash(row, column, 1) - 0.5) * 0.84) * SPACING;

	const siteAngle = (row: number, column: number): number =>
		(column + 0.5 + (hash(row, column, 2) - 0.5) * 0.84) * COLUMN_ANGLE +
		rowTurn(row);

	// Sites are thinned by a slow noise, so some regions have cells several
	// times the size of others.
	const exists = (row: number, column: number): boolean => {
		const density = noise(
			siteLogRadius(row, column),
			siteAngle(row, column),
			0.8,
			4,
			11,
		);
		return hash(row, column, 3) < 0.28 + 0.72 * density;
	};

	// Walls follow the contour lines of another noise, which makes long
	// winding ribbons, broken here and there by a gap.
	const isWall = (row: number, column: number): boolean => {
		const height = noise(
			siteLogRadius(row, column),
			siteAngle(row, column),
			1.3,
			7,
			23,
		);
		return Math.abs(height - 0.5) < 0.045 && hash(row, column, 5) < 0.72;
	};

	// Reassigned by rebase.
	let base = 0;
	let cells = new Map<number, Cell | null>();

	const columnAt = (row: number, angle: number): number =>
		Math.floor(wrap(angle - rowTurn(row), TAU) / COLUMN_ANGLE);

	// Calls back with every existing site within REACH rows and columns.
	const eachNearby = (
		row: number,
		angle: number,
		visit: (nearRow: number, nearColumn: number) => void,
	): void => {
		for (let nearRow = row - REACH; nearRow <= row + REACH; nearRow += 1) {
			const middle = columnAt(nearRow, angle);
			for (let step = -REACH; step <= REACH; step += 1) {
				const nearColumn = wrap(middle + step, COLUMNS);
				if (exists(nearRow, nearColumn)) visit(nearRow, nearColumn);
			}
		}
	};

	const build = (row: number, column: number): Cell | null => {
		if (!exists(row, column)) return null;
		const logRadius = siteLogRadius(row, column);
		const angle = siteAngle(row, column);
		const radius = Math.exp(logRadius - base);
		const siteX = radius * Math.cos(angle);
		const siteY = radius * Math.sin(angle);
		const size = SPACING * radius;

		// Other sites, relative to this one and in units of the cell size.
		const others: { id: number; offsetX: number; offsetY: number }[] = [];
		eachNearby(row, angle, (nearRow, nearColumn) => {
			if (nearRow === row && nearColumn === column) return;
			const nearRadius = Math.exp(siteLogRadius(nearRow, nearColumn) - base);
			const nearAngle = siteAngle(nearRow, nearColumn);
			others.push({
				id: nearRow * COLUMNS + nearColumn,
				offsetX: (nearRadius * Math.cos(nearAngle) - siteX) / size,
				offsetY: (nearRadius * Math.sin(nearAngle) - siteY) / size,
			});
		});
		others.sort(
			(first, second) =>
				first.offsetX ** 2 +
				first.offsetY ** 2 -
				(second.offsetX ** 2 + second.offsetY ** 2),
		);

		// Start from an octagon and cut it with the bisector of every nearby
		// site. What is left is the Voronoi cell.
		let cornerXs = Array.from(
			{ length: 8 },
			(_unused, corner) => 3 * Math.cos((corner * TAU) / 8),
		);
		let cornerYs = Array.from(
			{ length: 8 },
			(_unused, corner) => 3 * Math.sin((corner * TAU) / 8),
		);
		let across = new Array<number>(8).fill(-1);
		for (const other of others) {
			const distanceSquared = other.offsetX ** 2 + other.offsetY ** 2;
			const farthest = cornerXs.reduce(
				(most, cornerX, corner) =>
					Math.max(most, cornerX ** 2 + (cornerYs[corner] ?? 0) ** 2),
				0,
			);
			// A site more than twice as far as the farthest corner cannot cut.
			if (distanceSquared > 4 * farthest) break;
			const nextXs: number[] = [];
			const nextYs: number[] = [];
			const nextAcross: number[] = [];
			// Signed distance past the bisector, scaled; inside is negative.
			const past = (pointX: number, pointY: number): number =>
				pointX * other.offsetX + pointY * other.offsetY - distanceSquared / 2;
			for (let corner = 0; corner < cornerXs.length; corner += 1) {
				const following = (corner + 1) % cornerXs.length;
				const fromX = cornerXs[corner] ?? 0;
				const fromY = cornerYs[corner] ?? 0;
				const toX = cornerXs[following] ?? 0;
				const toY = cornerYs[following] ?? 0;
				const fromPast = past(fromX, fromY);
				const toPast = past(toX, toY);
				if (fromPast <= 0) {
					nextXs.push(fromX);
					nextYs.push(fromY);
					nextAcross.push(across[corner] ?? -1);
				}
				if (fromPast <= 0 === toPast <= 0) continue;
				const share = fromPast / (fromPast - toPast);
				nextXs.push(fromX + (toX - fromX) * share);
				nextYs.push(fromY + (toY - fromY) * share);
				// Leaving the kept side, the next edge runs along the bisector.
				nextAcross.push(fromPast <= 0 ? other.id : (across[corner] ?? -1));
			}
			cornerXs = nextXs;
			cornerYs = nextYs;
			across = nextAcross;
		}

		return {
			id: row * COLUMNS + column,
			row,
			logRadius,
			angle,
			siteX,
			siteY,
			size,
			wall: isWall(row, column),
			cornerXs: cornerXs.map((cornerX) => siteX + cornerX * size),
			cornerYs: cornerYs.map((cornerY) => siteY + cornerY * size),
			across,
		};
	};

	const rowOf = (id: number): number => Math.floor(id / COLUMNS);

	const cell = (id: number): Cell | null => {
		const known = cells.get(id);
		if (known !== undefined) return known;
		const row = rowOf(id);
		const built = build(row, id - row * COLUMNS);
		cells.set(id, built);
		return built;
	};

	const openCellNear = (logRadius: number, angle: number): Cell | null => {
		const row = Math.floor(logRadius / SPACING);
		// Reassigned as closer candidates are found.
		let best: Cell | null = null;
		let bestDistance = Number.POSITIVE_INFINITY;
		eachNearby(row, angle, (nearRow, nearColumn) => {
			if (isWall(nearRow, nearColumn)) return;
			const gapAlong = siteLogRadius(nearRow, nearColumn) - logRadius;
			const gapAround = wrap(
				siteAngle(nearRow, nearColumn) - angle + Math.PI,
				TAU,
			);
			const distance = gapAlong ** 2 + (gapAround - Math.PI) ** 2;
			if (distance >= bestDistance) return;
			const candidate = cell(nearRow * COLUMNS + nearColumn);
			if (!candidate) return;
			best = candidate;
			bestDistance = distance;
		});
		return best;
	};

	return {
		base: () => base,
		rebase: (amount) => {
			base += amount;
			cells = new Map();
		},
		cell,
		openCellNear,
		rowOf,
	};
};
