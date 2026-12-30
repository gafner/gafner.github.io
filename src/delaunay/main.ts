import "../site";
import { requireElement, showFailure } from "../dom";
import {
	BLACK,
	BLUE,
	type Colour,
	createPainting,
	drawLoops,
	drawStroke,
	drawText,
	fillShape,
	GRAPHITE,
	GREEN,
	ORANGE,
	type Painting,
	RED,
	WHITE,
	YELLOW,
} from "../endless/paint";
import { createRenderer } from "../endless/renderer";
import {
	createTriangulation,
	type Points,
	type Triangle,
	type Triangulation,
} from "../graphs/geometry";
import { createRandom } from "../random";

// A Delaunay triangulation built one point at a time (Bowyer-Watson). Each
// new point is tested against the circle through the corners of every
// triangle: the triangles whose circle it falls inside are struck out, and
// the hole they leave is fanned into new triangles around the point.
//
// A triangle's colour is its size, from white for the largest down to black
// for the smallest, so the picture ends as a map of where the points crowd.

const POINT_COUNT = 520;
const HALF_WIDTH = 1.5;
const HALF_HEIGHT = 0.8;
const TAU = 2 * Math.PI;
// Seconds per point: slow enough at first to follow, then quickening.
const FIRST_DELAY = 1.5;
const QUICKEN = 0.93;
const LEAST_DELAY = 0.035;
const CIRCLES_PER_SECOND = 220;
const HOLD_SECONDS = 7;
const NUMBERED_POINTS = 22;

// Area thresholds, largest first, and the pigment for each.
const SIZES: readonly (readonly [number, Colour])[] = [
	[0.3, WHITE],
	[0.1, YELLOW],
	[0.035, ORANGE],
	[0.013, RED],
	[0.005, GREEN],
	[0.002, BLUE],
	[0, BLACK],
];

// Points in a few crowds of different tightness, a sweeping arc and a thin
// scatter between them, so the triangles come in every size.
const scatter = (random: () => number): Points => {
	const crowds = Array.from({ length: 5 }, () => ({
		centerX: (random() * 2 - 1) * HALF_WIDTH * 0.8,
		centerY: (random() * 2 - 1) * HALF_HEIGHT * 0.75,
		spread: 0.04 + random() * 0.22,
	}));
	const arcTurn = random() * TAU;
	const xs: number[] = [];
	const ys: number[] = [];
	const tooClose = (pointX: number, pointY: number): boolean =>
		xs.some(
			(otherX, index) =>
				Math.hypot(otherX - pointX, (ys[index] ?? 0) - pointY) < 0.014,
		);
	const candidate = (): readonly [number, number] => {
		const kind = random();
		if (kind < 0.2) {
			return [
				(random() * 2 - 1) * HALF_WIDTH,
				(random() * 2 - 1) * HALF_HEIGHT,
			];
		}
		if (kind < 0.42) {
			const along = arcTurn + random() * 3.4;
			const radius = 0.55 + along * 0.09 + (random() - 0.5) * 0.05;
			return [radius * 1.5 * Math.cos(along), radius * Math.sin(along)];
		}
		const crowd = crowds[Math.floor(random() * crowds.length)];
		// Two uniform samples added give a soft-edged crowd.
		const reach = (crowd?.spread ?? 0.1) * (random() + random());
		const angle = random() * TAU;
		return [
			(crowd?.centerX ?? 0) + reach * Math.cos(angle),
			(crowd?.centerY ?? 0) + reach * Math.sin(angle),
		];
	};
	for (
		let attempt = 0;
		attempt < 40000 && xs.length < POINT_COUNT;
		attempt += 1
	) {
		const [pointX, pointY] = candidate();
		if (Math.abs(pointX) > HALF_WIDTH || Math.abs(pointY) > HALF_HEIGHT)
			continue;
		if (tooClose(pointX, pointY)) continue;
		xs.push(pointX);
		ys.push(pointY);
	}
	return { xs, ys };
};

type Picture = {
	points: Points;
	triangulation: Triangulation;
	// Number of points already in the triangulation.
	placed: number;
	// True while the next point is shown against the circles it breaks.
	testing: boolean;
	// How many closing circles have been drawn; -1 before the end.
	circled: number;
	removed: number;
};

