import { pad, type SceneDefinition } from "../scene";
import {
	addEdge,
	addNode,
	createStore,
	NO_HUE,
	paintEdge,
	touchEdge,
	touchNode,
	WORLD_HALF_HEIGHT,
	WORLD_HALF_WIDTH,
} from "../store";

const COLUMNS = 48;
const ROWS = 27;
const ON_STACK = 0.1;
const FINISHED = 0.6;

export const maze: SceneDefinition = {
	slug: "dfs",
	name: "Depth-first search",
	rule: "go deeper until stuck, then back up to the last open turn",
	trailSeconds: 0.3,
	create: (random, clock) => {
		const cellCount = COLUMNS * ROWS;
		const store = createStore(cellCount, cellCount - 1);
		const spacing = (2 * WORLD_HALF_WIDTH) / COLUMNS;
		for (let cell = 0; cell < cellCount; cell += 1) {
			addNode(
				store,
				((cell % COLUMNS) + 0.5) * spacing - WORLD_HALF_WIDTH,
				(Math.floor(cell / COLUMNS) + 0.5) * spacing - WORLD_HALF_HEIGHT,
				2,
				NO_HUE,
				0.07,
			);
		}
		const visited = new Uint8Array(cellCount);
		const entryEdge = new Int32Array(cellCount).fill(-1);
		const progress = { depth: 1, visited: 1, backtracks: 0 };

		const openNeighbours = (cell: number): number[] => {
			const column = cell % COLUMNS;
			const row = Math.floor(cell / COLUMNS);
			const around: number[] = [];
			if (column > 0) around.push(cell - 1);
			if (column < COLUMNS - 1) around.push(cell + 1);
			if (row > 0) around.push(cell - COLUMNS);
			if (row < ROWS - 1) around.push(cell + COLUMNS);
			return around.filter((other) => visited[other] === 0);
		};

		function* run(): Generator<void, void, void> {
			const start = Math.floor(random() * cellCount);
			const stack = [start];
			visited[start] = 1;
			touchNode(store, start, ON_STACK, 0.8, clock.now);
			yield;
			while (stack.length > 0) {
				const current = stack[stack.length - 1] ?? 0;
				const open = openNeighbours(current);
				progress.depth = stack.length;
				if (open.length === 0) {
					// Stuck: this cell is finished. Retreat one step.
					stack.pop();
					progress.backtracks += 1;
					touchNode(store, current, FINISHED, 0.28, clock.now);
					const edge = entryEdge[current] ?? -1;
					if (edge >= 0) paintEdge(store, edge, FINISHED, 0.3);
					yield;
					continue;
				}
				const next = open[Math.floor(random() * open.length)] ?? 0;
				visited[next] = 1;
				progress.visited += 1;
				const edge = addEdge(store, current, next, ON_STACK, 0.75, 1.6);
				entryEdge[next] = edge;
				touchEdge(store, edge, ON_STACK, 0.75, clock.now);
				touchNode(store, next, ON_STACK, 0.8, clock.now);
				stack.push(next);
				yield;
			}
		}

		return {
			store,
			algorithm: run(),
			rate: () => 115,
			counters: () =>
				`depth ${pad(progress.depth, 4)}   visited ${pad(progress.visited, 4)} / ${cellCount}   backtracks ${pad(progress.backtracks, 4)}`,
		};
	},
};
