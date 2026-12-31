// Tessellation: one small piece and a few mirrors, repeated for ever. Flat
// tilings first, then the hyperbolic plane in a disk, then the view from
// inside honeycombs of hyperbolic space, and last a box cut up by a cloud
// of points.

import "../site";
import { requireElement, showFailure } from "../dom";
import { createProgram } from "../gl";
import { createChime, SCALES, type Scale } from "./chime";
import {
	type Cloud,
	cloudOf,
	cubesOf,
	delaunayOf,
	leafAt,
	type Mist,
	MOST_CORNERS,
	MOST_EDGES,
	MOST_POINTS,
	mistsOf,
	pointsAt,
	screenOf,
	viewOf,
} from "./cloud";
import {
	cellsCode,
	octreeCode,
	planeCode,
	spaceCode,
	tetrahedraCode,
} from "./explain";
import { type Colour, PALETTES, type Palette } from "./palettes";
import {
	carry,
	drift,
	flipped,
	lifted,
	type Motion,
	mirrorsBetween,
	moved,
	place,
	STILL,
	settled,
	type Tile,
	type Triangle,
	tileAt,
	times,
	triangleOf,
	type Vec3,
} from "./plane";
import { type Cell, LENGTH, seedPattern } from "./sequence";
import { CELLS, OCTREE, PLANE, SPACE, TETRAHEDRA, VERTEX } from "./shaders";
import {
	type Frame,
	type Honeycomb,
	honeycombOf,
	marksOf,
	roam,
	START,
} from "./space";
import { bent, STYLES, type Style } from "./styles";
import { type Solid, variationsOf } from "./variations";

// Where the generating point sits, as its distances to the three mirrors,
// and what tiling that gives.
type Stop = { weights: Vec3; label: string };

type SpacePaint = { faces: [Colour, Colour, Colour]; deep: Colour };

type PlaneScene = {
	kind: "plane";
	name: string;
	formula: string;
	triangle: Triangle;
	stops: Stop[];
	// Which of PALETTES it starts in.
	palette: number;
	// Outlines nested inside each tile, per unit of the plane; none at 0.
	nest: number;
	// How fast the colours change with distance from the middle; 0 is still.
	flow: number;
	// How far the generating point wanders from its stop.
	sway: number;
	// How far the corners of the tiles are rounded off.
	round: number;
	// Drawn by its mirrors: the tiles are the pieces around the generator.
	cells: boolean;
	// Notes to the octave: the turns about the tiling's main point.
	steps: number;
	// Half widths, in units of the plane.
	edge: number;
	mirrorEdge: number;
	mirrorShow: Vec3;
	dotSize: number;
	parity: number;
	// Units across the shorter side of the screen; the disk ignores it.
	span: number;
	wander: number;
};

type SpaceScene = {
	kind: "space";
	name: string;
	formula: string;
	honeycomb: Honeycomb;
	// The looks it moves through, by itself and at every click.
	looks: Solid[];
	steps: number;
};

// Points drifting in a box, and one way of cutting the box up by them.
type CloudScene = {
	kind: "cloud";
	form: "octree" | "tetrahedra" | "cells";
	name: string;
	formula: string;
	cloud: Cloud;
	looks: Mist[];
	steps: number;
};

type Scene = PlaneScene | SpaceScene | CloudScene;

const pick = <Item>(list: readonly Item[], index: number): Item => {
	const item = list[index];
	if (item === undefined) throw new Error(`nothing at ${index}`);
	return item;
};

const FLAT = triangleOf(6, 3, 2);
const SQUARE = triangleOf(4, 4, 2);
const SEVEN = triangleOf(7, 3, 2);

// Where the generating point can sit to give each uniform tiling of a
// triangle, in an order where each differs from the last by sliding the
// point along one mirror.
const TOUR: Vec3[] = [
	[0, 0, 1],
	[1, 0, 1],
	[1, 0, 0],
	[1, 1, 0],
	[0, 1, 0],
	[0, 1, 1],
	[1, 1, 1],
];

const tour = (names: string[]): Stop[] =>
	TOUR.map((weights, index) => ({ weights, label: pick(names, index) }));

// The tilings a triangle's own mirrors draw: all three, or any two. Each
// serves as both the mirrors shown and the place of the generating point.
const CUTS: Vec3[] = [
	[1, 1, 1],
	[0, 1, 1],
	[1, 0, 1],
	[1, 1, 0],
];

// How many looks each honeycomb has.
const VARIATIONS = 50;

