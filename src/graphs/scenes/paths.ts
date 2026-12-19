import { adjacency, linkLength, meshLinks, scatterPoints } from "../geometry";
import { createHeap } from "../heap";
import { pad, type SceneDefinition } from "../scene";
import {
	addEdge,
	addNode,
	createStore,
	NO_HUE,
	paintEdge,
	paintNode,
	placeEdge,
	touchEdge,
	touchNode,
	widenEdge,
} from "../store";

const DIJKSTRA = 0.58;
const A_STAR = 0.08;
const PATH = 0.16;

export const paths: SceneDefinition = {
	slug: "shortest-path",
	name: "Dijkstra, then A*",
	rule: "settle the nearest unsettled node; A* adds a straight-line guess",
	trailSeconds: 0.25,
	create: (random, clock) => {
		const points = scatterPoints(random, 2000, 6);
		const nodeCount = points.xs.length;
		const links = meshLinks(points);
		// An edge costs exactly its drawn length, so the picture and the
		// arithmetic agree and the straight-line guess never overestimates.
		const lengths = links.map((link) => linkLength(points, link));
		const store = createStore(nodeCount, links.length);
		points.xs.forEach((positionX, node) => {
			addNode(store, positionX, points.ys[node] ?? 0, 2.4, NO_HUE, 0.1);
		});
		for (const [from, to] of links) addEdge(store, from, to, NO_HUE, 0.02, 1);
		const neighbours = adjacency(nodeCount, links);

		// Endpoints: far left, and the reachable node furthest to the right.
		const source = points.xs.reduce(
			(best, positionX, node) =>
				positionX < (points.xs[best] ?? 0) ? node : best,
			0,
		);
		const reachable = new Uint8Array(nodeCount);
		const pending = [source];
		reachable[source] = 1;
		while (pending.length > 0) {
			const node = pending.pop() ?? 0;
			const around = neighbours[node] ?? [];
			for (let slot = 0; slot < around.length; slot += 2) {
				const other = around[slot] ?? 0;
				if (reachable[other] === 1) continue;
				reachable[other] = 1;
				pending.push(other);
			}
		}
		const target = points.xs.reduce(
			(best, positionX, node) =>
				reachable[node] === 1 && positionX > (points.xs[best] ?? 0)
					? node
					: best,
			source,
		);
		const straightLine = (node: number): number =>
			Math.hypot(
				(points.xs[node] ?? 0) - (points.xs[target] ?? 0),
				(points.ys[node] ?? 0) - (points.ys[target] ?? 0),
			);

		const progress = { dijkstra: 0, aStar: 0, length: 0 };
		const settledByDijkstra: number[] = [];
		const treeEdgesOfDijkstra: number[] = [];

		function* search(
			guess: (node: number) => number,
			hue: number,
			count: (settled: number) => void,
			record: (node: number, link: number) => void,
		): Generator<void, number, void> {
			const distance = new Float64Array(nodeCount).fill(
				Number.POSITIVE_INFINITY,
			);
			const parent = new Int32Array(nodeCount).fill(-1);
			const parentLink = new Int32Array(nodeCount).fill(-1);
			const settled = new Uint8Array(nodeCount);
			const heap = createHeap();
			distance[source] = 0;
			heap.push(guess(source), source);
			let settledCount = 0;
			while (heap.size() > 0) {
				const node = heap.pop();
				if (settled[node] === 1) continue;
				settled[node] = 1;
				settledCount += 1;
				count(settledCount);
				const link = parentLink[node] ?? -1;
				record(node, link);
				touchNode(store, node, hue, 0.5, clock.now);
				if (link >= 0) {
					placeEdge(store, link, parent[node] ?? 0, node);
					touchEdge(store, link, hue, 0.2, clock.now);
				}
				if (node === target) break;
				yield;
				const around = neighbours[node] ?? [];
				for (let slot = 0; slot < around.length; slot += 2) {
					const other = around[slot] ?? 0;
					const through = around[slot + 1] ?? 0;
					const candidate = (distance[node] ?? 0) + (lengths[through] ?? 0);
					if (candidate >= (distance[other] ?? 0)) continue;
					distance[other] = candidate;
					parent[other] = node;
					parentLink[other] = through;
					heap.push(candidate + guess(other), other);
				}
			}
			// Light the path found, walking back from the target.
			let node = target;
			while (node !== source) {
				const link = parentLink[node] ?? -1;
				const previous = parent[node] ?? source;
				placeEdge(store, link, node, previous);
				widenEdge(store, link, 2.6);
				touchEdge(store, link, PATH, 1.1, clock.now);
				touchNode(store, node, PATH, 1.1, clock.now);
				node = previous;
				yield;
			}
			touchNode(store, source, PATH, 1.1, clock.now);
			return distance[target] ?? 0;
		}

		function* rest(steps: number): Generator<void, void, void> {
			for (let step = 0; step < steps; step += 1) yield;
		}

		function* run(): Generator<void, void, void> {
			const first = yield* search(
				() => 0,
				DIJKSTRA,
				(settled) => {
					progress.dijkstra = settled;
				},
				(node, link) => {
					settledByDijkstra.push(node);
					if (link >= 0) treeEdgesOfDijkstra.push(link);
				},
			);
			progress.length = first;
			yield* rest(330);
			// Leave everything Dijkstra settled as a dim ghost, so the two
			// searches can be compared in one picture.
			for (const node of settledByDijkstra)
				paintNode(store, node, DIJKSTRA, 0.13);
			for (const link of treeEdgesOfDijkstra) {
				paintEdge(store, link, DIJKSTRA, 0.05);
				widenEdge(store, link, 1);
			}
			yield* rest(60);
			const second = yield* search(
				straightLine,
				A_STAR,
				(settled) => {
					progress.aStar = settled;
				},
				() => {},
			);
			console.assert(
				Math.abs(first - second) < 1e-9,
				"Dijkstra and A* disagree on the shortest path length",
			);
		}

		return {
			store,
			algorithm: run(),
			rate: () => 150,
			counters: () =>
				`settled ${pad(progress.dijkstra, 4)} vs ${pad(progress.aStar, 4)}   path length ${progress.length.toFixed(3)}`,
		};
	},
};
