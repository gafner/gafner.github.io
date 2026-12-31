import type { Link } from "../geometry";
import { createLayout } from "../layout";
import { pad, type SceneDefinition } from "../scene";
import {
	addEdge,
	addNode,
	createStore,
	moveNode,
	paintEdge,
	placeEdge,
} from "../store";

// The graph gains a node every few iterations. Every pair of nodes repels,
// so an iteration costs the square of the node count: growth has to stop
// somewhere, and it stops here, where the page still runs smoothly.
const MOST_NODES = 800;
const FIRST_NODES = 24;
const ITERATIONS_PER_NODE = 4;
const REST_LENGTH = 0.045;
// The temperature starts hot, cools to a simmer while nodes keep arriving,
// and falls away once they stop.
const HOT = 0.03;
const SIMMER = 0.005;
const SETTLING_ITERATIONS = 500;
// Seconds the view takes to catch up with the layout.
const VIEW_LAG = 2;
// The view never comes closer than this share of the world box.
const NEAREST_VIEW = 0.35;
const HUE = 0.55;

export const force: SceneDefinition = {
	slug: "force-layout",
	name: "Force-directed layout",
	rule: "edges pull, nodes repel; the graph grows, then the temperature falls",
	trailSeconds: 0.35,
	create: (random, clock) => {
		// Planted communities: dense inside, a few links between. A newcomer
		// joins one of them, or now and then founds one of its own. The layout is never told about them. It only
		// sees the edges.
		const links: Link[] = [];
		const layout = createLayout(MOST_NODES, links, REST_LENGTH);
		const store = createStore(MOST_NODES, MOST_NODES * 3);
		const members: number[][] = [[], []];
		const progress = { iteration: 0, temperature: HOT, energy: 0 };
		// How much of the world the view takes in; trails the layout a little.
		let view = NEAREST_VIEW;
		let previousNow = clock.now;

		const pick = (nodes: readonly number[]): number =>
			nodes[Math.floor(random() * nodes.length)] ?? 0;

		const join = (from: number, to: number): void => {
			if (from === to) return;
			links.push([from, to]);
			addEdge(store, from, to, HUE, 0.1, 1);
		};

		const arrive = (community: number[], near: number): void => {
			const node = layout.add(
				(layout.xs[near] ?? 0) + (random() - 0.5) * REST_LENGTH,
				(layout.ys[near] ?? 0) + (random() - 0.5) * REST_LENGTH,
			);
			addNode(store, 0, 0, 2.6, HUE, 0.5);
			community.push(node);
			join(node, near);
			join(node, pick(community));
			if (random() < 0.06) join(node, Math.floor(random() * node));
		};

		// A newcomer lands beside the node it links to first.
		const grow = (): void => {
			if (random() < 0.008) {
				const founded: number[] = [];
				members.push(founded);
				arrive(founded, Math.floor(random() * layout.count()));
				return;
			}
			const community = members[Math.floor(random() * members.length)] ?? [];
			arrive(community, pick(community));
		};

		for (let node = 0; node < FIRST_NODES; node += 1) {
			const community = members[node % 2] ?? [];
			const first = community.length === 0;
			const placed = layout.add((random() - 0.5) * 0.3, (random() - 0.5) * 0.3);
			addNode(store, 0, 0, 2.6, HUE, 0.5);
			if (!first) join(placed, pick(community));
			if (!first) join(placed, pick(community));
			community.push(placed);
		}
		join(0, 1);

		const redraw = (): void => {
			const delta = clock.now - previousNow;
			previousNow = clock.now;
			const wanted = Math.max(layout.reach(), NEAREST_VIEW);
			view *= (wanted / view) ** (1 - Math.exp(-delta / VIEW_LAG));
			for (let node = 0; node < layout.count(); node += 1) {
				moveNode(
					store,
					node,
					(layout.xs[node] ?? 0) / view,
					(layout.ys[node] ?? 0) / view,
				);
			}
			links.forEach(([from, to], edge) => {
				placeEdge(store, edge, from, to);
				// Edge brightness is strain: how far it is from its rest length.
				const length = Math.hypot(
					(layout.xs[from] ?? 0) - (layout.xs[to] ?? 0),
					(layout.ys[from] ?? 0) - (layout.ys[to] ?? 0),
				);
				const strain = Math.abs(length - layout.restLength) / layout.restLength;
				paintEdge(
					store,
					edge,
					HUE + Math.min(strain, 6) * 0.07,
					0.05 + Math.min(strain, 6) * 0.06,
				);
			});
		};

		function* run(): Generator<void, void, void> {
			// Reassigned once the graph is full: iterations left to settle in.
			let settling = SETTLING_ITERATIONS;
			while (settling > 0) {
				progress.iteration += 1;
				const growing = layout.count() < MOST_NODES;
				if (growing && progress.iteration % ITERATIONS_PER_NODE === 0) grow();
				if (!growing) settling -= 1;
				progress.temperature =
					Math.max(HOT * 0.99 ** progress.iteration, SIMMER) *
					0.992 ** (SETTLING_ITERATIONS - settling);
				progress.energy = layout.relax(progress.temperature);
				yield;
			}
		}

		return {
			store,
			algorithm: run(),
			rate: () => 85,
			animate: redraw,
			counters: () =>
				`nodes ${pad(layout.count(), 3)}   iteration ${pad(progress.iteration, 4)}   temperature ${progress.temperature.toFixed(4)}   energy ${progress.energy.toFixed(2)}`,
		};
	},
};
