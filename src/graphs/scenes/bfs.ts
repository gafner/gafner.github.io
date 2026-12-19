import { adjacency, meshLinks, scatterPoints } from "../geometry";
import { pad, type SceneDefinition } from "../scene";
import {
	addEdge,
	addNode,
	createStore,
	NO_HUE,
	placeEdge,
	touchEdge,
	touchNode,
} from "../store";

export const bfs: SceneDefinition = {
	slug: "bfs",
	name: "Breadth-first search",
	rule: "visit everything at distance k before anything at k + 1",
	trailSeconds: 0.22,
	create: (random, clock) => {
		const points = scatterPoints(random, 2200, 5);
		const nodeCount = points.xs.length;
		const links = meshLinks(points);
		const store = createStore(nodeCount, links.length);
		points.xs.forEach((positionX, node) => {
			addNode(store, positionX, points.ys[node] ?? 0, 2.4, NO_HUE, 0.1);
		});
		for (const [from, to] of links) addEdge(store, from, to, NO_HUE, 0.02, 1);
		const neighbours = adjacency(nodeCount, links);
		const depth = new Int32Array(nodeCount).fill(-1);
		const source = Math.floor(random() * nodeCount);
		// Hue is the hop count, so the bands are true level sets of the graph.
		const hueOf = (level: number): number => 0.52 + level * 0.022;
		const progress = { level: 0, frontier: 1, visited: 1 };

		function* run(): Generator<void, void, void> {
			let frontier = [source];
			depth[source] = 0;
			touchNode(store, source, hueOf(0), 0.7, clock.now);
			yield;
			while (frontier.length > 0) {
				const next: number[] = [];
				progress.frontier = frontier.length;
				for (const node of frontier) {
					const around = neighbours[node] ?? [];
					for (let slot = 0; slot < around.length; slot += 2) {
						const other = around[slot] ?? 0;
						const link = around[slot + 1] ?? 0;
						if ((depth[other] ?? 0) >= 0) continue;
						depth[other] = progress.level + 1;
						progress.visited += 1;
						touchNode(store, other, hueOf(progress.level + 1), 0.55, clock.now);
						placeEdge(store, link, node, other);
						touchEdge(store, link, hueOf(progress.level + 1), 0.22, clock.now);
						next.push(other);
						yield;
					}
				}
				frontier = next;
				progress.level += 1;
			}
		}

		return {
			store,
			algorithm: run(),
			// Paced by level, not by node: a wider frontier runs faster.
			rate: () => Math.max(progress.frontier * 3, 12),
			counters: () =>
				`level ${pad(progress.level, 2)}   frontier ${pad(progress.frontier, 3)}   visited ${pad(progress.visited, 4)} / ${nodeCount}`,
		};
	},
};
