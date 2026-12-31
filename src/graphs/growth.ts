// A Delaunay triangulation that never stops growing (Bowyer-Watson, one
// site at a time). Each site enlarges the frame the next one lands in by a
// fixed share, so the picture grows in proportion to its own size and the
// old middle shrinks towards the origin, as on the endless page.
//
// The work stays bounded because sites only ever arrive outside a disc that
// keeps widening. A face whose circle lies wholly inside that disc can never
// be broken again: it leaves the search, and once it has shrunk into the
// knot at the origin it is forgotten altogether. Coordinates are rescaled
// whenever the frame has grown large, so numbers stay small.

const TAU = 2 * Math.PI;
// Share of the frame's half height that no new site lands inside.
const INNER = 0.42;
// Share of the frame's half height below which nothing is kept.
const KNOT = 0.016;
// The frame is rescaled back to 1 when its half height passes this.
const RESCALE_BEYOND = 4;
// No two sites closer than this share of the frame's half height.
const SPACING = 0.014;

export type Site = {
	// Order of arrival, from 0.
	serial: number;
	positionX: number;
	positionY: number;
	// Half height of the frame when the site arrived: the scale of its part
	// of the picture. Rescaled together with the coordinates.
	scale: number;
};

export type Face = {
	// Counter-clockwise. A face whose last corner is null lies outside the
	// hull: it reaches from the hull edge between the other two to infinity.
	corners: readonly [Site, Site, Site | null];
	centerX: number;
	centerY: number;
	radiusSquared: number;
};

export type Change = {
	// Faces the new site broke, and the ones fanned around it in their place.
	struck: Face[];
	created: Face[];
	// Faces that shrank into the knot and were dropped.
	forgotten: Face[];
	// What every coordinate was multiplied by; 1 unless the frame was rescaled.
	factor: number;
};

export type Growth = {
	// Sites still large enough to see, oldest first.
	sites: Site[];
	// Faces a later site may still break, those outside the hull among them.
	open: Face[];
	// Faces no later site can reach, kept only to be drawn.
	settled: Face[];
	// Sites placed, triangles standing and triangles struck out, since the start.
	counts: { placed: number; standing: number; struck: number };
	// Half the height of the frame the next site lands in.
	extent: () => number;
	// Radius of the knot at the origin, inside which nothing is kept.
	knot: () => number;
	// Chooses where the next site lands, without placing it.
	arrive: () => Site;
	// The faces a site would break.
	breaks: (site: Site) => Face[];
	place: (site: Site) => Change;
};

export type Frame = {
	// Half the frame, in units of its half height times `halfHeight`.
	halfWidth: number;
	halfHeight: number;
	// Sites per doubling-and-a-bit: the frame grows by e for every this many.
	perFold: number;
	// Sites placed before the frame starts to grow; growth then eases in over
	// as many again.
	opening: number;
};

const isReal = (face: Face): boolean => face.corners[2] !== null;

export const realFaces = (faces: readonly Face[]): Face[] =>
	faces.filter(isReal);

const serialOf = (site: Site | null): number => (site ? site.serial : -1);

const outsideEdge = (
	from: Site,
	to: Site,
	pointX: number,
	pointY: number,
): boolean =>
	(to.positionX - from.positionX) * (pointY - from.positionY) -
		(to.positionY - from.positionY) * (pointX - from.positionX) >
	0;

const isBroken = (face: Face, pointX: number, pointY: number): boolean => {
	const [first, second, third] = face.corners;
	// Outside the hull the circle has opened into the half plane past the edge.
	if (!third) return outsideEdge(first, second, pointX, pointY);
	return (
		(pointX - face.centerX) ** 2 + (pointY - face.centerY) ** 2 <
		face.radiusSquared
	);
};

const makeFace = (first: Site, second: Site, third: Site | null): Face => {
	if (!third) {
		return {
			corners: [first, second, null],
			centerX: 0,
			centerY: 0,
			radiusSquared: 0,
		};
	}
	const secondX = second.positionX - first.positionX;
	const secondY = second.positionY - first.positionY;
	const thirdX = third.positionX - first.positionX;
	const thirdY = third.positionY - first.positionY;
	const scale = 2 * (secondX * thirdY - secondY * thirdX);
	const secondNorm = secondX * secondX + secondY * secondY;
	const thirdNorm = thirdX * thirdX + thirdY * thirdY;
	const offsetX = (thirdY * secondNorm - secondY * thirdNorm) / scale;
	const offsetY = (secondX * thirdNorm - thirdX * secondNorm) / scale;
	return {
		corners: [first, second, third],
		centerX: first.positionX + offsetX,
		centerY: first.positionY + offsetY,
		radiusSquared: offsetX * offsetX + offsetY * offsetY,
	};
};

