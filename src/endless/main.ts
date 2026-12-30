import "../site";
import { requireElement, showFailure } from "../dom";
import { createHeap, type Heap } from "../graphs/heap";
import { createRandom } from "../random";
import {
	BLACK,
	BLUE,
	type Colour,
	createPainting,
	drawLoops,
	drawNumber,
	drawStroke,
	fillShape,
	GRAPHITE,
	GREEN,
	ORANGE,
	RED,
	shrinkAndPrune,
	YELLOW,
} from "./paint";
import { createRenderer } from "./renderer";
import { type Cell, COLUMNS, createWorld, SPACING } from "./world";

// A search that never arrives. A* finds a path to a goal; the moment it does,
// a farther goal is set and it starts again from where it stands, while the
// view pulls back for ever. Each search is painted as one flat field of a
// single pigment, the path it found as a black line over it.

const PIGMENTS: readonly Colour[] = [YELLOW, BLUE, RED, GREEN, ORANGE];
const VERTEX_CAPACITY = 1_200_000;
// How far inward, in log radius, marks are kept before they are too small.
const VIEW_DEPTH = Math.log(60);
// How far past the top of the screen the grid is drawn, to cover the corners.
const VIEW_MARGIN = 0.85;
const SEARCH_RATE = 32;
const TRACE_RATE = 28;
// A search this long is walled in; it is abandoned before it floods the view.
const MAX_EXPANSIONS = 900;
const REBASE_AFTER = 6;
// What crossing a wall costs, next to crossing open ground, once a search
// has been walled in and is allowed to break through.
const BREACH_COST = 8;

