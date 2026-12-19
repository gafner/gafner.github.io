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

const NODES = 600;
const COMMUNITIES = 5;
const ITERATIONS = 1700;
const HUE = 0.55;

export const force: SceneDefinition = {
	slug: "force-layout",
	name: "Force-directed layout",
	rule: "edges pull, nodes repel, temperature falls",
	trailSeconds: 0.35,
	create: (random) => {
		// Five planted communities: dense inside, a few links between. The
		// layout is never told about them. It only sees the edges.
		const perCommunity = NODES / COMMUNITIES;
		const links: Link[] = [];
		for (let node = 0; node < NODES; node += 1) {
			const community = Math.floor(node / perCommunity);
			for (let draw = 0; draw < 2; draw += 1) {
				const other =
					community * perCommunity + Math.floor(random() * perCommunity);
				if (other !== node) links.push([node, other]);
			}
			if (random() < 0.06) links.push([node, Math.floor(random() * NODES)]);
		}
		const layout = createLayout(NODES, links, random, 0.46);
		const store = createStore(NODES, links.length);
		for (let node = 0; node < NODES; node += 1) {
			addNode(store, layout.xs[node] ?? 0, layout.ys[node] ?? 0, 2.6, HUE, 0.5);
		}
		for (const [from, to] of links) addEdge(store, from, to, HUE, 0.1, 1);
		const progress = { iteration: 0, temperature: 0.1, energy: 0 };

		const redraw = (): void => {
			for (let node = 0; node < NODES; node += 1) {
				moveNode(store, node, layout.xs[node] ?? 0, layout.ys[node] ?? 0);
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
			for (let iteration = 1; iteration <= ITERATIONS; iteration += 1) {
				progress.temperature = 0.1 * 0.9972 ** iteration;
				progress.energy = layout.relax(progress.temperature);
				progress.iteration = iteration;
				redraw();
				yield;
			}
		}

		return {
			store,
			algorithm: run(),
			rate: () => 85,
			counters: () =>
				`iteration ${pad(progress.iteration, 4)}   temperature ${progress.temperature.toFixed(4)}   energy ${progress.energy.toFixed(2)}`,
		};
	},
};
