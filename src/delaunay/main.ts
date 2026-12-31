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
	GREEN,
	ORANGE,
	type Painting,
	RED,
	WHITE,
	YELLOW,
} from "../endless/paint";
import { createRenderer } from "../endless/renderer";
import { createGrowth, type Face, type Site } from "../graphs/growth";
import { createRandom } from "../random";

// A Delaunay triangulation built one point at a time (Bowyer-Watson), and
// never finished. Each new point is tested against the circle through the
// corners of every triangle: the triangles whose circle it falls inside are
// struck out, and the hole they leave is fanned into new triangles around
// the point. Points keep arriving further out, the view pulls back to keep
// them in the frame, and the old middle shrinks into a knot (growth.ts).
//
// A triangle's colour is its size next to the scale of its own part of the
// picture, from white for the largest down to black for the smallest, so the
// picture is a map of where the points crowd, and pulling back changes no
// colour.

const HALF_WIDTH = 1.5;
const HALF_HEIGHT = 0.8;
const TAU = 2 * Math.PI;
// Points for every time the frame grows by e, and the points placed before
// it starts to grow at all.
const POINTS_PER_FOLD = 180;
const OPENING = 140;
// Seconds per point: slow enough at first to follow, then quickening.
const FIRST_DELAY = 1.5;
const QUICKEN = 0.93;
const LEAST_DELAY = 0.07;
// Seconds the view takes to catch up with the frame.
const VIEW_LAG = 1;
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
	const growth = createGrowth(createRandom(1), {
		halfWidth: HALF_WIDTH,
		halfHeight: HALF_HEIGHT,
		perFold: POINTS_PER_FOLD,
		opening: OPENING,
	});

	// Animation state: advanced every frame or replaced at each point.
	// The point being shown against the circles it breaks, if any.
	let incoming: Site | null = null;
	// Half the height of the frame as shown; trails the real one a little.
	let view = growth.extent();
	let clock = 0;
	let nextAt = 0.6;
	let previousStamp = 0;
	let shownCounters = "";

	const cornersOf = (face: Face): Site[] =>
		face.corners.filter((corner) => corner !== null);

	const colourOf = (corners: readonly Site[]): Colour => {
		const [first, second, third] = corners;
		if (!first || !second || !third) return BLACK;
		const area =
			Math.abs(
				(second.positionX - first.positionX) *
					(third.positionY - first.positionY) -
					(second.positionY - first.positionY) *
						(third.positionX - first.positionX),
			) / 2;
		const scale = (first.scale + second.scale + third.scale) / 3;
		const size = area / (scale * scale);
		return SIZES.find(([least]) => size >= least)?.[1] ?? BLACK;
	};

	const drawCircle = (
		face: Face,
		width: number,
		colour: Colour,
		cover: number,
		random: () => number,
	): void => {
		const radius = Math.sqrt(face.radiusSquared);
		const turn = random() * TAU;
		const xs: number[] = [];
		const ys: number[] = [];
		// A little more than one turn, so the ends overlap like a drawn circle.
		for (let step = 0; step <= 52; step += 1) {
			const angle = turn + (step / 48) * TAU;
			xs.push(face.centerX + radius * Math.cos(angle));
			ys.push(face.centerY + radius * Math.sin(angle));
		}
		drawStroke(painting, xs, ys, width, colour, cover, random);
	};

	// A dab with an uneven edge, as a loaded brush leaves.
	const drawDab = (
		centerX: number,
		centerY: number,
		radius: number,
		colour: Colour,
		random: () => number,
	): void => {
		const turn = random() * TAU;
		const reaches = Array.from(
			{ length: 9 },
			() => radius * (0.8 + 0.4 * random()),
		);
		fillShape(
			painting,
			reaches.map(
				(reach, corner) =>
					centerX + reach * Math.cos(turn + (corner * TAU) / 9),
			),
			reaches.map(
				(reach, corner) =>
					centerY + reach * Math.sin(turn + (corner * TAU) / 9),
			),
			colour,
		);
	};

	// Every mark of a point is as large as the frame was when it arrived.
	const drawPoint = (site: Site): void => {
		const random = createRandom(site.serial * 31 + 5);
		// A white dab under a black one, so a point shows on any colour.
		drawDab(site.positionX, site.positionY, 0.0125 * site.scale, WHITE, random);
		drawDab(site.positionX, site.positionY, 0.0075 * site.scale, BLACK, random);
		if (growth.counts.placed > NUMBERED_POINTS) return;
		drawText(
			painting,
			String(site.serial + 1),
			site.positionX + 0.022 * site.scale,
			site.positionY + 0.012 * site.scale,
			0.05 * site.scale,
			BLACK,
			random,
		);
	};

	// Repaints the whole picture from the triangulation as it stands. Every
	// mark is seeded by what it depicts, so nothing that has not changed moves.
	const repaint = (): void => {
		painting.used = 0;
		painting.sent = 0;
		const faces = [...growth.settled, ...growth.open];
		const broken = incoming ? growth.breaks(incoming) : [];

		// What has been forgotten in the middle is smaller than any triangle
		// still drawn, so it is one dab of the smallest colour.
		drawDab(0, 0, growth.knot() * 1.4, BLACK, createRandom(3));

		for (const face of faces) {
			const corners = cornersOf(face);
			if (corners.length < 3) continue;
			fillShape(
				painting,
				corners.map((corner) => corner.positionX),
				corners.map((corner) => corner.positionY),
				colourOf(corners),
			);
		}

		// Two faces share an edge, each running along it the opposite way, so
		// drawing it only from its earlier end draws it once.
		for (const face of faces) {
			const [first, second, third] = face.corners;
			for (const [from, to] of [
				[first, second],
				[second, third],
				[third, first],
			] as const) {
				if (!from || !to || from.serial > to.serial) continue;
				const length = Math.hypot(
					to.positionX - from.positionX,
					to.positionY - from.positionY,
				);
				drawStroke(
					painting,
					[from.positionX, to.positionX],
					[from.positionY, to.positionY],
					Math.min(0.0055 * Math.max(from.scale, to.scale), length * 0.15),
					BLACK,
					0.95,
					createRandom(from.serial * 4096 + to.serial),
				);
			}
		}

		// The triangles the incoming point breaks: each is struck through, and
		// the circle that convicts it is drawn.
		const scale = incoming?.scale ?? 1;
		for (const face of broken) {
			const corners = cornersOf(face);
			const [first, second, third] = corners;
			if (!first || !second || !third) continue;
			const random = createRandom(first.serial * 7919 + second.serial);
			if (face.radiusSquared < 9 * scale * scale) {
				drawCircle(face, 0.007 * scale, RED, 0.9, random);
			}
			const middleX =
				(first.positionX + second.positionX + third.positionX) / 3;
			const middleY =
				(first.positionY + second.positionY + third.positionY) / 3;
			drawStroke(
				painting,
				[first.positionX, middleX * 2 - first.positionX],
				[first.positionY, middleY * 2 - first.positionY],
				0.009 * scale,
				RED,
				0.9,
				random,
			);
		}

		for (const site of growth.sites) drawPoint(site);
		if (!incoming) return;
		drawPoint(incoming);
		drawLoops(
			painting,
			incoming.positionX,
			incoming.positionY,
			0.035 * scale,
			0.005 * scale,
			BLACK,
			createRandom(incoming.serial),
		);
	};

	const advance = (): void => {
		const delay = Math.max(
			FIRST_DELAY * QUICKEN ** growth.counts.placed,
			LEAST_DELAY,
		);
		if (!incoming) {
			incoming = growth.arrive();
			nextAt += delay * 0.6;
			return;
		}
		// Placing a point may rescale every coordinate; the view goes with it.
		view *= growth.place(incoming).factor;
		incoming = null;
		nextAt += delay * 0.4;
	};

	const frame = (stamp: number): void => {
		window.requestAnimationFrame(frame);
		// Clamp so a background tab does not come back with one huge step.
		const elapsed = Math.min((stamp - previousStamp) / 1000, 0.1);
		previousStamp = stamp;
		const delta = elapsed * (reducedMotion.matches ? 0.3 : 1);
		clock += delta;

		// Reassigned if any step ran, so the picture is repainted once.
		let changed = false;
		for (let step = 0; step < 8 && clock >= nextAt; step += 1) {
			advance();
			changed = true;
		}
		if (changed) repaint();
		// The view closes a fixed share of its gap to the frame every second,
		// so it pulls back smoothly however the points arrive.
		view *= (growth.extent() / view) ** (1 - Math.exp(-delta / VIEW_LAG));

		const { placed, standing, struck } = growth.counts;
		const counters = `points ${String(placed).padStart(5)}   triangles ${String(standing).padStart(5)}   struck out ${String(struck).padStart(5)}`;
		if (counters !== shownCounters) {
			shownCounters = counters;
			liveLabel.textContent = counters;
		}

		renderer.resize();
		// Framed a little low and wide, clear of the label.
		renderer.draw(painting, 0, -0.2 * view, 1.12 * view);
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