const SCENES: Scene[] = [
	{
		kind: "plane",
		name: "Triangular tiling",
		formula: "six equal triangles at every point",
		triangle: FLAT,
		stops: [{ weights: [0, 0, 1], label: "3.3.3.3.3.3" }],
		palette: 0,
		nest: 2.2,
		flow: 0.45,
		sway: 0.5,
		round: 0.3,
		cells: false,
		steps: 6,
		edge: 0.07,
		mirrorEdge: 0,
		mirrorShow: [0, 0, 0],
		dotSize: 0.13,
		parity: 0,
		span: 5.5,
		wander: 0.6,
	},
	{
		kind: "plane",
		name: "One triangle, seven tilings",
		formula:
			"a point in a 30-60-90 triangle, mirrored; slide it and the tiling changes",
		triangle: FLAT,
		stops: tour([
			"3.3.3.3.3.3  triangular",
			"6.6.6  truncated triangular",
			"3.6.3.6  trihexagonal",
			"3.12.12  truncated hexagonal",
			"6.6.6  hexagonal",
			"3.4.6.4  rhombitrihexagonal",
			"4.6.12  truncated trihexagonal",
		]),
		palette: 3,
		nest: 0,
		flow: 0.3,
		sway: 0.35,
		round: 0.28,
		cells: false,
		steps: 12,
		edge: 0.07,
		mirrorEdge: 0,
		mirrorShow: [0, 0, 0],
		dotSize: 0,
		parity: 0,
		span: 7,
		wander: 1.2,
	},
	{
		kind: "plane",
		name: "Kisrhombille tiling",
		formula: "the mirrors themselves: twelve 30-60-90 triangles about a point",
		triangle: FLAT,
		stops: [{ weights: [1, 1, 1], label: "V4.6.12" }],
		palette: 1,
		nest: 0,
		flow: 0.55,
		sway: 0,
		round: 0.16,
		cells: true,
		steps: 12,
		edge: 0,
		mirrorEdge: 0.035,
		mirrorShow: [1, 1, 1],
		dotSize: 0,
		parity: 0.18,
		span: 6,
		wander: 1.2,
	},
	{
		kind: "plane",
		name: "Tetrakis square tiling",
		formula: "the mirrors of a square: eight 45-45-90 triangles about a point",
		triangle: SQUARE,
		stops: [{ weights: [1, 1, 1], label: "V4.8.8" }],
		palette: 4,
		nest: 4,
		flow: 0,
		sway: 0,
		round: 0.22,
		cells: true,
		steps: 8,
		edge: 0,
		mirrorEdge: 0.04,
		mirrorShow: [1, 1, 1],
		dotSize: 0,
		parity: 0,
		span: 5,
		wander: 1.2,
	},
	{
		kind: "plane",
		name: "Rhombitriheptagonal tiling",
		formula:
			"triangle, square, heptagon, square at every point; it only fits in the hyperbolic plane",
		triangle: SEVEN,
		stops: [{ weights: [0, 1, 1], label: "3.4.7.4" }],
		palette: 2,
		nest: 0,
		flow: 0,
		sway: 0.55,
		round: 0.16,
		cells: false,
		steps: 7,
		edge: 0.035,
		mirrorEdge: 0,
		mirrorShow: [0, 0, 0],
		dotSize: 0,
		parity: 0,
		span: 1,
		wander: 0.7,
	},
	{
		kind: "plane",
		name: "Deltoidal triheptagonal tiling",
		formula: "its dual: one kite for every point of the tiling before",
		triangle: SEVEN,
		stops: [{ weights: [0, 1, 1], label: "V3.4.7.4" }],
		palette: 5,
		nest: 0,
		flow: 0.7,
		sway: 0.22,
		round: 0.14,
		cells: true,
		steps: 7,
		edge: 0,
		mirrorEdge: 0.03,
		mirrorShow: [0, 1, 1],
		dotSize: 0,
		parity: 0,
		span: 1,
		wander: 0.7,
	},
	{
		kind: "plane",
		name: "Seven tilings of the hyperbolic plane",
		formula:
			"the same sliding point, in a triangle whose corners add up to less than 180",
		triangle: SEVEN,
		stops: tour([
			"3.3.3.3.3.3.3  order-7 triangular",
			"7.6.6  truncated order-7 triangular",
			"3.7.3.7  triheptagonal",
			"3.14.14  truncated heptagonal",
			"7.7.7  heptagonal",
			"3.4.7.4  rhombitriheptagonal",
			"4.6.14  truncated triheptagonal",
		]),
		palette: 0,
		nest: 4,
		flow: 0.35,
		sway: 0.35,
		round: 0.14,
		cells: false,
		steps: 7,
		edge: 0.035,
		mirrorEdge: 0,
		mirrorShow: [0, 0, 0],
		dotSize: 0,
		parity: 0,
		span: 1,
		wander: 0.7,
	},
	{
		kind: "space",
		name: "Icosahedral honeycomb",
		formula:
			"{3,5,3}: icosahedra filling hyperbolic space, three around every edge",
		honeycomb: honeycombOf(3, 5, 3),
		looks: variationsOf(VARIATIONS, PALETTES.length, 353),
		steps: 5,
	},
	{
		kind: "space",
		name: "Order-4 dodecahedral honeycomb",
		formula: "{5,3,4}: dodecahedra with square corners, four around every edge",
		honeycomb: honeycombOf(5, 3, 4),
		looks: variationsOf(VARIATIONS, PALETTES.length, 534),
		steps: 12,
	},
	{
		kind: "space",
		name: "Order-5 cubic honeycomb",
		formula:
			"{4,3,5}: cubes, five around every edge, where flat space takes four",
		honeycomb: honeycombOf(4, 3, 5),
		looks: variationsOf(VARIATIONS, PALETTES.length, 435),
		steps: 8,
	},
	{
		kind: "space",
		name: "Order-5 dodecahedral honeycomb",
		formula: "{5,3,5}: dodecahedra, five around every edge",
		honeycomb: honeycombOf(5, 3, 5),
		looks: variationsOf(VARIATIONS, PALETTES.length, 535),
		steps: 10,
	},
	{
		kind: "cloud",
		form: "tetrahedra",
		name: "Delaunay tetrahedra",
		formula: "four points join when the ball through them is empty",
		cloud: cloudOf(41),
		looks: mistsOf(VARIATIONS, PALETTES.length, 411, MOST_CORNERS),
		steps: 4,
	},
	{
		kind: "cloud",
		form: "octree",
		name: "Octree",
		formula: "with cubes: a cube holding too many points is cut into eight",
		cloud: cloudOf(88),
		looks: mistsOf(VARIATIONS, PALETTES.length, 888, MOST_POINTS),
		steps: 8,
	},
	{
		kind: "cloud",
		form: "cells",
		name: "Cells of nearest points",
		formula: "each point owns the room nearest it, by four kinds of distance",
		cloud: cloudOf(66),
		looks: mistsOf(VARIATIONS, PALETTES.length, 666, 16),
		steps: 6,
	},
];

const HOLD_SECONDS = 3.2;
const GLIDE_SECONDS = 2.6;
// A scene moves on by itself after this long with nobody touching it.
const IDLE_SECONDS = 40;
const DRIFT_SPEED = 0.07;
const FLIGHT_SPEED = 0.3;
const ROLL_SPEED = 0.05;
// The honeycombs cost far more per pixel than the tilings.
const SPACE_PIXEL_RATIO = 1.25;
const DRAG_PIXELS = 4;
const REPAINT_SECONDS = 1.2;

// The computer's keys, low to high, for the keys on the screen.
const LETTERS = "zxcvbnm,./asdfghjkl;'qwertyuiop[]";
// On a scale of twelve these steps are the black keys of a piano.
const SHARPS = [1, 3, 6, 8, 10];

// Sixteen steps to a bar at this pace.
const STEP_SECONDS = 60 / 112 / 4;
// How far ahead of the sound clock steps are handed to it.
const AHEAD_SECONDS = 0.12;

const scaleWords = (scale: Scale, steps: number): string => {
	if (scale === "overtones") return `overtones ${steps} to ${2 * steps}`;
	if (scale === "undertones") return `undertones ${2 * steps} to ${steps}`;
	return `${steps} equal steps to the octave`;
};

const eased = (share: number): number => share * share * (3 - 2 * share);

const mixed = (from: Colour, toward: Colour, share: number): Colour => [
	from[0] + (toward[0] - from[0]) * share,
	from[1] + (toward[1] - from[1]) * share,
	from[2] + (toward[2] - from[2]) * share,
];

// The weights at a moment of a scene, and the stop it is at or heading for.
const stopAt = (
	stops: Stop[],
	seconds: number,
): { weights: Vec3; label: string } => {
	const leg = HOLD_SECONDS + GLIDE_SECONDS;
	const from = pick(stops, Math.floor(seconds / leg) % stops.length);
	const toward = pick(stops, (Math.floor(seconds / leg) + 1) % stops.length);
	const share = eased(
		Math.max((seconds % leg) - HOLD_SECONDS, 0) / GLIDE_SECONDS,
	);
	return {
		weights: mixed(from.weights, toward.weights, share),
		label: share > 0.5 ? toward.label : from.label,
	};
};

// A scene's colours after so many clicks.
const paletteOf = (style: Style, scene: PlaneScene, clicks: number): Palette =>
	pick(style.palettes, (scene.palette + clicks) % style.palettes.length);

const lookOf = (scene: SpaceScene, clicks: number): Solid =>
	pick(scene.looks, clicks % scene.looks.length);

const spacePaint = (
	style: Style,
	scene: SpaceScene | CloudScene,
	clicks: number,
): SpacePaint => {
	const looks: readonly { palette: number }[] = scene.looks;
	const palette = pick(
		style.palettes,
		pick(looks, clicks % looks.length).palette % style.palettes.length,
	);
	// Where every face is nearly the colour of the ground the picture is
	// all line, and a solid thing takes the colours of the lines and dots.
	const faint = palette.faces.every(
		(face) =>
			Math.abs(face[0] - palette.ground[0]) +
				Math.abs(face[1] - palette.ground[1]) +
				Math.abs(face[2] - palette.ground[2]) <
			0.5,
	);
	return {
		faces: faint ? [palette.ink, palette.dot, palette.ink] : palette.faces,
		deep: palette.ground,
	};
};