type Leg = {
	number: number;
	colour: Colour;
	// True after a walled-in attempt: this search may go through walls.
	breach: boolean;
	start: number;
	goal: number;
	open: Heap;
	cost: Map<number, number>;
	parent: Map<number, number>;
	closed: Set<number>;
	// Empty while searching; the found path, start to goal, while tracing.
	route: number[];
	traced: number;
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

	const seed = Math.floor(performance.timeOrigin) % 100000;
	const world = createWorld(seed);
	const random = createRandom(seed);
	const painting = createPainting(VERTEX_CAPACITY);
	const renderer = createRenderer(gl, canvas, painting);

	const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

	// Animation state: advanced every frame or replaced at each new leg.
	let view = 0;
	let viewSpeed = 0;
	let firstView = 0;
	let revealedRow = 0;
	let revealed = new Set<number>();
	let leg: Leg | null = null;
	let legsDone = 0;
	let legsBegun = 0;
	let settled = 0;
	let pendingSteps = 0;
	let previousStamp = 0;
	let shownCounters = "";

	const chosenGoal = (): Cell | null => (leg ? world.cell(leg.goal) : null);

	const innermostRow = (): number => Math.floor((view - VIEW_DEPTH) / SPACING);

	// The first time a cell is seen, its outline is pencilled in, or, if it
	// is a wall, it is blacked out.
	const reveal = (cell: Cell): void => {
		if (revealed.has(cell.id)) return;
		revealed.add(cell.id);
		if (cell.wall) {
			fillShape(painting, cell.cornerXs, cell.cornerYs, BLACK);
			return;
		}
		outline(cell, cell.size * 0.03, GRAPHITE, 0.72);
	};

	const outline = (
		cell: Cell,
		width: number,
		colour: Colour,
		cover: number,
	): void => {
		drawStroke(
			painting,
			[...cell.cornerXs, cell.cornerXs[0] ?? 0],
			[...cell.cornerYs, cell.cornerYs[0] ?? 0],
			width,
			colour,
			cover,
			random,
		);
	};

	const revealRows = (limit: number): void => {
		const wanted = Math.floor((view + VIEW_MARGIN) / SPACING);
		const last = Math.min(wanted, revealedRow + limit);
		for (let row = revealedRow + 1; row <= last; row += 1) {
			for (let column = 0; column < COLUMNS; column += 1) {
				const cell = world.cell(row * COLUMNS + column);
				if (cell) reveal(cell);
			}
		}
		revealedRow = Math.max(revealedRow, last);
	};

	const distance = (from: Cell, to: Cell): number =>
		Math.hypot(from.siteX - to.siteX, from.siteY - to.siteY);

	const markGoal = (goal: Cell, number: number): void => {
		drawLoops(
			painting,
			goal.siteX,
			goal.siteY,
			goal.size * 1.15,
			goal.size * 0.09,
			BLACK,
			random,
		);
		drawNumber(
			painting,
			number,
			goal.siteX + goal.size * 1.7,
			goal.siteY + goal.size * 0.5,
			goal.size * 1.7,
			BLACK,
			random,
		);
	};

	// Crosses out the number beside a goal that is done with.
	const strikeGoal = (goal: Cell): void => {
		const left = goal.siteX + goal.size * 1.3;
		const bottom = goal.siteY + goal.size * 0.3;
		drawStroke(
			painting,
			[left, left + goal.size * 3.2],
			[bottom + goal.size * 1.6, bottom + goal.size * 0.3],
			goal.size * 0.14,
			RED,
			0.9,
			random,
		);
	};

	// Keeps numbers small: when the search has moved far out, everything is
	// measured from a farther base, and marks too small to see are dropped.
	const prune = (rebaseBy: number): void => {
		world.rebase(rebaseBy);
		const innermost = innermostRow();
		shrinkAndPrune(
			painting,
			Math.exp(-rebaseBy),
			Math.exp(innermost * SPACING - world.base()),
		);
		revealed = new Set(
			[...revealed].filter((id) => world.rowOf(id) >= innermost),
		);
	};

	const tidy = (origin: Cell): void => {
		const rebaseBy =
			origin.logRadius - world.base() > REBASE_AFTER ? REBASE_AFTER : 0;
		const crowded = painting.used > painting.vertices.length * 0.5;
		if (rebaseBy === 0 && !crowded) return;
		prune(rebaseBy);
	};

	const chooseGoal = (origin: Cell): Cell => {
		for (let attempt = 0; attempt < 40; attempt += 1) {
			const turn = (random() < 0.5 ? -1 : 1) * (0.7 + random() * 1.3);
			const candidate = world.openCellNear(
				origin.logRadius + 0.85 + random() * 0.5,
				origin.angle + turn,
			);
			if (candidate && candidate.id !== origin.id) return candidate;
		}
		throw new Error("no open cell found for the next goal");
	};

	const beginLeg = (
		originId: number,
		number: number,
		breach: boolean,
	): void => {
		const stale = world.cell(originId);
		if (!stale) throw new Error("the search lost its place");
		tidy(stale);
		const origin = world.cell(originId);
		if (!origin) throw new Error("the search lost its place");
		const goal = chooseGoal(origin);
		reveal(goal);
		markGoal(goal, number);
		const open = createHeap();
		legsBegun += 1;
		open.push(distance(origin, goal), origin.id);
		leg = {
			number,
			breach,
			colour: PIGMENTS[legsBegun % PIGMENTS.length] ?? YELLOW,
			start: origin.id,
			goal: goal.id,
			open,
			cost: new Map([[origin.id, 0]]),
			parent: new Map(),
			closed: new Set(),
			route: [],
			traced: 0,
		};
	};

	const beginTrace = (current: Leg): void => {
		const route = [current.goal];
		while (route[0] !== current.start) {
			const before = current.parent.get(route[0] ?? -1);
			if (before === undefined) break;
			route.unshift(before);
		}
		current.route = route;
		current.traced = 0;
	};

	const searchStep = (current: Leg): void => {
		const goal = world.cell(current.goal);
		if (!goal) throw new Error("the goal vanished");
		if (current.open.size() === 0 || current.closed.size > MAX_EXPANSIONS) {
			// Walled in. Cross the goal out and try for another, this time
			// allowed to break through.
			strikeGoal(goal);
			beginLeg(current.start, current.number, true);
			return;
		}
		const id = current.open.pop();
		if (current.closed.has(id)) return;
		const cell = world.cell(id);
		if (!cell) return;
		current.closed.add(id);
		settled += 1;
		reveal(cell);
		fillShape(painting, cell.cornerXs, cell.cornerYs, current.colour);
		if (id === current.goal) {
			beginTrace(current);
			return;
		}
		const innermost = innermostRow();
		const costHere = current.cost.get(id) ?? 0;
		for (const neighbourId of cell.across) {
			if (neighbourId < 0 || current.closed.has(neighbourId)) continue;
			if (world.rowOf(neighbourId) < innermost) continue;
			const neighbour = world.cell(neighbourId);
			if (!neighbour) continue;
			if (neighbour.wall && !current.breach) continue;
			const cost =
				costHere +
				distance(cell, neighbour) * (neighbour.wall ? BREACH_COST : 1);
			const known = current.cost.get(neighbourId);
			if (known !== undefined && cost >= known) continue;
			current.cost.set(neighbourId, cost);
			current.parent.set(neighbourId, id);
			current.open.push(cost + distance(neighbour, goal), neighbourId);
			if (known !== undefined) continue;
			// Newly on the frontier: ringed in the colour of this search.
			reveal(neighbour);
			outline(neighbour, neighbour.size * 0.07, current.colour, 0.9);
		}
	};

	const traceStep = (current: Leg): void => {
		const fromId = current.route[current.traced];
		const toId = current.route[current.traced + 1];
		const from = fromId === undefined ? null : world.cell(fromId);
		const to = toId === undefined ? null : world.cell(toId);
		if (!from || !to) {
			const goal = world.cell(current.goal);
			if (!goal) throw new Error("the goal vanished");
			markGoal(goal, current.number);
			strikeGoal(goal);
			legsDone += 1;
			beginLeg(current.goal, current.number + 1, false);
			return;
		}
		const width = (from.size + to.size) * 0.1;
		drawStroke(
			painting,
			[from.siteX, to.siteX],
			[from.siteY, to.siteY],
			width,
			BLACK,
			0.97,
			random,
		);
		current.traced += 1;
	};

	const frame = (stamp: number): void => {
		window.requestAnimationFrame(frame);
		// Clamp so a background tab does not come back with one huge step.
		const elapsed = Math.min((stamp - previousStamp) / 1000, 0.1);
		previousStamp = stamp;
		const delta = elapsed * (reducedMotion.matches ? 0.3 : 1);
		const current = leg;
		if (!current) return;

		// The view always pulls back, faster when the goal is far outside it.
		const goal = world.cell(current.goal);
		const wanted = (goal?.logRadius ?? view) + 0.42;
		const pull = Math.min(Math.max(0.45 * (wanted - view), 0.015), 0.4);
		viewSpeed += (pull - viewSpeed) * (1 - Math.exp(-delta / 1.2));
		view += viewSpeed * delta;
		revealRows(3);
		// Between legs the painting is tidied anyway; this is for a long leg.
		if (painting.used > painting.vertices.length * 0.8) prune(0);

		const tracing = current.route.length > 0;
		pendingSteps += delta * (tracing ? TRACE_RATE : SEARCH_RATE);
		const steps = Math.min(Math.floor(pendingSteps), 40);
		pendingSteps -= steps;
		for (let step = 0; step < steps; step += 1) {
			const now = leg;
			if (!now) break;
			if (now.route.length > 0) traceStep(now);
			if (now.route.length === 0) searchStep(now);
		}

		const zoom = ((view - firstView) / Math.LN10).toFixed(2);
		const counters = `paths ${String(legsDone).padStart(3)}   settled ${String(settled).padStart(6)}   zoomed out 10^${zoom}`;
		if (counters !== shownCounters) {
			shownCounters = counters;
			liveLabel.textContent = counters;
		}

		renderer.resize();
		// The top of the screen is at the view radius.
		renderer.draw(painting, 0, 0, Math.exp(view - world.base()));
	};

	const origin = world.openCellNear(0, 0);
	if (!origin) throw new Error("no open cell at the origin");
	beginLeg(origin.id, 1, false);
	const firstGoal = chosenGoal();
	view = (firstGoal?.logRadius ?? 0) + 0.42;
	firstView = view;
	revealedRow = innermostRow();
	revealRows(Number.POSITIVE_INFINITY);
	// The first goal mark was drawn before the grid; draw it again on top.
	if (firstGoal) markGoal(firstGoal, 1);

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
