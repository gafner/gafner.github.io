// Small deterministic generator so every visit draws the same picture.
export const createRandom = (seed: number): (() => number) => {
	let state = seed;
	return () => {
		state = (state + 0x6d2b79f5) | 0;
		const mixed = Math.imul(state ^ (state >>> 15), 1 | state);
		const remixed =
			(mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
		return ((remixed ^ (remixed >>> 14)) >>> 0) / 4294967296;
	};
};
