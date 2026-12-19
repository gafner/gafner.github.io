import { delaunayLinks, linkLength, scatterPoints } from "../geometry";
import { pad, type SceneDefinition } from "../scene";
import {
	addEdge,
	addNode,
	createStore,
	NO_HUE,
	paintEdge,
	paintNode,
	touchEdge,
	touchNode,
} from "../store";

export const kruskal: SceneDefinition = {
	slug: "spanning-tree",
	name: "Kruskal's spanning tree",
	rule: "take the shortest edge that joins two different trees",
	trailSeconds: 0.25,
	create: (random, clock) => {
		const points = scatterPoints(random, 1500, 0);
		const nodeCount = points.xs.length;
		const links = delaunayLinks(points);
		const lengths = links.map((link) => linkLength(points, link));
		const order = links
			.map((_unused, index) => index)
			.sort((first, second) => (lengths[first] ?? 0) - (lengths[second] ?? 0));
		const store = createStore(nodeCount, links.length);
		// Every node starts as its own tree, with its own hue.
		const hue = Float32Array.from({ length: nodeCount }, () => random());
		points.xs.forEach((positionX, node) => {
			addNode(store, positionX, points.ys[node] ?? 0, 2.4, hue[node] ?? 0, 0.3);
		});
		for (const [from, to] of links) addEdge(store, from, to, NO_HUE, 0.02, 1);

		// Union-find, with the member lists needed to recolour a merged tree.
		const root = Int32Array.from(
			{ length: nodeCount },
			(_unused, node) => node,
		);
		const memberNodes: number[][] = Array.from(
			{ length: nodeCount },
			(_unused, node) => [node],
		);
		const memberEdges: number[][] = Array.from({ length: nodeCount }, () => []);
		const find = (node: number): number => {
			let current = node;
			while ((root[current] ?? 0) !== current) {
				root[current] = root[root[current] ?? 0] ?? 0;
				current = root[current] ?? 0;
			}
			return current;
		};
		const progress = { tried: 0, kept: 0, trees: nodeCount };

		function* run(): Generator<void, void, void> {
			for (const edge of order) {
				const [from, to] = links[edge] ?? [0, 0];
				const first = find(from);
				const second = find(to);
				progress.tried += 1;
				if (first === second) {
					// Would close a cycle. Flash dull and fade out.
					touchEdge(store, edge, NO_HUE, 0.008, clock.now);
					continue;
				}
				// Union by size: the smaller tree takes the larger one's hue.
				const firstIsLarger =
					(memberNodes[first]?.length ?? 0) >=
					(memberNodes[second]?.length ?? 0);
				const large = firstIsLarger ? first : second;
				const small = firstIsLarger ? second : first;
				const largeHue = hue[large] ?? 0;
				for (const node of memberNodes[small] ?? []) {
					paintNode(store, node, largeHue, 0.3);
					memberNodes[large]?.push(node);
				}
				for (const member of memberEdges[small] ?? []) {
					paintEdge(store, member, largeHue, 0.38);
					memberEdges[large]?.push(member);
				}
				memberNodes[small] = [];
				memberEdges[small] = [];
				root[small] = large;
				memberEdges[large]?.push(edge);
				touchEdge(store, edge, largeHue, 0.38, clock.now);
				touchNode(store, from, largeHue, 0.3, clock.now);
				touchNode(store, to, largeHue, 0.3, clock.now);
				progress.kept += 1;
				progress.trees -= 1;
				yield;
			}
		}

		return {
			store,
			algorithm: run(),
			// Paced by edges kept, so a run of rejected edges goes by quickly.
			rate: () => 78,
			counters: () =>
				`tried ${pad(progress.tried, 4)}   kept ${pad(progress.kept, 4)}   trees ${pad(progress.trees, 4)}`,
		};
	},
};
