import type { Link } from "./geometry";
import { WORLD_HALF_HEIGHT, WORLD_HALF_WIDTH } from "./store";

export type Layout = {
	// Room for `capacity` nodes; only the first `count()` are in use.
	xs: Float32Array;
	ys: Float32Array;
	count: () => number;
	// Natural edge length the layout is trying to reach.
	restLength: number;
	// Puts a new node at a point and returns its index.
	add: (positionX: number, positionY: number) => number;
	// One Fruchterman-Reingold iteration. No node moves further than
	// `temperature`. Returns the energy left in the edges.
	relax: (temperature: number) => number;
	// How far the nodes reach, in world boxes: 1 when they just fill it.
	reach: () => number;
};

// Force-directed layout: every pair of nodes repels (k^2 / d), every edge
// pulls its ends together (d^2 / k), and a falling temperature caps the
// step so the system settles instead of oscillating.
//
// The graph may grow while it is laid out: nodes are added one at a time,
// and `links` is read afresh on every iteration, so the caller just appends
// to it. Nothing holds the nodes in the world box; the layout spreads as it
// gains nodes, and the scene's view pulls back by `reach` to keep it in.
export const createLayout = (
	capacity: number,
	links: readonly Link[],
	restLength: number,
): Layout => {
	const xs = new Float32Array(capacity);
	const ys = new Float32Array(capacity);
	const pushX = new Float32Array(capacity);
	const pushY = new Float32Array(capacity);
	// Reassigned as nodes are added.
	let nodeCount = 0;

	const add = (positionX: number, positionY: number): number => {
		const node = nodeCount;
		xs[node] = positionX;
		ys[node] = positionY;
		nodeCount += 1;
		return node;
	};

	const relax = (temperature: number): number => {
		pushX.fill(0);
		pushY.fill(0);
		for (let first = 0; first < nodeCount; first += 1) {
			for (let second = first + 1; second < nodeCount; second += 1) {
				const gapX = (xs[first] ?? 0) - (xs[second] ?? 0);
				const gapY = (ys[first] ?? 0) - (ys[second] ?? 0);
				const distanceSquared = gapX * gapX + gapY * gapY + 1e-6;
				const force = (restLength * restLength) / distanceSquared;
				pushX[first] = (pushX[first] ?? 0) + gapX * force;
				pushY[first] = (pushY[first] ?? 0) + gapY * force;
				pushX[second] = (pushX[second] ?? 0) - gapX * force;
				pushY[second] = (pushY[second] ?? 0) - gapY * force;
			}
		}
		let energy = 0;
		for (const [from, to] of links) {
			const gapX = (xs[from] ?? 0) - (xs[to] ?? 0);
			const gapY = (ys[from] ?? 0) - (ys[to] ?? 0);
			const distance = Math.hypot(gapX, gapY) + 1e-6;
			const force = distance / restLength;
			pushX[from] = (pushX[from] ?? 0) - gapX * force;
			pushY[from] = (pushY[from] ?? 0) - gapY * force;
			pushX[to] = (pushX[to] ?? 0) + gapX * force;
			pushY[to] = (pushY[to] ?? 0) + gapY * force;
			energy += (distance - restLength) * (distance - restLength);
		}
		for (let node = 0; node < nodeCount; node += 1) {
			// A weak pull to the centre keeps loose pieces from drifting off,
			// stronger up and down so the whole takes the shape of the box.
			const totalX = (pushX[node] ?? 0) - (xs[node] ?? 0) * 0.35;
			const totalY = (pushY[node] ?? 0) - (ys[node] ?? 0) * 0.9;
			const length = Math.hypot(totalX, totalY) + 1e-9;
			const step = Math.min(length, temperature) / length;
			xs[node] = (xs[node] ?? 0) + totalX * step;
			ys[node] = (ys[node] ?? 0) + totalY * step;
		}
		return energy;
	};

	const reach = (): number => {
		// Reassigned as wider nodes are met.
		let most = 0;
		for (let node = 0; node < nodeCount; node += 1) {
			most = Math.max(
				most,
				Math.abs(xs[node] ?? 0) / WORLD_HALF_WIDTH,
				Math.abs(ys[node] ?? 0) / WORLD_HALF_HEIGHT,
			);
		}
		return most;
	};

	return { xs, ys, count: () => nodeCount, restLength, add, relax, reach };
};