const start = (): void => {
	const canvas = requireElement<HTMLCanvasElement>("stage");
	const liveLabel = requireElement("live");
	const gl = canvas.getContext("webgl2", { antialias: true, alpha: false });
	if (!gl) {
		showFailure(
			"This piece needs WebGL2, which this browser does not provide.",
		);
		return;
	}
	const painting: Painting = createPainting(400_000);
	const renderer = createRenderer(gl, canvas, painting);
	const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

	const begin = (seed: number): Picture => {
		const points = scatter(createRandom(seed));
		return {
			points,
			triangulation: createTriangulation(points),
			placed: 0,
			testing: false,
			circled: -1,
			removed: 0,
		};
	};

	// Animation state: replaced per picture or advanced every frame.
	let pictures = 1;
	let picture = begin(pictures);
	let clock = 0;
	let nextAt = 0.6;
	let heldSeconds = 0;
	let pendingCircles = 0;
	let previousStamp = 0;
	let shownCounters = "";

	const cornerXs = (triangle: Triangle): number[] =>
		triangle.corners.map((corner) => picture.points.xs[corner] ?? 0);
	const cornerYs = (triangle: Triangle): number[] =>
		triangle.corners.map((corner) => picture.points.ys[corner] ?? 0);

	const isWhole = (triangle: Triangle): boolean =>
		!triangle.corners.some((corner) => picture.triangulation.isHelper(corner));

	const colourOf = (triangle: Triangle): Colour => {
		const [firstX = 0, secondX = 0, thirdX = 0] = cornerXs(triangle);
		const [firstY = 0, secondY = 0, thirdY = 0] = cornerYs(triangle);
		const area =
			Math.abs(
				(secondX - firstX) * (thirdY - firstY) -
					(secondY - firstY) * (thirdX - firstX),
			) / 2;
		return SIZES.find(([least]) => area >= least)?.[1] ?? BLACK;
	};

	const drawCircle = (
		triangle: Triangle,
		width: number,
		colour: Colour,
		cover: number,
		random: () => number,
	): void => {
		const radius = Math.sqrt(triangle.radiusSquared);
		const turn = random() * TAU;
		const xs: number[] = [];
		const ys: number[] = [];
		// A little more than one turn, so the ends overlap like a drawn circle.
		for (let step = 0; step <= 52; step += 1) {
			const angle = turn + (step / 48) * TAU;
			xs.push(triangle.centerX + radius * Math.cos(angle));
			ys.push(triangle.centerY + radius * Math.sin(angle));
		}
		drawStroke(painting, xs, ys, width, colour, cover, random);
	};

	const drawPoint = (point: number): void => {
		const random = createRandom(point * 31 + 5);
		const pointX = picture.points.xs[point] ?? 0;
		const pointY = picture.points.ys[point] ?? 0;
		// A white dab under a black one, so a point shows on any colour.
		for (const [radius, colour] of [
			[0.0125, WHITE],
			[0.0075, BLACK],
		] as const) {
			const turn = random() * TAU;
			const reaches = Array.from(
				{ length: 9 },
				() => radius * (0.8 + 0.4 * random()),
			);
			fillShape(
				painting,
				reaches.map(
					(reach, corner) =>
						pointX + reach * Math.cos(turn + (corner * TAU) / 9),
				),
				reaches.map(
					(reach, corner) =>
						pointY + reach * Math.sin(turn + (corner * TAU) / 9),
				),
				colour,
			);
		}
		if (picture.placed > NUMBERED_POINTS) return;
		drawText(
			painting,
			String(point + 1),
			pointX + 0.022,
			pointY + 0.012,
			0.05,
			BLACK,
			random,
		);
	};

	// Repaints the whole picture from the triangulation as it stands. Every
	// mark is seeded by what it depicts, so nothing that has not changed moves.
	const repaint = (): void => {
		painting.used = 0;
		painting.sent = 0;
		const { points, triangulation } = picture;
		const incoming = picture.placed;
		const incomingX = points.xs[incoming] ?? 0;
		const incomingY = points.ys[incoming] ?? 0;
		const broken = picture.testing
			? triangulation.triangles.filter(
					(triangle) =>
						(incomingX - triangle.centerX) ** 2 +
							(incomingY - triangle.centerY) ** 2 <
						triangle.radiusSquared,
				)
			: [];

		for (const triangle of triangulation.triangles) {
			if (!isWhole(triangle)) continue;
			fillShape(
				painting,
				cornerXs(triangle),
				cornerYs(triangle),
				colourOf(triangle),
			);
		}

		const drawn = new Set<number>();
		for (const triangle of triangulation.triangles) {
			const [first, second, third] = triangle.corners;
			for (const [from, to] of [
				[first, second],
				[second, third],
				[third, first],
			] as const) {
				if (triangulation.isHelper(from) || triangulation.isHelper(to))
					continue;
				const key = Math.min(from, to) * 4096 + Math.max(from, to);
				if (drawn.has(key)) continue;
				drawn.add(key);
				drawStroke(
					painting,
					[points.xs[from] ?? 0, points.xs[to] ?? 0],
					[points.ys[from] ?? 0, points.ys[to] ?? 0],
					0.0055,
					BLACK,
					0.95,
					createRandom(key),
				);
			}
		}

		// The triangles the incoming point breaks: each is struck through, and
		// the circle that convicts it is drawn.
		for (const triangle of broken) {
			const random = createRandom(
				(triangle.corners[0] ?? 0) * 7919 + (triangle.corners[1] ?? 0),
			);
			if (triangle.radiusSquared < 9) {
				drawCircle(triangle, 0.007, RED, 0.9, random);
			}
			if (!isWhole(triangle)) continue;
			const xs = cornerXs(triangle);
			const ys = cornerYs(triangle);
			const middleX = ((xs[0] ?? 0) + (xs[1] ?? 0) + (xs[2] ?? 0)) / 3;
			const middleY = ((ys[0] ?? 0) + (ys[1] ?? 0) + (ys[2] ?? 0)) / 3;
			drawStroke(
				painting,
				[xs[0] ?? 0, middleX * 2 - (xs[0] ?? 0)],
				[ys[0] ?? 0, middleY * 2 - (ys[0] ?? 0)],
				0.009,
				RED,
				0.9,
				random,
			);
		}

		for (let point = 0; point < picture.placed; point += 1) drawPoint(point);
		if (!picture.testing) return;
		drawPoint(incoming);
		drawLoops(
			painting,
			incomingX,
			incomingY,
			0.035,
			0.005,
			BLACK,
			createRandom(incoming),
		);
	};

	const advance = (): void => {
		const delay = Math.max(
			FIRST_DELAY * QUICKEN ** picture.placed,
			LEAST_DELAY,
		);
		if (!picture.testing) {
			picture.testing = true;
			nextAt += delay * 0.6;
			return;
		}
		const before = picture.triangulation.triangles.length;
		const created = picture.triangulation.insert(picture.placed);
		picture.removed +=
			before + created.length - picture.triangulation.triangles.length;
		picture.testing = false;
		picture.placed += 1;
		nextAt += delay * 0.4;
		if (picture.placed === picture.points.xs.length) picture.circled = 0;
	};

	// The closing proof: the circle of every triangle, each one empty.
	const drawClosingCircles = (count: number): void => {
		const whole = picture.triangulation.triangles.filter(isWhole);
		const last = Math.min(picture.circled + count, whole.length);
		for (let index = picture.circled; index < last; index += 1) {
			const triangle = whole[index];
			if (!triangle || triangle.radiusSquared > 0.2) continue;
			drawCircle(triangle, 0.003, GRAPHITE, 0.6, createRandom(index));
		}
		picture.circled = last;
	};

	const frame = (stamp: number): void => {
		window.requestAnimationFrame(frame);
		// Clamp so a background tab does not come back with one huge step.
		const elapsed = Math.min((stamp - previousStamp) / 1000, 0.1);
		previousStamp = stamp;
		const delta = elapsed * (reducedMotion.matches ? 0.3 : 1);
		clock += delta;

		const building = picture.circled < 0;
		// Reassigned if any step ran, so the picture is repainted once.
		let changed = false;
		for (let step = 0; step < 8 && building && clock >= nextAt; step += 1) {
			advance();
			changed = true;
		}
		if (changed) repaint();
		if (!building) {
			pendingCircles += delta * CIRCLES_PER_SECOND;
			const circles = Math.floor(pendingCircles);
			pendingCircles -= circles;
			drawClosingCircles(circles);
			heldSeconds += delta;
		}
		const allCircled =
			picture.circled >= picture.triangulation.triangles.filter(isWhole).length;
		if (!building && allCircled && heldSeconds > HOLD_SECONDS + 4) {
			pictures += 1;
			picture = begin(pictures);
			nextAt = clock + 0.6;
			heldSeconds = 0;
			repaint();
		}

		const triangles = picture.triangulation.triangles.filter(isWhole).length;
		const counters = `points ${String(picture.placed).padStart(3)} / ${picture.points.xs.length}   triangles ${String(triangles).padStart(4)}   struck out ${String(picture.removed).padStart(4)}`;
		if (counters !== shownCounters) {
			shownCounters = counters;
			liveLabel.textContent = counters;
		}

		renderer.resize();
		// Framed a little low and wide, clear of the label.
		renderer.draw(painting, 0, -0.2, 1.12);
	};

	window.requestAnimationFrame((stamp) => {
		previousStamp = stamp;
		frame(stamp);
	});
};

try {
	start();
} catch (error) {
	showFailure(error instanceof Error ? error.message : String(error));
	throw error;
}