// The face on a rim edge and the new site, turned so that a null corner
// comes last.
const fan = (from: Site | null, to: Site | null, site: Site): Face | null => {
	if (from && to) return makeFace(from, to, site);
	if (from) return makeFace(site, from, null);
	if (to) return makeFace(to, site, null);
	return null;
};

const reachOf = (site: Site): number =>
	Math.hypot(site.positionX, site.positionY);

type Crowd = { centerX: number; centerY: number; spread: number; left: number };
type Arc = { turn: number; scale: number; left: number };

export const createGrowth = (random: () => number, frame: Frame): Growth => {
	// Reassigned as the frame grows and is rescaled.
	let extent = 1;
	// The extent the picture opened at, so the disc below starts from nothing.
	let opened = 1;
	// Radius no new site lands inside. Only ever grows, apart from rescaling.
	let inner = 0;

	const newCrowd = (): Crowd => {
		// Reassigned until the centre is clear of the inner disc.
		let centerX = 0;
		let centerY = 0;
		for (let attempt = 0; attempt < 8; attempt += 1) {
			centerX = (random() * 2 - 1) * frame.halfWidth * extent * 0.8;
			centerY = (random() * 2 - 1) * frame.halfHeight * extent * 0.75;
			if (Math.hypot(centerX, centerY) >= inner) break;
		}
		return {
			centerX,
			centerY,
			spread: (0.04 + random() * 0.22) * extent,
			left: 25 + Math.floor(random() * 60),
		};
	};
	const newArc = (): Arc => ({
		turn: random() * TAU,
		scale: extent,
		left: 40 + Math.floor(random() * 50),
	});

	const crowds = Array.from({ length: 5 }, newCrowd);
	// Reassigned when the arc has given all its sites.
	let arc = newArc();

	// Sites come in a few crowds of different tightness, along a sweeping arc
	// and as a thin scatter between them, so the faces come in every size.
	// Crowds and arcs are replaced as they are used up, each at the scale of
	// the frame it is born in.
	const candidate = (): readonly [number, number] => {
		const kind = random();
		if (kind < 0.2) {
			return [
				(random() * 2 - 1) * frame.halfWidth * extent,
				(random() * 2 - 1) * frame.halfHeight * extent,
			];
		}
		if (kind < 0.42) {
			if (arc.left <= 0) arc = newArc();
			arc.left -= 1;
			const along = arc.turn + random() * 3.4;
			const radius =
				(0.55 + along * 0.09 + (random() - 0.5) * 0.05) * arc.scale;
			return [radius * 1.5 * Math.cos(along), radius * Math.sin(along)];
		}
		const slot = Math.floor(random() * crowds.length);
		const stale = crowds[slot];
		const spent =
			!stale ||
			stale.left <= 0 ||
			Math.hypot(stale.centerX, stale.centerY) < inner;
		const crowd = spent ? newCrowd() : stale;
		crowds[slot] = crowd;
		crowd.left -= 1;
		// Two uniform samples added give a soft-edged crowd.
		const reach = crowd.spread * (random() + random());
		const angle = random() * TAU;
		return [
			crowd.centerX + reach * Math.cos(angle),
			crowd.centerY + reach * Math.sin(angle),
		];
	};

	const growth: Growth = {
		sites: [],
		open: [],
		settled: [],
		counts: { placed: 0, standing: 0, struck: 0 },
		extent: () => extent,
		knot: () => KNOT * extent,
		arrive: () => {
			const tooClose = (pointX: number, pointY: number): boolean =>
				growth.sites.some(
					(site) =>
						Math.hypot(site.positionX - pointX, site.positionY - pointY) <
						SPACING * extent,
				);
			// Reassigned on every attempt; the last one stands if all fail.
			let pointX = frame.halfWidth * extent;
			let pointY = frame.halfHeight * extent;
			for (let attempt = 0; attempt < 400; attempt += 1) {
				[pointX, pointY] = candidate();
				const inFrame =
					Math.abs(pointX) <= frame.halfWidth * extent &&
					Math.abs(pointY) <= frame.halfHeight * extent;
				if (!inFrame || Math.hypot(pointX, pointY) < inner) continue;
				if (!tooClose(pointX, pointY)) break;
			}
			return {
				serial: growth.counts.placed,
				positionX: pointX,
				positionY: pointY,
				scale: extent,
			};
		},
		breaks: (site) =>
			growth.open.filter((face) =>
				isBroken(face, site.positionX, site.positionY),
			),
		place: (site) => {
			const struck = growth.breaks(site);
			const gone = new Set(struck);
			// An edge shared by two struck faces is interior to the hole; only
			// edges seen from one side are on its rim.
			const rim = new Map<string, readonly [Site | null, Site | null]>();
			for (const face of struck) {
				const [first, second, third] = face.corners;
				for (const [from, to] of [
					[first, second],
					[second, third],
					[third, first],
				] as const) {
					const back = `${serialOf(to)}:${serialOf(from)}`;
					if (rim.delete(back)) continue;
					rim.set(`${serialOf(from)}:${serialOf(to)}`, [from, to]);
				}
			}
			const created = [...rim.values()]
				.map(([from, to]) => fan(from, to, site))
				.filter((face) => face !== null);
			growth.sites.push(site);
			growth.counts.placed += 1;
			// The third site makes the first face, with the plane around it.
			const seeded = growth.sites.length === 3 && growth.open.length === 0;
			const [first, second] = growth.sites;
			const turnsLeft =
				first && second
					? outsideEdge(first, second, site.positionX, site.positionY)
					: false;
			const seed =
				seeded && first && second
					? [
							turnsLeft
								? makeFace(first, second, site)
								: makeFace(second, first, site),
						]
					: [];
			for (const face of seed) {
				const [cornerA, cornerB, cornerC] = face.corners;
				if (!cornerC) continue;
				created.push(
					face,
					makeFace(cornerB, cornerA, null),
					makeFace(cornerC, cornerB, null),
					makeFace(cornerA, cornerC, null),
				);
			}
			growth.counts.struck += realFaces(struck).length;
			growth.counts.standing +=
				realFaces(created).length - realFaces(struck).length;

			// Every site widens the frame a little, and the disc with it.
			const eased = Math.min(
				Math.max((growth.counts.placed - frame.opening) / frame.opening, 0),
				1,
			);
			extent *= Math.exp(eased / frame.perFold);
			inner = Math.max(inner, INNER * (extent - opened));

			const stillOpen: Face[] = [];
			for (const face of [
				...growth.open.filter((kept) => !gone.has(kept)),
				...created,
			]) {
				const closed =
					isReal(face) &&
					Math.hypot(face.centerX, face.centerY) +
						Math.sqrt(face.radiusSquared) <
						inner;
				(closed ? growth.settled : stillOpen).push(face);
			}
			growth.open = stillOpen;

			const knot = KNOT * extent;
			const forgotten: Face[] = [];
			const remembered: Face[] = [];
			for (const face of growth.settled) {
				const visible = face.corners.some(
					(corner) => corner !== null && reachOf(corner) >= knot,
				);
				(visible ? remembered : forgotten).push(face);
			}
			growth.settled = remembered;
			growth.sites = growth.sites.filter((kept) => reachOf(kept) >= knot);

			const factor = extent > RESCALE_BEYOND ? 1 / extent : 1;
			if (factor !== 1) rescale(factor);
			return { struck, created, forgotten, factor };
		},
	};

	const rescale = (factor: number): void => {
		// A site inside the knot can still be the corner of a face that is kept.
		const all = new Set(growth.sites);
		for (const face of [...growth.open, ...growth.settled]) {
			for (const corner of face.corners) {
				if (corner) all.add(corner);
			}
		}
		for (const site of all) {
			site.positionX *= factor;
			site.positionY *= factor;
			site.scale *= factor;
		}
		for (const face of [...growth.open, ...growth.settled]) {
			face.centerX *= factor;
			face.centerY *= factor;
			face.radiusSquared *= factor * factor;
		}
		for (const crowd of crowds) {
			crowd.centerX *= factor;
			crowd.centerY *= factor;
			crowd.spread *= factor;
		}
		arc.scale *= factor;
		extent *= factor;
		opened *= factor;
		inner *= factor;
	};

	return growth;
};