// A slow wander of the generating point, which pulls the tiles out of
// their regular proportions and back.
const swayed = (scene: PlaneScene, weights: Vec3, seconds: number): Vec3 => {
	const wander = (axis: number): number =>
		scene.sway *
		(0.5 + 0.5 * Math.sin(seconds * (0.31 + 0.07 * axis) + 2 * axis));
	return [
		weights[0] + wander(0),
		weights[1] + wander(1),
		weights[2] + wander(2),
	];
};

const codeOf = (scene: Scene): string => {
	if (scene.kind === "plane") {
		return planeCode(scene.triangle.turns, scene.steps);
	}
	if (scene.kind === "space") return spaceCode(scene.honeycomb.symbol);
	if (scene.form === "octree") return octreeCode();
	if (scene.form === "tetrahedra") return tetrahedraCode();
	return cellsCode();
};

const same = (left: Vec3, right: Vec3): boolean =>
	left.every((value, axis) => value === right[axis]);

const SHAPE_SECONDS = 1.4;
// Left alone, a scene moves on to its next shape this often.
const TURN_SECONDS = 9;

const TRAIL = 5;

// The cloud: how far off the eye circles, its lens, how fast it circles by
// itself, and how near the pointer must come to a point to pick it.
const CLOUD_DISTANCE = 5.6;
const CLOUD_LIFT = 0.13;
const CLOUD_FOCAL = 1.5;
const ORBIT_SPEED = 0.11;
const PICK_REACH = 0.06;

const MEASURES: Record<number, string> = {
	1: "taxi distance",
	2: "straight distance",
	4: "between round and square",
	16: "cube distance",
};

