import { COLUMNS, createWorld, SPACING } from "../endless/world";
import type { Clock } from "./scene";
import {
	addEdge,
	addNode,
	createStore,
	freeEdge,
	freeNode,
	moveNode,
	NO_HUE,
	paintEdge,
	paintNode,
	placeEdge,
	type Store,
	sizeNode,
	touchEdge,
	touchNode,
	WORLD_HALF_HEIGHT,
} from "./store";

// A mesh with no edge to it, for the searches that never end: the plane of
// the endless page (cells grow in proportion to their distance from the
// origin), with a node on every open cell and the view pulling back for ever.
// The plane keeps the camera, so what it writes to the store is where things
// are on screen now: every node and edge is moved every frame, and a cell
// that has shrunk into the middle gives its slots back to the store.

// How far inward, in log radius, a cell is kept before it is too small.
const VIEW_DEPTH = 3.4;
// How far past the top of the world box cells exist, to fill the corners.
const VIEW_MARGIN = 1;
// Where the search starts, in log radius below the top of the box.
const START_DEPTH = 1.2;
const REBASE_AFTER = 6;
// Node size in pixels for a cell at the top of the box.
const NODE_SIZE = 4;
// Marks fade as they shrink: full strength down to this share of the view.
const FULL_ABOVE = 0.2;
const NODE_CAPACITY = 6000;
const EDGE_CAPACITY = 18000;

export type Place = {
	id: number;
	logRadius: number;
	unitX: number;
	unitY: number;
	// Ids of the cells across each side; not all of them are open.
	across: readonly number[];
	node: number;
	hue: number;
	level: number;
	links: Link[];
	// For the search to write in; -1 until it does.
	mark: number;
	// True once the place has shrunk out of sight and been given up.
	gone: boolean;
};

export type Link = {
	edge: number;
	// The pulse runs from `from` to `to`.
	from: Place;
	to: Place;
	hue: number;
	level: number;
};

export type Plane = {
	store: Store;
	start: Place;
	// The place on an open cell, made the first time it is asked for. Null
	// for a wall, a gap, or a cell that has shrunk out of sight.
	place: (id: number) => Place | null;
	// The link between two neighbours, made the first time it is asked for.
	link: (from: Place, to: Place, width: number) => Link;
	touchPlace: (place: Place, hue: number, level: number) => void;
	// Lights a link and sends its pulse away from `source`.
	touchLink: (link: Link, source: Place, hue: number, level: number) => void;
	paintLink: (link: Link, hue: number, level: number) => void;
	// Asks the view to pull back far enough to show this log radius.
	aim: (logRadius: number) => void;
	// Moves the view and everything in it. Call once per frame.
	animate: () => void;
	// Powers of ten the view has pulled back since the start.
	zoomedOut: () => number;
};

