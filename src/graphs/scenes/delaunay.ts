import { createGrowth, type Face, realFaces, type Site } from "../growth";
import { pad, type SceneDefinition } from "../scene";
import {
	addEdge,
	addNode,
	createStore,
	freeEdge,
	freeNode,
	moveNode,
	paintEdge,
	paintNode,
	placeEdge,
	sizeNode,
	touchEdge,
	touchNode,
	WORLD_HALF_HEIGHT,
	WORLD_HALF_WIDTH,
} from "../store";

const MESH = 0.5;
// Seconds the view takes to catch up with the frame.
const VIEW_LAG = 1.5;
// Marks fade as they shrink: full strength down to this share of the view.
const FULL_ABOVE = 0.3;

type Dot = { site: Site; node: number; edges: number };
type Line = { edge: number; from: Dot; to: Dot; faces: number };

export const delaunay: SceneDefinition = {
	slug: "delaunay",
	name: "Delaunay triangulation",
	rule: "no point lies inside any triangle's circumcircle",
	trailSeconds: 0.12,
	// Points never stop arriving, so the scene is left after a while.
	stay: 60,
	create: (random, clock) => {
		// The triangulation of the Delaunay page: points land further and
		// further out, and what has shrunk into the middle is forgotten.
		const growth = createGrowth(random, {
			halfWidth: WORLD_HALF_WIDTH,
			halfHeight: WORLD_HALF_HEIGHT,
			perFold: 170,
			opening: 90,
		});
		const store = createStore(3000, 9000);
		const dots = new Map<number, Dot>();
		const lines = new Map<string, Line>();
		// Half the height of the frame as shown; trails the real one a little.
		let view = growth.extent();
		let previousNow = clock.now;

		const fadeOf = (dot: Dot): number =>
			Math.min(dot.site.scale / view / FULL_ABOVE, 1);

		const edgesOf = (face: Face): (readonly [Site, Site])[] => {
			const [first, second, third] = face.corners;
			if (!third) return [];
			return [
				[first, second],
				[second, third],
				[third, first],
			];
		};
		const keyOf = (from: Site, to: Site): string =>
			`${Math.min(from.serial, to.serial)}:${Math.max(from.serial, to.serial)}`;

		// An edge is drawn for as long as a face that has it is kept.
		const claim = (from: Site, to: Site): void => {
			const known = lines.get(keyOf(from, to));
			if (known) {
				known.faces += 1;
				return;
			}
			const source = dots.get(from.serial);
			const target = dots.get(to.serial);
			if (!source || !target) return;
			const edge = addEdge(store, source.node, target.node, MESH, 0.26, 1);
			touchEdge(store, edge, MESH, 0.26, clock.now);
			source.edges += 1;
			target.edges += 1;
			lines.set(keyOf(from, to), { edge, from: source, to: target, faces: 1 });
		};
		const release = (from: Site, to: Site): void => {
			const known = lines.get(keyOf(from, to));
			if (!known) return;
			known.faces -= 1;
			if (known.faces > 0) return;
			lines.delete(keyOf(from, to));
			freeEdge(store, known.edge);
			for (const dot of [known.from, known.to]) {
				dot.edges -= 1;
				if (dot.edges > 0) continue;
				// Its last edge is gone: the point has shrunk into the middle.
				dots.delete(dot.site.serial);
				freeNode(store, dot.node);
			}
		};

		function* run(): Generator<void, void, void> {
			while (true) {
				const site = growth.arrive();
				// The insertion removes some triangles and fans in new ones;
				// it may also rescale every coordinate, and the view with them.
				const change = growth.place(site);
				view *= change.factor;
				const node = addNode(
					store,
					site.positionX / view,
					site.positionY / view,
					2.6,
					MESH,
					0.5,
				);
				touchNode(store, node, MESH, 0.5, clock.now);
				dots.set(site.serial, { site, node, edges: 0 });
				for (const face of realFaces(change.created)) {
					for (const [from, to] of edgesOf(face)) claim(from, to);
				}
				for (const face of [...change.struck, ...change.forgotten]) {
					for (const [from, to] of edgesOf(face)) release(from, to);
				}
				yield;
			}
		}

		// The view closes a fixed share of its gap to the frame every second;
		// everything is then put where it is on screen now.
		const animate = (): void => {
			const delta = clock.now - previousNow;
			previousNow = clock.now;
			view *= (growth.extent() / view) ** (1 - Math.exp(-delta / VIEW_LAG));
			for (const dot of dots.values()) {
				const fade = fadeOf(dot);
				moveNode(
					store,
					dot.node,
					dot.site.positionX / view,
					dot.site.positionY / view,
				);
				sizeNode(store, dot.node, 2.6 * fade);
				paintNode(store, dot.node, MESH, 0.5 * fade);
			}
			for (const line of lines.values()) {
				placeEdge(store, line.edge, line.from.node, line.to.node);
				paintEdge(
					store,
					line.edge,
					MESH,
					0.26 * Math.max(fadeOf(line.from), fadeOf(line.to)),
				);
			}
		};

		return {
			store,
			algorithm: run(),
			animate,
			// Starts slowly enough to follow, then accelerates.
			rate: () => Math.min(6 + growth.counts.placed * 0.1, 12),
			counters: () =>
				`points ${pad(growth.counts.placed, 4)}   triangles ${pad(growth.counts.standing, 4)}   struck out ${pad(growth.counts.struck, 5)}`,
		};
	},
};
