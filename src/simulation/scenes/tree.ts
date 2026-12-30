// A tree that grows toward food (space colonization). Nothing plans the
// shape: food is scattered where the crown should be, every bit of food
// pulls on the twig nearest to it, and the branches are what is left
// behind on the way there.

import { beadsOf, MOST_BEADS, type Note, type Scene } from "../scene";

// Food is scattered through a ball or a box about `middle`, `size` to each
// side. Trunks start at height `from` and grow toward the food until some
// of it is within `reach`; food closer than `eat` to a twig is eaten. No
// branch is drawn thicker than `thick`.
const KINDS = [
	{
		name: "a tree",
		food: 800,
		ball: true,
		middle: [0, 0.3, 0],
		size: [0.66, 0.56, 0.66],
		trunks: 1,
		from: -0.92,
		spread: 0,
		reach: 0.42,
		eat: 0.05,
		thick: 0.065,
	},
	{
		name: "roots",
		food: 700,
		ball: true,
		middle: [0, -0.38, 0],
		size: [0.86, 0.5, 0.86],
		trunks: 1,
		from: 0.92,
		spread: 0,
		reach: 0.42,
		eat: 0.055,
		thick: 0.065,
	},
	{
		name: "a bush",
		food: 800,
		ball: true,
		middle: [0, -0.12, 0],
		size: [0.86, 0.62, 0.86],
		trunks: 5,
		from: -0.92,
		spread: 0.5,
		reach: 0.25,
		eat: 0.05,
		thick: 0.06,
	},
	{
		name: "lightning",
		food: 320,
		ball: false,
		middle: [0, -0.12, 0],
		size: [0.3, 0.8, 0.3],
		trunks: 1,
		from: 0.95,
		spread: 0,
		reach: 0.42,
		eat: 0.06,
		thick: 0.026,
	},
	{
		name: "a sea fan",
		food: 750,
		ball: false,
		middle: [0, 0.08, 0],
		size: [0.82, 0.74, 0.07],
		trunks: 1,
		from: -0.92,
		spread: 0,
		reach: 0.42,
		eat: 0.045,
		thick: 0.055,
	},
] as const;

const MOST_NODES = 6000;
const MOST_FOOD = MOST_BEADS - MOST_NODES - 200;
// One step of growth, and the radius of the thinnest twig: half a step, so
// the beads of a branch just touch.
const STEP = 0.022;
const THIN = 0.011;
// Seconds between rounds of growth: short while there are only a few twigs
// to watch, longer once the crown is filling in.
const QUICK = 0.06;
const SLOW = 0.45;