const start = (): void => {
	const canvas = requireElement<HTMLCanvasElement>("stage");
	const caption = requireElement("caption");
	const counterLabel = requireElement("counter");
	const nameLabel = requireElement("name");
	const formulaLabel = requireElement("formula");
	const liveLabel = requireElement("live");
	const soundButton = requireElement<HTMLButtonElement>("sound");
	const keyboard = requireElement("keys");
	const stepRow = requireElement("steps");
	const codeBlock = requireElement("code");
	const revealButton = requireElement("reveal");
	const runButton = requireElement("run");
	const wobbleButton = requireElement("wobble");
	const gl = canvas.getContext("webgl2", { antialias: false });
	if (!gl) {
		showFailure("This piece needs WebGL2.");
		return;
	}
	const plane = createProgram(gl, VERTEX, PLANE);
	const space = createProgram(gl, VERTEX, SPACE);
	const clouds = {
		octree: createProgram(gl, VERTEX, OCTREE),
		tetrahedra: createProgram(gl, VERTEX, TETRAHEDRA),
		cells: createProgram(gl, VERTEX, CELLS),
	};
	gl.bindVertexArray(gl.createVertexArray());
	const chime = createChime();

	const asked = Number.parseInt(window.location.hash.slice(1), 10);
	// Everything below is replaced on input or advanced every frame.
	let index = Number.isFinite(asked)
		? Math.min(Math.max(asked - 1, 0), SCENES.length - 1)
		: 0;
	let sceneStart = 0;
	let lastStamp = 0;
	let touchedStamp = 0;
	let turnedStamp = 0;
	let shownLabel = "";
	let clicks = 0;
	// The plane: how it has been moved, the tile under the pointer, and the
	// ripple a click sends out from a tile.
	let motion: Motion = STILL;
	let hovered: Tile | null = null;
	let ripple: { origin: Vec3; front: number } | null = null;
	// The tiles the pointer has just left, each with how brightly it glows.
	let trail: { centre: Vec3; glow: number }[] = [];
	let nightShown: boolean | null = null;
	// Space: the eye, where it looks, and a push that dies away.
	let frame: Frame = START;
	let look: [number, number] = [0, 0];
	let boost = 0;
	let crossed = 0;
	let repaint = 1;
	let spaceFrom: SpacePaint | null = null;
	// The cloud: where the eye is on its circle, what the cloud is built of
	// just now, and the point under the pointer with its note.
	let orbit: [number, number] = [0.6, 0.35];
	let mist: Mist | null = null;
	let pointed: { index: number; step: number } | null = null;
	// The pointer, in CSS pixels from the corner of the canvas.
	let pointerAt: [number, number] | null = null;
	let pointerDown = false;
	let dragged = false;
	let pressedAt: [number, number] = [0, 0];
	// The steps of the keys held down, the last pressed at the end.
	let held: number[] = [];
	let sweeping = false;
	let scale: Scale = "equal";
	// 0 still, 1 once a bar, 2 as many times a bar as the scale has notes.
	let wobbleMode = 0;
	let leanShown = 0;
	// The shape a click has moved a tiling to: where the generating point
	// is gliding from and to, and the mirrors drawn. None before a click.
	let shape: { from: Vec3; toward: Vec3; share: number; show: Vec3 } | null =
		null;
	// What a honeycomb is built of just now, on its way to what it should be.
	let solid: Solid | null = null;
	// The sequence, the cell the keys write into, and where playing has got
	// to: the next step to hand to the sound clock and when, the steps
	// handed over but not yet heard, and the one sounding now.
	let pattern: Cell[] = seedPattern(pick(SCENES, index).steps);
	let cursor: number | null = null;
	let running = false;
	let nextIndex = 0;
	let nextTime = 0;
	let queued: { index: number; time: number }[] = [];
	let sounding = -1;

	// The style worn, whether it was picked by hand, and the time of the
	// scene just now, which the bend of a style moves with.
	let styleAt = 0;
	let pinned = false;
	let drifts = 0;
	let clock = 0;
	const styleButton = requireElement("style");
	const worn = (): Style => pick(STYLES, styleAt);
	const showStyle = (): void => {
		styleButton.textContent = pinned
			? `style: ${worn().name}`
			: `style: auto (${worn().name})`;
	};
	// Left to itself the page moves on through the styles.
	const restyle = (): void => {
		if (pinned) return;
		styleAt = (styleAt + 1) % STYLES.length;
		showStyle();
	};
	// The uniforms every picture shares. Sizes in pixels follow the screen's
	// own pixels, not the canvas's.
	const dress = (program: typeof plane): void => {
		const style = worn();
		const ratio = canvas.width / Math.max(canvas.clientWidth, 1);
		gl.uniform1f(program.uniform("uWarp"), style.warp);
		gl.uniform1f(program.uniform("uRipple"), style.ripple);
		gl.uniform1f(program.uniform("uPixel"), style.pixel * ratio);
		gl.uniform1f(program.uniform("uGrain"), style.grain);
		gl.uniform1f(program.uniform("uVignette"), style.vignette);
		gl.uniform1f(program.uniform("uLevels"), style.levels);
		gl.uniform1f(program.uniform("uDither"), style.dither);
		gl.uniform1f(program.uniform("uHalftone"), style.halftone * ratio);
		gl.uniform1f(program.uniform("uScan"), style.scan);
		gl.uniform1f(program.uniform("uShading"), style.shading);
	};

	const showSound = (enabled: boolean): void => {
		soundButton.textContent = enabled ? "sound: on" : "sound: off";
		soundButton.setAttribute("aria-pressed", String(enabled));
	};

	// Two octaves and the note on top, one key to a step.
	const layKeys = (steps: number): void => {
		keyboard.replaceChildren(
			...Array.from({ length: 2 * steps + 1 }, (_unused, step) => {
				const key = document.createElement("button");
				key.type = "button";
				key.tabIndex = -1;
				key.dataset.step = String(step);
				key.textContent = LETTERS[step] ?? "";
				key.classList.toggle("home", step % steps === 0);
				key.classList.toggle(
					"sharp",
					steps === 12 && SHARPS.includes(step % 12),
				);
				return key;
			}),
		);
	};

	const sound = (): void => {
		for (const key of keyboard.children) {
			key.classList.toggle(
				"down",
				held.includes(Number((key as HTMLElement).dataset.step)),
			);
		}
	};

	const drawSteps = (): void => {
		[...stepRow.children].forEach((child, at) => {
			const cell = pick(pattern, at);
			child.textContent = cell.on ? cell.step.toString(36) : "";
			child.classList.toggle("on", cell.on);
			child.classList.toggle("cursor", at === cursor);
			child.classList.toggle("at", running && at === sounding);
		});
	};

	// Hands the sound clock every step due soon, and follows the ones it
	// has reached.
	const runSequence = (steps: number): void => {
		const now = chime.now();
		if (!running || now === null) return;
		if (nextTime < now) nextTime = now + 0.02;
		while (nextTime < now + AHEAD_SECONDS) {
			const cell = pick(pattern, nextIndex);
			if (cell.on) {
				chime.play(cell.step, steps, nextIndex % 4 === 0, nextTime - now);
			}
			queued = [...queued, { index: nextIndex, time: nextTime }];
			nextIndex = (nextIndex + 1) % LENGTH;
			nextTime += STEP_SECONDS;
		}
		const reached = queued.filter((entry) => entry.time <= now).at(-1);
		queued = queued.filter((entry) => entry.time > now);
		if (!reached || reached.index === sounding) return;
		sounding = reached.index;
		drawSteps();
	};

	const showWobble = (): void => {
		const { steps } = pick(SCENES, index);
		const turns = pick([0, 1, steps], wobbleMode);
		chime.wobble(turns / (LENGTH * STEP_SECONDS));
		wobbleButton.textContent =
			turns === 0 ? "wobble: off" : `wobble: ${turns} a bar`;
	};

	const press = (step: number): void => {
		if (held.includes(step)) return;
		touchedStamp = lastStamp;
		showSound(chime.wake());
		// With a cell of the sequence picked, a key is written into it.
		if (cursor !== null) {
			pattern = pattern.map((cell, at) =>
				at === cursor ? { on: true, step } : cell,
			);
			cursor = (cursor + 1) % LENGTH;
			drawSteps();
		}
		held = [...held, step];
		chime.ring(step, pick(SCENES, index).steps);
		sound();
	};

	const lift = (step: number): void => {
		if (!held.includes(step)) return;
		held = held.filter((other) => other !== step);
		sound();
	};

	const announce = (): void => {
		const scene = pick(SCENES, index);
		held = [];
		layKeys(scene.steps);
		pattern = seedPattern(scene.steps);
		cursor = null;
		drawSteps();
		showWobble();
		counterLabel.textContent = `${index + 1} / ${SCENES.length}`;
		nameLabel.textContent = scene.name;
		formulaLabel.textContent = scene.formula;
		codeBlock.textContent = codeOf(scene);
		caption.classList.remove("changing");
	};

	const show = (next: number): void => {
		index = (next + SCENES.length) % SCENES.length;
		sceneStart = lastStamp;
		touchedStamp = lastStamp;
		turnedStamp = lastStamp;
		clicks = 0;
		restyle();
		motion = STILL;
		hovered = null;
		ripple = null;
		trail = [];
		shape = null;
		solid = null;
		mist = null;
		pointed = null;
		orbit = [0.6, 0.35];
		frame = START;
		boost = 0;
		crossed = 0;
		repaint = 1;
		window.history.replaceState(null, "", `#${index + 1}`);
		announce();
	};

	// The words laid over the picture turn light on a dark ground.
	const showGround = (ground: Colour): void => {
		const night = ground[0] + ground[1] + ground[2] < 1.2;
		if (night === nightShown) return;
		nightShown = night;
		document.body.style.color = night ? "#ebe6d8" : "";
	};

	const resize = (ratio: number): void => {
		const width = Math.round(canvas.clientWidth * ratio);
		const height = Math.round(canvas.clientHeight * ratio);
		if (canvas.width === width && canvas.height === height) return;
		canvas.width = width;
		canvas.height = height;
	};

	// Canvas pixels to one unit of the plane, as the shader has it.
	const planeScale = (scene: PlaneScene): number => {
		const shorter = Math.min(canvas.width, canvas.height);
		return scene.triangle.kappa < 0 ? shorter * 0.47 : shorter / scene.span;
	};

	// The point of the picture at a place on the canvas, before it is moved.
	const pointAt = (scene: PlaneScene, place: [number, number]): Vec3 | null => {
		const ratio = canvas.width / Math.max(canvas.clientWidth, 1);
		const least = Math.max(Math.min(canvas.width, canvas.height), 1);
		const across = least / planeScale(scene);
		const screen = bent(
			worn(),
			[
				(place[0] * ratio - canvas.width / 2) / least,
				(canvas.height / 2 - place[1] * ratio) / least,
			],
			clock,
		);
		return lifted(scene.triangle.kappa, screen[0] * across, screen[1] * across);
	};

	// Left to right as -1 to 1, for where a sound sits.
	const panOf = (place: [number, number]): number =>
		Math.min(
			Math.max((2 * place[0]) / Math.max(canvas.clientWidth, 1) - 1, -1),
			1,
		) * 0.8;

	// How many mirrors lie between the middle of the picture and a tile:
	// its step on the scale.
	const stepOf = (scene: PlaneScene, tile: Tile): number =>
		mirrorsBetween(scene.triangle, moved(motion, [0, 0, 1]), tile.centre);

	// Where the generating point is, before its wander, and the mirrors
	// drawn: the scene's own until a click moves them.
	const baseNow = (scene: PlaneScene, seconds: number): Vec3 =>
		shape
			? mixed(shape.from, shape.toward, eased(shape.share))
			: stopAt(scene.stops, seconds).weights;
	const weightsNow = (scene: PlaneScene, seconds: number): Vec3 =>
		swayed(scene, baseNow(scene, seconds), seconds);

	const tileUnder = (
		scene: PlaneScene,
		at: [number, number],
		seconds: number,
	): Tile | null => {
		const under = pointAt(scene, at);
		if (!under) return null;
		return tileAt(
			scene.triangle,
			place(scene.triangle, weightsNow(scene, seconds)),
			scene.cells,
			moved(motion, under),
		);
	};

	const drawPlane = (
		scene: PlaneScene,
		seconds: number,
		elapsed: number,
	): string => {
		resize(window.devicePixelRatio);
		const { triangle } = scene;
		const stop = stopAt(scene.stops, seconds);
		if (shape) {
			shape = {
				...shape,
				share: Math.min(shape.share + elapsed / SHAPE_SECONDS, 1),
			};
		}
		const placement = place(triangle, weightsNow(scene, seconds));

		if (!pointerDown) {
			motion = times(
				motion,
				drift(
					triangle.kappa,
					DRIFT_SPEED * scene.wander * elapsed,
					seconds * 0.05,
				),
			);
		}
		const nearer = settled(triangle, motion);
		motion = nearer.motion;
		if (ripple) {
			ripple = {
				origin: flipped(triangle, ripple.origin, nearer.flips),
				front:
					ripple.front +
					(triangle.kappa < 0 ? 2.2 : scene.span * 0.45) * elapsed,
			};
		}
		if (ripple && ripple.front > (triangle.kappa < 0 ? 9 : scene.span * 3)) {
			ripple = null;
		}
		const before = hovered
			? { ...hovered, centre: flipped(triangle, hovered.centre, nearer.flips) }
			: null;
		hovered = pointerAt ? tileUnder(scene, pointerAt, seconds) : null;
		const same =
			hovered !== null &&
			before !== null &&
			hovered.face === before.face &&
			hovered.centre.every(
				(value, axis) => Math.abs(value - pick(before.centre, axis)) < 1e-3,
			);
		trail = trail.map((past) => ({
			centre: flipped(triangle, past.centre, nearer.flips),
			glow: past.glow * Math.exp(-1.6 * elapsed),
		}));
		if (before && !same) {
			trail = [{ centre: before.centre, glow: 1 }, ...trail].slice(0, TRAIL);
		}
		if (hovered && pointerAt && !same) {
			chime.note(stepOf(scene, hovered), scene.steps, panOf(pointerAt));
		}

		const style = worn();
		const shown = paletteOf(style, scene, ripple ? clicks - 1 : clicks);
		const next = paletteOf(style, scene, clicks);
		showGround(shown.ground);
		// The proportions never sit still: lines fatten and thin, dots
		// grow and shrink, corners round off and sharpen.
		const swell = (rate: number, depth: number): number =>
			1 + depth * Math.sin(seconds * rate);
		gl.useProgram(plane.handle);
		dress(plane);
		gl.uniform1f(plane.uniform("uFill"), style.fill);
		gl.uniform1f(plane.uniform("uBlotch"), style.blotch);
		gl.uniform1f(plane.uniform("uStepped"), style.stepped ? 1 : 0);
		gl.uniform2f(plane.uniform("uResolution"), canvas.width, canvas.height);
		gl.uniform1f(plane.uniform("uKappa"), triangle.kappa);
		gl.uniform1f(plane.uniform("uScale"), planeScale(scene));
		gl.uniformMatrix3fv(plane.uniform("uMotion"), false, motion);
		gl.uniform3fv(plane.uniform("uMirrors"), triangle.mirrors.flat());
		gl.uniform3fv(plane.uniform("uCorners"), triangle.corners.flat());
		gl.uniform3fv(plane.uniform("uSpokes"), placement.spokes.flat());
		gl.uniform3fv(plane.uniform("uGenerator"), placement.generator);
		gl.uniform1f(plane.uniform("uCells"), scene.cells ? 1 : 0);
		gl.uniform3fv(plane.uniform("uHover"), hovered?.centre ?? [0, 0, 1]);
		gl.uniform1f(plane.uniform("uHoverOn"), hovered ? 1 : 0);
		gl.uniform3fv(plane.uniform("uOrigin"), ripple?.origin ?? [0, 0, 1]);
		gl.uniform1f(plane.uniform("uFront"), ripple?.front ?? -1);
		gl.uniform3fv(plane.uniform("uMiddle"), moved(motion, [0, 0, 1]));
		const playing = running ? pattern[sounding] : undefined;
		gl.uniform1f(
			plane.uniform("uRing"),
			held.at(-1) ?? (playing?.on ? playing.step : -1),
		);
		gl.uniform3fv(plane.uniform("uFaces"), shown.faces.flat());
		gl.uniform3fv(plane.uniform("uInk"), shown.ink);
		gl.uniform3fv(plane.uniform("uDot"), shown.dot);
		gl.uniform3fv(plane.uniform("uFacesNext"), next.faces.flat());
		gl.uniform3fv(plane.uniform("uInkNext"), next.ink);
		gl.uniform3fv(plane.uniform("uDotNext"), next.dot);
		gl.uniform3fv(plane.uniform("uGround"), shown.ground);
		gl.uniform1f(plane.uniform("uTime"), seconds);
		gl.uniform1f(
			plane.uniform("uNest"),
			scene.nest * style.nest * swell(0.11, 0.35),
		);
		gl.uniform1f(plane.uniform("uFlow"), scene.flow * style.flow);
		gl.uniform3fv(
			plane.uniform("uTrail"),
			Array.from(
				{ length: TRAIL },
				(_unused, past) => trail[past]?.centre ?? [0, 0, 1],
			).flat(),
		);
		gl.uniform1fv(
			plane.uniform("uTrailGlow"),
			Array.from({ length: TRAIL }, (_unused, past) => trail[past]?.glow ?? 0),
		);
		gl.uniform3fv(
			plane.uniform("uMirrorShow"),
			shape?.show ?? scene.mirrorShow,
		);
		gl.uniform1f(
			plane.uniform("uEdge"),
			scene.edge * style.line * swell(0.23, 0.6),
		);
		gl.uniform1f(
			plane.uniform("uMirrorEdge"),
			scene.mirrorEdge * style.line * swell(0.23, 0.6),
		);
		gl.uniform1f(
			plane.uniform("uDotSize"),
			scene.dotSize * style.dot * swell(0.37, 0.4),
		);
		gl.uniform1f(
			plane.uniform("uRound"),
			scene.round * Math.min(style.round, 1.3) * swell(0.17, 0.5),
		);
		gl.uniform1f(plane.uniform("uParity"), scene.parity);
		return shape
			? `shape ${(clicks % shapesOf(scene).length) + 1}`
			: stop.label;
	};

	const spaceShown = (scene: SpaceScene | CloudScene): SpacePaint => {
		const toward = spacePaint(worn(), scene, clicks);
		const from = spaceFrom ?? toward;
		const share = eased(repaint);
		return {
			faces: [
				mixed(from.faces[0], toward.faces[0], share),
				mixed(from.faces[1], toward.faces[1], share),
				mixed(from.faces[2], toward.faces[2], share),
			],
			deep: mixed(from.deep, toward.deep, share),
		};
	};

	const drawSpace = (
		scene: SpaceScene,
		seconds: number,
		elapsed: number,
	): string => {
		resize(Math.min(window.devicePixelRatio, SPACE_PIXEL_RATIO));
		// The eye turns toward the pointer and flies the way it faces;
		// without a pointer it wanders by itself.
		const aim: [number, number] = pointerAt
			? [
					0.9 * ((2 * pointerAt[0]) / Math.max(canvas.clientWidth, 1) - 1),
					0.7 * (1 - (2 * pointerAt[1]) / Math.max(canvas.clientHeight, 1)),
				]
			: [0.25 * Math.sin(seconds * 0.17), 0.18 * Math.sin(seconds * 0.11)];
		const ease = Math.min(elapsed * 3, 1);
		look = [
			look[0] + (aim[0] - look[0]) * ease,
			look[1] + (aim[1] - look[1]) * ease,
		];
		const stride = FLIGHT_SPEED * (1 + boost) * elapsed;
		const flight = roam(
			scene.honeycomb,
			frame,
			stride,
			look[0] * elapsed,
			look[1] * elapsed,
			ROLL_SPEED * elapsed,
		);
		frame = flight.frame;
		boost *= Math.exp(-1.2 * elapsed);
		repaint = Math.min(repaint + elapsed / REPAINT_SECONDS, 1);
		// Each wall between cells sounds the scale's fifth above the last.
		if (flight.walls > 0) {
			crossed += flight.walls;
			const fifth = Math.round(scene.steps * Math.log2(3 / 2));
			chime.note(
				scene.steps + ((crossed * fifth) % scene.steps),
				scene.steps,
				0,
			);
		}
		// The honeycomb eases toward its present look, and breathes a
		// little all the while.
		const wanted = lookOf(scene, clicks);
		const from = solid ?? wanted;
		const near = (now: number, goal: number): number =>
			now + (goal - now) * Math.min(elapsed * 1.8, 1);
		solid = {
			radius: near(from.radius, wanted.radius),
			bead: near(from.bead, wanted.bead),
			beads: wanted.beads,
			ball: near(from.ball, wanted.ball),
			mid: near(from.mid, wanted.mid),
			melt: near(from.melt, wanted.melt),
			fog: near(from.fog, wanted.fog),
			flow: near(from.flow, wanted.flow),
			focal: near(from.focal, wanted.focal),
			palette: wanted.palette,
		};
		const swell = (rate: number, depth: number): number =>
			1 + depth * Math.sin(seconds * rate);
		const marks = marksOf(scene.honeycomb);
		const paint = spaceShown(scene);
		showGround(paint.deep);
		gl.useProgram(space.handle);
		dress(space);
		gl.uniform2f(space.uniform("uResolution"), canvas.width, canvas.height);
		gl.uniform4fv(space.uniform("uFrame"), frame.flat());
		gl.uniform4fv(space.uniform("uNormals"), scene.honeycomb.normals.flat());
		gl.uniform1f(space.uniform("uCosine"), scene.honeycomb.cosine);
		gl.uniform1f(
			space.uniform("uRadius"),
			solid.radius * Math.min(worn().line, 1.6) * swell(0.9, 0.3),
		);
		gl.uniform1f(space.uniform("uBead"), solid.bead);
		gl.uniform1f(space.uniform("uBeads"), solid.beads);
		gl.uniform1f(space.uniform("uHalf"), marks.edgeHalf);
		gl.uniform4fv(space.uniform("uVertex"), marks.vertex);
		gl.uniform1f(
			space.uniform("uBall"),
			solid.ball < 0.005 ? 0 : solid.ball * swell(0.7, 0.25),
		);
		gl.uniform4fv(space.uniform("uMid"), marks.edge);
		gl.uniform1f(
			space.uniform("uMidBall"),
			solid.mid < 0.005 ? 0 : solid.mid * swell(0.5, 0.3),
		);
		gl.uniform1f(
			space.uniform("uMelt"),
			solid.melt * Math.min(worn().round, 2),
		);
		gl.uniform1f(space.uniform("uFocal"), solid.focal);
		gl.uniform1f(space.uniform("uFog"), solid.fog);
		gl.uniform1f(space.uniform("uFlow"), solid.flow * worn().flow);
		gl.uniform1f(space.uniform("uTime"), seconds);
		gl.uniform3fv(space.uniform("uPaint"), paint.faces.flat());
		gl.uniform3fv(space.uniform("uDeep"), paint.deep);
		return `look ${(clicks % scene.looks.length) + 1} of ${scene.looks.length}, ${crossed} walls crossed`;
	};

	const drawCloud = (
		scene: CloudScene,
		seconds: number,
		elapsed: number,
	): string => {
		resize(Math.min(window.devicePixelRatio, SPACE_PIXEL_RATIO));
		repaint = Math.min(repaint + elapsed / REPAINT_SECONDS, 1);
		// The cloud eases toward its present look.
		const wanted = pick(scene.looks, clicks % scene.looks.length);
		const from = mist ?? wanted;
		const rate = Math.min(elapsed * 1.8, 1);
		const near = (now: number, goal: number): number =>
			now + (goal - now) * rate;
		const built: Mist = {
			...wanted,
			radius: near(from.radius, wanted.radius),
			ball: near(from.ball, wanted.ball),
			fog: near(from.fog, wanted.fog),
			flow: near(from.flow, wanted.flow),
			inset: near(from.inset, wanted.inset),
			power: from.power * (wanted.power / from.power) ** rate,
		};
		mist = built;
		if (!pointerDown) orbit = [orbit[0] + ORBIT_SPEED * elapsed, orbit[1]];
		const view = viewOf(orbit[0], orbit[1], CLOUD_DISTANCE);
		const points = pointsAt(scene.cloud, built.count, seconds);
		const network = scene.form === "tetrahedra" ? delaunayOf(points) : null;

		// A point's note: which eighth of its parent its cube is, how many
		// edges meet at it, or simply which point it is.
		const stepOf = (point: number): number => {
			if (scene.form === "octree") {
				return leafAt(points, built.capacity, pick(points, point)).octant;
			}
			if (!network) return point;
			return network.edges.filter((edge) => edge.includes(point)).length;
		};
		const least = Math.max(
			Math.min(canvas.clientWidth, canvas.clientHeight),
			1,
		);
		const raw: [number, number] | null = pointerAt
			? bent(
					worn(),
					[
						(pointerAt[0] - canvas.clientWidth / 2) / least,
						(canvas.clientHeight / 2 - pointerAt[1]) / least,
					],
					seconds,
				)
			: null;
		const aim: [number, number] | null = raw
			? [raw[0], raw[1] - CLOUD_LIFT]
			: null;
		const gaps = points.map((point) => {
			const shown = screenOf(view, CLOUD_FOCAL, point);
			return aim ? Math.hypot(shown[0] - aim[0], shown[1] - aim[1]) : 1;
		});
		const closest = gaps.indexOf(Math.min(...gaps));
		const before = pointed;
		pointed =
			pick(gaps, closest) < PICK_REACH
				? { index: closest, step: stepOf(closest) }
				: null;
		if (pointed && pointerAt && pointed.index !== before?.index) {
			chime.note(pointed.step, scene.steps, panOf(pointerAt));
		}
		// A held key, or the step of the sequence sounding, lights a point too.
		const playing = running ? pattern[sounding] : undefined;
		const keyed = held.at(-1) ?? (playing?.on ? playing.step : undefined);
		const lit =
			pointed?.index ?? (keyed === undefined ? -1 : keyed % points.length);

		const paint = spaceShown(scene);
		const palette = pick(
			worn().palettes,
			built.palette % worn().palettes.length,
		);
		showGround(paint.deep);
		const night = paint.deep[0] + paint.deep[1] + paint.deep[2] < 1.2;
		const program = clouds[scene.form];
		const swell = (speed: number, depth: number): number =>
			1 + depth * Math.sin(seconds * speed);
		gl.useProgram(program.handle);
		dress(program);
		gl.uniform2f(program.uniform("uResolution"), canvas.width, canvas.height);
		gl.uniform3fv(program.uniform("uEye"), view.eye);
		gl.uniform3fv(program.uniform("uRight"), view.right);
		gl.uniform3fv(program.uniform("uUp"), view.up);
		gl.uniform3fv(program.uniform("uForward"), view.forward);
		gl.uniform1f(program.uniform("uFocal"), CLOUD_FOCAL);
		gl.uniform1f(program.uniform("uLift"), CLOUD_LIFT);
		gl.uniform1f(program.uniform("uTime"), seconds);
		gl.uniform3fv(program.uniform("uPoints"), points.flat());
		gl.uniform1i(program.uniform("uCount"), points.length);
		gl.uniform1i(program.uniform("uLit"), lit);
		gl.uniform1f(
			program.uniform("uRadius"),
			built.radius * Math.min(worn().line, 1.6) * swell(0.9, 0.3),
		);
		gl.uniform1f(program.uniform("uBall"), built.ball * swell(0.7, 0.25));
		gl.uniform1f(program.uniform("uFog"), built.fog);
		gl.uniform1f(program.uniform("uFlow"), built.flow * worn().flow);
		gl.uniform3fv(program.uniform("uPaint"), paint.faces.flat());
		gl.uniform3fv(program.uniform("uDeep"), paint.deep);
		gl.uniform3fv(program.uniform("uDot"), night ? palette.dot : palette.ink);
		const look = `look ${(clicks % scene.looks.length) + 1} of ${scene.looks.length}`;
		if (scene.form === "octree") {
			gl.uniform1i(program.uniform("uCapacity"), built.capacity);
			gl.uniform1f(program.uniform("uInset"), built.inset * swell(0.4, 0.5));
			gl.uniform1f(program.uniform("uBlock"), built.block);
			const { cubes, deepest } = cubesOf(points, built.capacity);
			return `${cubes} cubes, ${deepest} cuts deep, ${look}`;
		}
		if (!network) {
			gl.uniform1f(program.uniform("uPower"), built.power);
			gl.uniform1f(
				program.uniform("uSlack"),
				built.power >= 2 ? 1 : 3 ** (1 / built.power - 0.5),
			);
			return `${points.length} cells, ${MEASURES[wanted.power] ?? ""}, ${look}`;
		}
		// One tetrahedron at a time shows its empty ball: one at the lit
		// point if there is one, and a new one every few seconds.
		// A flat sliver's ball is too big to see, so those are passed over.
		const mine = network.tetrahedra.filter(
			(tetrahedron) =>
				tetrahedron.ball.radius < 1.4 &&
				(lit < 0 || tetrahedron.corners.includes(lit)),
		);
		const chosen = mine[Math.floor(seconds / 2.5) % Math.max(mine.length, 1)];
		const shownEdges = network.edges.slice(0, MOST_EDGES);
		gl.uniform1i(program.uniform("uEdges"), shownEdges.length);
		gl.uniform3fv(
			program.uniform("uFrom"),
			shownEdges.flatMap((edge) => pick(points, edge[0])),
		);
		gl.uniform3fv(
			program.uniform("uTo"),
			shownEdges.flatMap((edge) => pick(points, edge[1])),
		);
		gl.uniform1fv(
			program.uniform("uGlow"),
			shownEdges.map((edge) =>
				chosen?.corners.includes(edge[0]) && chosen.corners.includes(edge[1])
					? 1
					: 0,
			),
		);
		gl.uniform4fv(
			program.uniform("uSphere"),
			chosen ? [...chosen.ball.centre, chosen.ball.radius] : [0, 0, 0, 0],
		);
		return `${network.tetrahedra.length} tetrahedra, ${network.edges.length} edges, ${look}`;
	};

	const drawScene = (
		scene: Scene,
		seconds: number,
		elapsed: number,
	): string => {
		if (scene.kind === "plane") return drawPlane(scene, seconds, elapsed);
		if (scene.kind === "space") return drawSpace(scene, seconds, elapsed);
		return drawCloud(scene, seconds, elapsed);
	};

	// The shapes a click takes a plane scene through, starting from its own.
	const shapesOf = (scene: PlaneScene): Vec3[] => {
		const list = scene.cells ? CUTS : TOUR;
		const own = scene.cells ? scene.mirrorShow : pick(scene.stops, 0).weights;
		const first = Math.max(
			list.findIndex((entry) => same(entry, own)),
			0,
		);
		return list.map((_unused, turn) =>
			pick(list, (first + turn) % list.length),
		);
	};

	// Moves a scene on to its next shape and colours, without a sound. A
	// plane scene sends the colours out from a tile.
	const turn = (tile: Tile | null): void => {
		const scene = pick(SCENES, index);
		turnedStamp = lastStamp;
		if (scene.kind !== "plane") {
			spaceFrom = spaceShown(scene);
			clicks += 1;
			repaint = 0;
			return;
		}
		if (!tile) return;
		const seconds = Math.max((lastStamp - sceneStart) / 1000, 0);
		const shapes = shapesOf(scene);
		const next = pick(shapes, (clicks + 1) % shapes.length);
		shape = {
			from: baseNow(scene, seconds),
			toward: next,
			share: 0,
			show: scene.cells ? next : scene.mirrorShow,
		};
		clicks += 1;
		ripple = { origin: tile.centre, front: 0 };
	};

	// The tile in the middle of the picture, for a turn nobody clicked.
	const middleTile = (): Tile | null => {
		const scene = pick(SCENES, index);
		if (scene.kind !== "plane") return null;
		return tileUnder(
			scene,
			[canvas.clientWidth / 2, canvas.clientHeight / 2],
			Math.max((lastStamp - sceneStart) / 1000, 0),
		);
	};

	const draw = (stamp: number): void => {
		const elapsed = Math.min((stamp - lastStamp) / 1000, 0.1);
		lastStamp = stamp;
		if (stamp - touchedStamp > IDLE_SECONDS * 1000) show(index + 1);
		if (stamp - turnedStamp > TURN_SECONDS * 1000) {
			turn(middleTile());
			drifts += 1;
			// Every third turn nobody asked for brings the next style.
			if (drifts % 3 === 0) restyle();
		}
		const scene = pick(SCENES, index);
		const seconds = Math.max((stamp - sceneStart) / 1000, 0);
		clock = seconds;
		const label = drawScene(scene, seconds, elapsed);
		gl.viewport(0, 0, canvas.width, canvas.height);
		gl.drawArrays(gl.TRIANGLES, 0, 3);
		runSequence(scene.steps);
		// The higher the pointer, the wider the filter stands open.
		const lean = pointerAt
			? 1 - (2 * pointerAt[1]) / Math.max(canvas.clientHeight, 1)
			: 0;
		if (Math.abs(lean - leanShown) > 0.02) {
			leanShown = lean;
			chime.tilt(lean);
		}
		const line = `${label}   ${scaleWords(scale, scene.steps)}`;
		if (line !== shownLabel) {
			shownLabel = line;
			liveLabel.textContent = line;
		}
		window.requestAnimationFrame(draw);
	};

	const placeOf = (event: PointerEvent): [number, number] => {
		const box = canvas.getBoundingClientRect();
		return [event.clientX - box.left, event.clientY - box.top];
	};

	// A click on a tile rings it and sends the next colours out from it; in
	// a honeycomb it repaints the lot and gives the flight a push.
	const strike = (at: [number, number]): void => {
		const scene = pick(SCENES, index);
		if (scene.kind === "space") {
			turn(null);
			boost = 3;
			chime.chord(crossed % scene.steps, scene.steps, panOf(at));
			return;
		}
		if (scene.kind === "cloud") {
			turn(null);
			chime.chord(pointed?.step ?? 0, scene.steps, panOf(at));
			return;
		}
		// A tap can land before any frame has seen the pointer.
		const tile = tileUnder(
			scene,
			at,
			Math.max((lastStamp - sceneStart) / 1000, 0),
		);
		if (!tile) return;
		turn(tile);
		chime.chord(stepOf(scene, tile), scene.steps, panOf(at));
	};

	canvas.addEventListener("pointerdown", (event) => {
		canvas.setPointerCapture(event.pointerId);
		pointerDown = true;
		dragged = false;
		pressedAt = placeOf(event);
		pointerAt = pressedAt;
		touchedStamp = lastStamp;
		showSound(chime.wake());
	});
	canvas.addEventListener("pointermove", (event) => {
		const at = placeOf(event);
		const from = pointerAt;
		pointerAt = at;
		touchedStamp = lastStamp;
		if (!pointerDown || !from) return;
		if (Math.hypot(at[0] - pressedAt[0], at[1] - pressedAt[1]) > DRAG_PIXELS) {
			dragged = true;
		}
		const scene = pick(SCENES, index);
		if (scene.kind === "cloud") {
			orbit = [
				orbit[0] - (at[0] - from[0]) * 0.008,
				Math.min(Math.max(orbit[1] + (at[1] - from[1]) * 0.008, -1.3), 1.3),
			];
		}
		if (scene.kind !== "plane") return;
		const held = pointAt(scene, from);
		const now = pointAt(scene, at);
		if (!held || !now) return;
		// The point that was under the pointer stays under it.
		motion = times(motion, carry(scene.triangle.kappa, now, held));
	});
	const release = (event: PointerEvent): void => {
		const wasClick = pointerDown && !dragged;
		pointerDown = false;
		if (event.pointerType !== "mouse") pointerAt = null;
		if (wasClick && event.type === "pointerup") strike(placeOf(event));
	};
	canvas.addEventListener("pointerup", release);
	canvas.addEventListener("pointercancel", release);
	canvas.addEventListener("pointerleave", () => {
		if (!pointerDown) pointerAt = null;
	});

	const toggleSound = (): void => {
		showSound(chime.toggle());
		// Keep focus off the button, so space still means "next".
		soundButton.blur();
	};
	soundButton.addEventListener("click", toggleSound);
	revealButton.addEventListener("click", () => {
		codeBlock.hidden = !codeBlock.hidden;
		revealButton.textContent = codeBlock.hidden ? "show code" : "hide code";
		revealButton.setAttribute("aria-expanded", String(!codeBlock.hidden));
		revealButton.blur();
	});
	const scaleButton = requireElement("scale");
	scaleButton.addEventListener("click", () => {
		scale = pick(SCALES, (SCALES.indexOf(scale) + 1) % SCALES.length);
		chime.tune(scale);
		scaleButton.textContent = `scale: ${scale}`;
		scaleButton.blur();
	});
	wobbleButton.addEventListener("click", () => {
		showSound(chime.wake());
		wobbleMode = (wobbleMode + 1) % 3;
		showWobble();
		wobbleButton.blur();
	});
	runButton.addEventListener("click", () => {
		showSound(chime.wake());
		running = !running;
		nextIndex = 0;
		nextTime = 0;
		queued = [];
		sounding = -1;
		runButton.textContent = running ? "seq: on" : "seq: off";
		runButton.setAttribute("aria-pressed", String(running));
		runButton.blur();
		drawSteps();
	});
	stepRow.replaceChildren(
		...Array.from({ length: LENGTH }, () => {
			const cell = document.createElement("button");
			cell.type = "button";
			cell.tabIndex = -1;
			return cell;
		}),
	);
	// A click turns a cell on or off and picks it for the keys to write to;
	// a click on the picked cell lets go of it.
	stepRow.addEventListener("click", (event) => {
		const at = [...stepRow.children].indexOf(event.target as Element);
		if (at < 0) return;
		const picked = at === cursor;
		cursor = picked ? null : at;
		pattern = pattern.map((cell, other) =>
			other === at && !picked ? { ...cell, on: !cell.on } : cell,
		);
		drawSteps();
	});
	// The button goes from the page choosing, through every style, and
	// back to the page choosing.
	styleButton.addEventListener("click", () => {
		const last = pinned && styleAt === STYLES.length - 1;
		styleAt = pinned && !last ? styleAt + 1 : 0;
		pinned = !last;
		showStyle();
		styleButton.blur();
	});
	showStyle();
	const voiceButton = requireElement("voice");
	voiceButton.addEventListener("click", () => {
		voiceButton.textContent = `voice: ${chime.swap()}`;
		voiceButton.blur();
	});
	for (const [id, step] of [
		["back", -1],
		["onward", 1],
	] as const) {
		const button = requireElement(id);
		button.addEventListener("click", () => {
			show(index + step);
			button.blur();
		});
	}
	// The step of the key on the screen that a computer key or a pointer
	// is on, if there is one.
	const stepOfLetter = (letter: string): number | null => {
		const step = LETTERS.indexOf(letter.toLowerCase());
		return step >= 0 && step < keyboard.children.length ? step : null;
	};
	const stepOfTarget = (target: EventTarget | null): number | null => {
		const step =
			target instanceof HTMLElement ? target.dataset.step : undefined;
		return step === undefined ? null : Number(step);
	};
	window.addEventListener("keydown", (event) => {
		if (event.metaKey || event.ctrlKey || event.altKey) return;
		if (event.key === "ArrowRight" || event.key === " ") show(index + 1);
		if (event.key === "ArrowLeft") show(index - 1);
		if (event.key === "Escape") {
			cursor = null;
			drawSteps();
		}
		const step = stepOfLetter(event.key);
		if (step === null || event.repeat) return;
		event.preventDefault();
		press(step);
	});
	window.addEventListener("keyup", (event) => {
		const step = stepOfLetter(event.key);
		if (step !== null) lift(step);
	});
	window.addEventListener("blur", () => {
		held = [];
		sound();
	});
	// A pointer held down plays the key it is on and every key it is swept
	// across.
	keyboard.addEventListener("pointerdown", (event) => {
		const step = stepOfTarget(event.target);
		if (step === null) return;
		(event.target as HTMLElement).releasePointerCapture(event.pointerId);
		sweeping = true;
		held = [];
		press(step);
	});
	keyboard.addEventListener("pointerover", (event) => {
		const step = stepOfTarget(event.target);
		if (!sweeping || step === null) return;
		held = [];
		press(step);
	});
	window.addEventListener("pointerup", () => {
		if (!sweeping) return;
		sweeping = false;
		held = [];
		sound();
	});

	window.requestAnimationFrame((stamp) => {
		lastStamp = stamp;
		sceneStart = stamp;
		touchedStamp = stamp;
		announce();
		window.requestAnimationFrame(draw);
	});
};

start();
