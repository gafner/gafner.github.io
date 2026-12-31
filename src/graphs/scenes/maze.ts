import { createPlane, type Link, type Place } from "../plane";
import { pad, type SceneDefinition } from "../scene";

const ON_STACK = 0.1;
const FINISHED = 0.6;
// How often the search takes the open turn nearest the middle.
const INWARD = 0.7;

export const maze: SceneDefinition = {
	slug: "dfs",
	name: "Depth-first search",
	rule: "go deeper until stuck, then back up to the last open turn",
	trailSeconds: 0.08,
	// There is always another open turn somewhere, so the search is left
	// after a while.
	stay: 60,
	create: (random, clock) => {
		// An endless field of cells. Which open turn to take is the search's
		// own business; this one leans towards the middle, so it fills the
		// field from the inside out instead of running off, and the view pulls
		// back whenever it gets further out than before.
		const plane = createPlane(random, clock, false);
		const progress = { depth: 1, visited: 1, backtracks: 0 };

		const openNeighbours = (current: Place): Place[] =>
			current.across
				.map((id) => plane.place(id))
				.filter((other) => other !== null)
				.filter((other) => other.mark < 0);

		function* run(): Generator<void, void, void> {
			// The way back, and the link each place on it was entered by.
			const stack: Place[] = [plane.start];
			const entries: (Link | null)[] = [null];
			plane.start.mark = 1;
			plane.touchPlace(plane.start, ON_STACK, 0.8);
			yield;
			while (stack.length > 0) {
				// The foot of the way back is forgotten once it is out of sight.
				while (stack[0]?.gone && stack.length > 1) {
					stack.shift();
					entries.shift();
				}
				const current = stack[stack.length - 1];
				if (!current) return;
				const open = current.gone ? [] : openNeighbours(current);
				if (open.length === 0) {
					// Stuck: this cell is finished. Retreat one step.
					stack.pop();
					const entry = entries.pop();
					progress.depth -= 1;
					progress.backtracks += 1;
					if (current.gone) continue;
					plane.touchPlace(current, FINISHED, 0.28);
					if (entry) plane.paintLink(entry, FINISHED, 0.3);
					yield;
					continue;
				}
				const innermost = open.reduce((best, other) =>
					other.logRadius < best.logRadius ? other : best,
				);
				const next =
					random() < INWARD
						? innermost
						: open[Math.floor(random() * open.length)];
				if (!next) return;
				next.mark = 1;
				progress.visited += 1;
				progress.depth += 1;
				const entry = plane.link(current, next, 1.6);
				plane.touchLink(entry, current, ON_STACK, 0.75);
				plane.touchPlace(next, ON_STACK, 0.8);
				plane.aim(next.logRadius + 0.35);
				stack.push(next);
				entries.push(entry);
				yield;
			}
		}

		return {
			store: plane.store,
			algorithm: run(),
			rate: () => 55,
			animate: plane.animate,
			counters: () =>
				`depth ${pad(progress.depth, 4)}   visited ${pad(progress.visited, 5)}   backtracks ${pad(progress.backtracks, 5)}`,
		};
	},
};