export const createPlane = (
	random: () => number,
	clock: Clock,
	// True to draw the whole mesh faintly; false for nodes alone.
	meshed: boolean,
): Plane => {
	const world = createWorld(Math.floor(random() * 100000));
	const store = createStore(NODE_CAPACITY, EDGE_CAPACITY);
	const places = new Map<number, Place>();

	const origin = world.openCellNear(0, random() * 2 * Math.PI);
	if (!origin) throw new Error("no open cell to start from");

	// Animation state: advanced every frame.
	let view = origin.logRadius + START_DEPTH;
	let viewSpeed = 0;
	let wanted = view;
	let revealedRow = 0;
	let previousNow = clock.now;
	const firstView = view;

	const innermostRow = (): number => Math.floor((view - VIEW_DEPTH) / SPACING);

	// Size on screen next to a cell at the top of the box.
	const shrinkOf = (place: Place): number => Math.exp(place.logRadius - view);
	const fadeOf = (place: Place): number =>
		Math.min(shrinkOf(place) / FULL_ABOVE, 1);

	const link = (from: Place, to: Place, width: number): Link => {
		const known = from.links.find(
			(candidate) => candidate.from === to || candidate.to === to,
		);
		if (known) return known;
		const made: Link = {
			edge: addEdge(store, from.node, to.node, NO_HUE, 0, width),
			from,
			to,
			hue: NO_HUE,
			level: 0,
		};
		from.links.push(made);
		to.links.push(made);
		return made;
	};

	const paintLink = (current: Link, hue: number, level: number): void => {
		current.hue = hue;
		current.level = level;
		const fade = Math.min(fadeOf(current.from), fadeOf(current.to));
		paintEdge(store, current.edge, hue, level * fade);
	};

	const place = (id: number): Place | null => {
		const known = places.get(id);
		if (known) return known;
		if (world.rowOf(id) < innermostRow()) return null;
		const cell = world.cell(id);
		if (!cell || cell.wall) return null;
		const made: Place = {
			id,
			logRadius: cell.logRadius,
			unitX: Math.cos(cell.angle) * WORLD_HALF_HEIGHT,
			unitY: Math.sin(cell.angle) * WORLD_HALF_HEIGHT,
			across: cell.across.filter((other) => other >= 0),
			node: -1,
			hue: NO_HUE,
			level: 0.1,
			links: [],
			mark: -1,
			gone: false,
		};
		const shrink = shrinkOf(made);
		made.node = addNode(
			store,
			made.unitX * shrink,
			made.unitY * shrink,
			NODE_SIZE * shrink,
			NO_HUE,
			made.level * fadeOf(made),
		);
		places.set(id, made);
		if (!meshed) return made;
		for (const otherId of made.across) {
			const other = places.get(otherId);
			if (other) paintLink(link(made, other, 1), NO_HUE, 0.02);
		}
		return made;
	};

	const revealRows = (limit: number): void => {
		const last = Math.min(
			Math.floor((view + VIEW_MARGIN) / SPACING),
			revealedRow + limit,
		);
		for (let row = revealedRow + 1; row <= last; row += 1) {
			for (let column = 0; column < COLUMNS; column += 1) {
				place(row * COLUMNS + column);
			}
		}
		revealedRow = Math.max(revealedRow, last);
	};

	const giveUp = (lost: Place): void => {
		lost.gone = true;
		places.delete(lost.id);
		freeNode(store, lost.node);
		for (const current of lost.links) {
			freeEdge(store, current.edge);
			const other = current.from === lost ? current.to : current.from;
			other.links = other.links.filter((kept) => kept !== current);
		}
		lost.links = [];
	};

	const animate = (): void => {
		const delta = clock.now - previousNow;
		previousNow = clock.now;
		// The view always pulls back, faster when what it wants is far out.
		// Never fast: the trails would smear a quick zoom into streaks.
		const pull = Math.min(Math.max(0.45 * (wanted - view), 0.01), 0.11);
		viewSpeed += (pull - viewSpeed) * (1 - Math.exp(-delta / 1.2));
		view += viewSpeed * delta;
		// Nothing here is measured from the world's base, but moving it on
		// makes the world forget the cells it has worked out so far.
		if (view - world.base() > REBASE_AFTER) world.rebase(REBASE_AFTER);
		revealRows(3);

		const floor = view - VIEW_DEPTH;
		for (const current of places.values()) {
			if (current.logRadius < floor) giveUp(current);
		}
		for (const current of places.values()) {
			const shrink = shrinkOf(current);
			moveNode(
				store,
				current.node,
				current.unitX * shrink,
				current.unitY * shrink,
			);
			sizeNode(store, current.node, NODE_SIZE * shrink);
			paintNode(
				store,
				current.node,
				current.hue,
				current.level * fadeOf(current),
			);
		}
		for (const current of places.values()) {
			for (const joined of current.links) {
				// Each link is on the list of both its ends; move it once.
				if (joined.from !== current) continue;
				placeEdge(store, joined.edge, joined.from.node, joined.to.node);
				paintLink(joined, joined.hue, joined.level);
			}
		}
	};

	revealedRow = innermostRow() - 1;
	revealRows(Number.POSITIVE_INFINITY);
	const start = place(origin.id);
	if (!start) throw new Error("the start is not an open cell");

	return {
		store,
		start,
		place,
		link,
		touchPlace: (current, hue, level) => {
			if (current.gone) return;
			current.hue = hue;
			current.level = level;
			touchNode(store, current.node, hue, level * fadeOf(current), clock.now);
		},
		touchLink: (current, source, hue, level) => {
			const target = current.from === source ? current.to : current.from;
			current.from = source;
			current.to = target;
			current.hue = hue;
			current.level = level;
			placeEdge(store, current.edge, source.node, target.node);
			const fade = Math.min(fadeOf(source), fadeOf(target));
			touchEdge(store, current.edge, hue, level * fade, clock.now);
		},
		paintLink,
		aim: (logRadius) => {
			wanted = Math.max(wanted, logRadius);
		},
		animate,
		zoomedOut: () => (view - firstView) / Math.LN10,
	};
};
