import { pad, type SceneDefinition } from "../scene";
import {
	addEdge,
	addNode,
	createStore,
	EDGE_STRIDE,
	NO_HUE,
	touchEdge,
	WORLD_HALF_HEIGHT,
	WORLD_HALF_WIDTH,
} from "../store";

const WIRES = 64;

type Comparator = readonly [number, number];

// Batcher's odd-even merge sort as layers of comparators. Within a layer no
// two comparators share a wire, so a whole layer can fire at once.
const buildLayers = (): Comparator[][] => {
	const layers: Comparator[][] = [];
	for (let block = 1; block < WIRES; block *= 2) {
		for (let reach = block; reach >= 1; reach = Math.floor(reach / 2)) {
			const layer: Comparator[] = [];
			for (
				let base = reach % block;
				base <= WIRES - 1 - reach;
				base += 2 * reach
			) {
				const last = Math.min(reach - 1, WIRES - base - reach - 1);
				for (let offset = 0; offset <= last; offset += 1) {
					const low = offset + base;
					const high = low + reach;
					const sameBlock =
						Math.floor(low / (2 * block)) === Math.floor(high / (2 * block));
					if (sameBlock) layer.push([low, high]);
				}
			}
			layers.push(layer);
		}
	}
	return layers;
};

const countInversions = (values: readonly number[]): number => {
	let inversions = 0;
	for (let first = 0; first < values.length; first += 1) {
		for (let second = first + 1; second < values.length; second += 1) {
			if ((values[first] ?? 0) > (values[second] ?? 0)) inversions += 1;
		}
	}
	return inversions;
};

export const sorting: SceneDefinition = {
	slug: "sorting-network",
	name: "Sorting network",
	rule: "one fixed set of comparators sorts every possible input",
	trailSeconds: 0.3,
	create: (random, clock) => {
		const layers = buildLayers();
		const columns = layers.length + 2;
		const comparatorCount = layers.reduce(
			(sum, layer) => sum + layer.length,
			0,
		);
		const store = createStore(
			WIRES * columns,
			WIRES * (columns - 1) + comparatorCount,
		);
		const columnX = (column: number): number =>
			(column / (columns - 1)) * 2 * WORLD_HALF_WIDTH * 0.94 -
			WORLD_HALF_WIDTH * 0.94;
		const wireY = (wire: number): number =>
			WORLD_HALF_HEIGHT * 0.9 -
			(wire / (WIRES - 1)) * 2 * WORLD_HALF_HEIGHT * 0.9;
		for (let column = 0; column < columns; column += 1) {
			for (let wire = 0; wire < WIRES; wire += 1) {
				addNode(store, columnX(column), wireY(wire), 0, NO_HUE, 0);
			}
		}
		// Wire segments first, column by column, then every comparator.
		for (let column = 0; column < columns - 1; column += 1) {
			for (let wire = 0; wire < WIRES; wire += 1) {
				addEdge(
					store,
					column * WIRES + wire,
					(column + 1) * WIRES + wire,
					NO_HUE,
					0.03,
					1.2,
				);
			}
		}
		const firstComparator = layers.map(() => 0);
		layers.forEach((layer, index) => {
			firstComparator[index] = store.edgeCount;
			for (const [low, high] of layer) {
				const edge = addEdge(
					store,
					(index + 1) * WIRES + low,
					(index + 1) * WIRES + high,
					NO_HUE,
					0.012,
					1,
				);
				// Comparators that span the same wires are drawn side by side,
				// as a staircase, so each one can be told apart.
				const reach = high - low;
				const lane = ((low % reach) + 0.5) / reach;
				const positionX =
					columnX(index + 1) - (columnX(1) - columnX(0)) * 0.85 * (1 - lane);
				store.edges.set(
					[positionX, wireY(low), positionX, wireY(high)],
					edge * EDGE_STRIDE,
				);
			}
		});

		// A random permutation of 0..63 (Fisher-Yates).
		const values = Array.from({ length: WIRES }, (_unused, wire) => wire);
		for (let wire = WIRES - 1; wire > 0; wire -= 1) {
			const other = Math.floor(random() * (wire + 1));
			const held = values[wire] ?? 0;
			values[wire] = values[other] ?? 0;
			values[other] = held;
		}
		const progress = {
			layer: 0,
			inversions: countInversions(values),
			swaps: 0,
		};

		// A wire's colour and brightness are the value it currently carries.
		const showColumn = (column: number): void => {
			for (let wire = 0; wire < WIRES; wire += 1) {
				const share = (values[wire] ?? 0) / (WIRES - 1);
				touchEdge(
					store,
					column * WIRES + wire,
					0.62 + share * 0.5,
					0.06 + share * 0.55,
					clock.now,
				);
			}
		};

		function* run(): Generator<void, void, void> {
			showColumn(0);
			yield;
			for (const [index, layer] of layers.entries()) {
				layer.forEach(([low, high], slot) => {
					const lowValue = values[low] ?? 0;
					const highValue = values[high] ?? 0;
					const swapped = lowValue > highValue;
					if (swapped) {
						values[low] = highValue;
						values[high] = lowValue;
						progress.swaps += 1;
					}
					touchEdge(
						store,
						(firstComparator[index] ?? 0) + slot,
						NO_HUE,
						swapped ? 0.1 : 0.02,
						clock.now,
					);
				});
				progress.layer = index + 1;
				progress.inversions = countInversions(values);
				showColumn(index + 1);
				yield;
			}
		}

		return {
			store,
			algorithm: run(),
			rate: () => 1.1,
			counters: () =>
				`layer ${pad(progress.layer, 2)} / ${layers.length}   inversions ${pad(progress.inversions, 4)}   swaps ${pad(progress.swaps, 3)}`,
		};
	},
};
