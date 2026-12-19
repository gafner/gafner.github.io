import type { Link } from "./geometry";
import { WORLD_HALF_HEIGHT, WORLD_HALF_WIDTH } from "./store";

export type Layout = {
	xs: Float32Array;
	ys: Float32Array;
	// Natural edge length the layout is trying to reach.
	restLength: number;
	// One Fruchterman-Reingold iteration. No node moves further than
	// `temperature`. Returns the energy left in the edges.
	relax: (temperature: number) => number;
};

// Force-directed layout: every pair of nodes repels (k^2 / d), every edge
// pulls its ends together (d^2 / k), and a falling temperature caps the
// step so the system settles instead of oscillating.
export const createLayout = (
	nodeCount: number,
	links: readonly Link[],
	random: () => number,
	// Rest length as a share of the spacing that would fill the world evenly.
	spread: number,
): Layout => {
	const xs = Float32Array.from(
		{ length: nodeCount },
		() => (random() - 0.5) * 0.5,
	);
	const ys = Float32Array.from(
		{ length: nodeCount },
		() => (random() - 0.5) * 0.5,
	);
	const pushX = new Float32Array(nodeCount);
	const pushY = new Float32Array(nodeCount);
	const area = 4 * WORLD_HALF_WIDTH * WORLD_HALF_HEIGHT;
	const restLength = spread * Math.sqrt(area / nodeCount);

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
			// A weak pull to the centre keeps loose pieces from drifting off.
			const totalX = (pushX[node] ?? 0) - (xs[node] ?? 0) * 0.35;
			const totalY = (pushY[node] ?? 0) - (ys[node] ?? 0) * 0.9;
			const length = Math.hypot(totalX, totalY) + 1e-9;
			const step = Math.min(length, temperature) / length;
			xs[node] = Math.min(
				Math.max((xs[node] ?? 0) + totalX * step, -WORLD_HALF_WIDTH),
				WORLD_HALF_WIDTH,
			);
			ys[node] = Math.min(
				Math.max((ys[node] ?? 0) + totalY * step, -WORLD_HALF_HEIGHT),
				WORLD_HALF_HEIGHT,
			);
		}
		return energy;
	};

	return { xs, ys, restLength, relax };
};
