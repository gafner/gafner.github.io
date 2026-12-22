// A sixteen-step sequence. Each tiling starts with the rhythm that spreads
// its number of notes as evenly as sixteen steps allow (a Euclidean rhythm:
// five gives x..x..x..x..x...), and a tune that walks the scale by its
// nearest step to a fifth.

export const LENGTH = 16;

export type Cell = { on: boolean; step: number };

export const seedPattern = (steps: number): Cell[] => {
	const hits = steps > 12 ? steps - 12 : steps;
	const fifth = Math.round(steps * Math.log2(3 / 2));
	const order = (index: number): number => Math.floor((index * hits) / LENGTH);
	return Array.from({ length: LENGTH }, (_unused, index) => {
		const on = (index * hits) % LENGTH < hits;
		const turn = order(index);
		return {
			on,
			step: ((turn * fifth) % steps) + (turn % 3 === 2 ? steps : 0),
		};
	});
};
