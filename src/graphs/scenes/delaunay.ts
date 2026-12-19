import { createTriangulation, scatterPoints, triangleLinks } from "../geometry";
import { pad, type SceneDefinition } from "../scene";
import {
	addEdge,
	addNode,
	createStore,
	setEdgeEvent,
	touchNode,
} from "../store";

const MESH = 0.5;

export const delaunay: SceneDefinition = {
	slug: "delaunay",
	name: "Delaunay triangulation",
	rule: "no point lies inside any triangle's circumcircle",
	trailSeconds: 0.3,
	create: (random, clock) => {
		const points = scatterPoints(random, 420, 0);
		const pointCount = points.xs.length;
		const store = createStore(pointCount, pointCount * 3);
		const triangulation = createTriangulation(points);
		// When each edge first appeared, so only new edges flash on a rebuild.
		const born = new Map<number, number>();
		const progress = { points: 0, triangles: 0 };

		function* run(): Generator<void, void, void> {
			for (let point = 0; point < pointCount; point += 1) {
				triangulation.insert(point);
				const node = addNode(
					store,
					points.xs[point] ?? 0,
					points.ys[point] ?? 0,
					2.6,
					MESH,
					0.5,
				);
				touchNode(store, node, MESH, 0.5, clock.now);
				// The insertion removed some triangles and fanned in new ones,
				// so redraw the edge set from the triangles that are left.
				const links = triangleLinks(
					triangulation.triangles,
					triangulation.isHelper,
				);
				const stillBorn = new Map<number, number>();
				store.edgeCount = 0;
				for (const [from, to] of links) {
					const key = from * pointCount + to;
					const since = born.get(key) ?? clock.now;
					stillBorn.set(key, since);
					setEdgeEvent(store, addEdge(store, from, to, MESH, 0.26, 1), since);
				}
				born.clear();
				for (const [key, since] of stillBorn) born.set(key, since);
				progress.points = point + 1;
				progress.triangles = triangulation.triangles.filter(
					(triangle) => !triangle.corners.some(triangulation.isHelper),
				).length;
				yield;
			}
		}

		return {
			store,
			algorithm: run(),
			// Starts slowly enough to follow, then accelerates.
			rate: () => 6 + 60 * (progress.points / pointCount),
			counters: () =>
				`points ${pad(progress.points, 3)} / ${pointCount}   triangles ${pad(progress.triangles, 3)}`,
		};
	},
};
