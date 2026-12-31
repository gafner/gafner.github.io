import { createPlane, type Place } from "../plane";
import { pad, type SceneDefinition } from "../scene";

export const bfs: SceneDefinition = {
	slug: "bfs",
	name: "Breadth-first search",
	rule: "visit everything at distance k before anything at k + 1",
	trailSeconds: 0.1,
	// The mesh has no edge to reach, so the search is left after a while.
	stay: 55,
	create: (random, clock) => {
		// An endless mesh, broken by ribbons of wall the search has to bend
		// around. The frontier spreads, wraps round the middle and from then on
		// is a ring that widens as fast as the view pulls back.
		const plane = createPlane(random, clock, true);
		// Hue is the hop count, so the bands are true level sets of the graph.
		const hueOf = (level: number): number => 0.52 + level * 0.022;
		const progress = { level: 0, frontier: 1, visited: 1 };

		function* run(): Generator<void, void, void> {
			let frontier: Place[] = [plane.start];
			plane.start.mark = 0;
			plane.touchPlace(plane.start, hueOf(0), 0.7);
			yield;
			while (frontier.length > 0) {
				const next: Place[] = [];
				progress.frontier = frontier.length;
				for (const node of frontier) {
					// Shrunk out of sight while it waited its turn.
					if (node.gone) continue;
					for (const id of node.across) {
						const other = plane.place(id);
						if (!other || other.mark >= 0) continue;
						other.mark = progress.level + 1;
						progress.visited += 1;
						plane.touchPlace(other, hueOf(progress.level + 1), 0.55);
						plane.touchLink(
							plane.link(node, other, 1),
							node,
							hueOf(progress.level + 1),
							0.22,
						);
						plane.aim(other.logRadius + 0.1);
						next.push(other);
						yield;
					}
				}
				frontier = next;
				progress.level += 1;
			}
		}

		return {
			store: plane.store,
			algorithm: run(),
			// Paced by level, not by node: a wider frontier runs faster. A level
			// is a fixed share of the view here, so this is also the zoom.
			rate: () => Math.max(progress.frontier * 0.65, 12),
			animate: plane.animate,
			counters: () =>
				`level ${pad(progress.level, 3)}   frontier ${pad(progress.frontier, 3)}   visited ${pad(progress.visited, 5)}   zoomed out 10^${plane.zoomedOut().toFixed(2)}`,
		};
	},
};