export const tree: Scene = {
	name: "Growing toward food",
	formula:
		"food pulls the nearest twig one step closer; food it reaches is eaten",
	steps: 5,
	code: `// scatter food where the crown should be; plant a trunk

every round:
  for each bit of food:
    twig = the nearest twig, if one is within reach
    twig.pull += the way from the twig to the food

  for each twig that was pulled:
    grow a new twig one step along its average pull

  for each bit of food:
    if a twig is now close enough: it is eaten

// a trunk with no food in reach just grows straight on.
// a branch is as thick as the number of twigs that grew
// out of it: thick = thin * twigs ^ 0.3

// a click scatters fresh food

// sound: each bit of food sounds as it is eaten, higher
// the higher up it was`,
	begin: (random, turn) => {
		const kind = KINDS[turn % KINDS.length] ?? KINDS[0];
		const beads = beadsOf();
		const node = new Float32Array(MOST_NODES * 3);
		const parent = new Int32Array(MOST_NODES);
		const depth = new Float32Array(MOST_NODES);
		// How many twigs grew out of each one, itself included.
		const weight = new Float32Array(MOST_NODES);
		const shown = new Float32Array(MOST_NODES);
		// The way each twig last grew, so it never grows the same twig twice.
		const last = new Float32Array(MOST_NODES * 3);
		const pull = new Float32Array(MOST_NODES * 3);
		const food = new Float32Array(MOST_FOOD * 3);
		// For each bit of food, the nearest twig and how far it is (squared).
		const near = new Int32Array(MOST_FOOD);
		const far = new Float32Array(MOST_FOOD);
		const tips = new Int32Array(kind.trunks);
		const seeking = new Uint8Array(kind.trunks).fill(1);
		const way = kind.from < 0 ? 1 : -1;
		let nodes = 0;
		let left = 0;
		let eaten = 0;
		let fresh = 0;
		let clock = 0;
		let idle = 0;
		let notes: Note[] = [];

		const sprout = (
			at0: number,
			at1: number,
			at2: number,
			from: number,
		): number => {
			const made = nodes;
			node[made * 3] = at0;
			node[made * 3 + 1] = at1;
			node[made * 3 + 2] = at2;
			parent[made] = from;
			depth[made] = from < 0 ? 0 : (depth[from] ?? 0) + 1;
			weight[made] = 1;
			shown[made] = 0;
			nodes += 1;
			// Everything it grew out of is one twig heavier.
			let above = from;
			while (above >= 0) {
				weight[above] = (weight[above] ?? 0) + 1;
				above = parent[above] ?? -1;
			}
			return made;
		};

		// Food from `firstFood` on looks at the twigs from `firstNode` on, and
		// remembers the nearest. Only new twigs need looking at, so a round
		// costs food * new twigs, not food * all twigs.
		const look = (firstNode: number, firstFood: number) => {
			for (let bit = firstFood; bit < left; bit++) {
				const at0 = food[bit * 3] ?? 0;
				const at1 = food[bit * 3 + 1] ?? 0;
				const at2 = food[bit * 3 + 2] ?? 0;
				let best = far[bit] ?? 0;
				let nearest = near[bit] ?? 0;
				for (let twig = firstNode; twig < nodes; twig++) {
					const gap0 = (node[twig * 3] ?? 0) - at0;
					const gap1 = (node[twig * 3 + 1] ?? 0) - at1;
					const gap2 = (node[twig * 3 + 2] ?? 0) - at2;
					const gap = gap0 * gap0 + gap1 * gap1 + gap2 * gap2;
					if (gap >= best) continue;
					best = gap;
					nearest = twig;
				}
				far[bit] = best;
				near[bit] = nearest;
			}
			// Eaten food gives its place in the list to the last bit. Going
			// backward, the bit moved in has already been looked at.
			for (let bit = left - 1; bit >= 0; bit--) {
				if ((far[bit] ?? 0) > kind.eat * kind.eat) continue;
				if (notes.length < 2) {
					notes.push({
						step: Math.floor(((food[bit * 3 + 1] ?? 0) + 1) * 5),
						pan: Math.max(-1, Math.min(1, food[bit * 3] ?? 0)),
					});
				}
				left -= 1;
				eaten += 1;
				food[bit * 3] = food[left * 3] ?? 0;
				food[bit * 3 + 1] = food[left * 3 + 1] ?? 0;
				food[bit * 3 + 2] = food[left * 3 + 2] ?? 0;
				near[bit] = near[left] ?? 0;
				far[bit] = far[left] ?? 0;
			}
		};

		// A place in a ball of radius one: tried until one lands inside.
		const inBall = (): [number, number, number] => {
			for (let attempt = 0; attempt < 30; attempt++) {
				const at0 = 2 * random() - 1;
				const at1 = 2 * random() - 1;
				const at2 = 2 * random() - 1;
				if (at0 * at0 + at1 * at1 + at2 * at2 <= 1) return [at0, at1, at2];
			}
			return [0, 0, 0];
		};

		const scatter = (count: number) => {
			const first = left;
			const most = Math.min(MOST_FOOD, left + count);
			for (let bit = first; bit < most; bit++) {
				const spot: [number, number, number] = kind.ball
					? inBall()
					: [2 * random() - 1, 2 * random() - 1, 2 * random() - 1];
				food[bit * 3] = kind.middle[0] + kind.size[0] * spot[0];
				food[bit * 3 + 1] = kind.middle[1] + kind.size[1] * spot[1];
				food[bit * 3 + 2] = kind.middle[2] + kind.size[2] * spot[2];
				near[bit] = 0;
				far[bit] = 1e9;
			}
			left = most;
			look(0, first);
		};

		// Is any food within reach of this twig?
		const smells = (twig: number): boolean => {
			for (let bit = 0; bit < left; bit++) {
				const gap0 = (food[bit * 3] ?? 0) - (node[twig * 3] ?? 0);
				const gap1 = (food[bit * 3 + 1] ?? 0) - (node[twig * 3 + 1] ?? 0);
				const gap2 = (food[bit * 3 + 2] ?? 0) - (node[twig * 3 + 2] ?? 0);
				if (gap0 * gap0 + gap1 * gap1 + gap2 * gap2 < kind.reach * kind.reach)
					return true;
			}
			return false;
		};

		const grow = () => {
			const before = nodes;
			pull.fill(0, 0, before * 3);
			for (let bit = 0; bit < left; bit++) {
				const gap = far[bit] ?? 0;
				if (gap > kind.reach * kind.reach) continue;
				const twig = near[bit] ?? 0;
				const scale = 1 / (Math.sqrt(gap) + 1e-6);
				for (let axis = 0; axis < 3; axis++) {
					pull[twig * 3 + axis] =
						(pull[twig * 3 + axis] ?? 0) +
						((food[bit * 3 + axis] ?? 0) - (node[twig * 3 + axis] ?? 0)) *
							scale;
				}
			}
			for (let twig = 0; twig < before; twig++) {
				if (nodes >= MOST_NODES) break;
				const to0 = pull[twig * 3] ?? 0;
				const to1 = pull[twig * 3 + 1] ?? 0;
				const to2 = pull[twig * 3 + 2] ?? 0;
				const size = Math.sqrt(to0 * to0 + to1 * to1 + to2 * to2);
				// Not pulled, or pulled evenly every way at once.
				if (size < 1e-3) continue;
				const same =
					(to0 * (last[twig * 3] ?? 0) +
						to1 * (last[twig * 3 + 1] ?? 0) +
						to2 * (last[twig * 3 + 2] ?? 0)) /
					size;
				// The same pull as last time would grow the same twig again.
				if (same > 0.9995) continue;
				last[twig * 3] = to0 / size;
				last[twig * 3 + 1] = to1 / size;
				last[twig * 3 + 2] = to2 / size;
				sprout(
					(node[twig * 3] ?? 0) + (STEP * to0) / size,
					(node[twig * 3 + 1] ?? 0) + (STEP * to1) / size,
					(node[twig * 3 + 2] ?? 0) + (STEP * to2) / size,
					twig,
				);
			}
			// A trunk that smells nothing yet grows straight on, wavering a little.
			for (let trunk = 0; trunk < kind.trunks; trunk++) {
				if ((seeking[trunk] ?? 0) === 0) continue;
				const tip = tips[trunk] ?? 0;
				if (nodes >= MOST_NODES || (depth[tip] ?? 0) > 70 || smells(tip)) {
					seeking[trunk] = 0;
					continue;
				}
				tips[trunk] = sprout(
					(node[tip * 3] ?? 0) + STEP * 0.3 * (2 * random() - 1),
					(node[tip * 3 + 1] ?? 0) + STEP * way,
					(node[tip * 3 + 2] ?? 0) + STEP * 0.3 * (2 * random() - 1),
					tip,
				);
			}
			fresh = before;
			look(before, 0);
			if (nodes > before) idle = 0;
		};

		for (let trunk = 0; trunk < kind.trunks; trunk++) {
			const turnBy = (trunk / kind.trunks) * 2 * Math.PI + random();
			const out = kind.spread * (0.5 + 0.5 * random());
			tips[trunk] = sprout(
				out * Math.cos(turnBy),
				kind.from,
				out * Math.sin(turnBy),
				-1,
			);
		}
		scatter(kind.food);

		return {
			picture: beads,
			advance: (elapsed) => {
				clock += elapsed;
				idle += elapsed;
				const round = Math.min(SLOW, QUICK + nodes * 0.0004);
				if (clock >= round) {
					clock = 0;
					grow();
				}
				// The newest twigs slide out of the twigs they grew from.
				const out = Math.min(1, clock / round);
				const ease = Math.min(1, elapsed * 5);
				for (let twig = 0; twig < nodes; twig++) {
					const from = parent[twig] ?? -1;
					const part = twig >= fresh && from >= 0 ? out : 1;
					const root = from >= 0 ? from : twig;
					for (let axis = 0; axis < 3; axis++) {
						const begun = node[root * 3 + axis] ?? 0;
						beads.spots[twig * 4 + axis] =
							begun + ((node[twig * 3 + axis] ?? 0) - begun) * part;
					}
					const thick = Math.min(kind.thick, THIN * (weight[twig] ?? 1) ** 0.3);
					const now = (shown[twig] ?? 0) + (thick - (shown[twig] ?? 0)) * ease;
					shown[twig] = now;
					beads.spots[twig * 4 + 3] = now;
					// Coloured by how many twigs it is from the root.
					beads.slots[twig] = (depth[twig] ?? 0) * 0.022;
				}
				for (let bit = 0; bit < left; bit++) {
					const bead = nodes + bit;
					beads.spots[bead * 4] = food[bit * 3] ?? 0;
					beads.spots[bead * 4 + 1] = food[bit * 3 + 1] ?? 0;
					beads.spots[bead * 4 + 2] = food[bit * 3 + 2] ?? 0;
					beads.spots[bead * 4 + 3] = 0.007;
					beads.slots[bead] = -1;
				}
				beads.count = nodes + left;
				const sounded = notes;
				notes = [];
				return sounded;
			},
			label: () =>
				`${kind.name}   ${nodes} twigs   ${eaten} eaten, ${left} left`,
			poke: () => {
				scatter(160);
				idle = 0;
			},
			spent: () => idle > 8,
		};
	},
};
