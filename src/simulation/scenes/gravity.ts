// Gravity. Every body pulls on every other, and that is the whole rule:
// discs, arms, collapses and slingshots are all what comes of it.

import { beadsOf, type Note, type Pointer, type Scene } from "../scene";

// `quick` is the speed at which a body is drawn in the last colour.
const KINDS = [
	{ name: "a spinning disc", shape: "disc", count: 1000, quick: 1 },
	{
		name: "two discs falling together",
		shape: "pair",
		count: 1000,
		quick: 0.9,
	},
	{ name: "a cold ball collapsing", shape: "ball", count: 1000, quick: 0.45 },
] as const;

// Two bodies never pull as if closer than this, so a near miss is a swerve
// and not an explosion.
const SOFT = 0.04;
// Past this far from the middle a body is drawn back in.
const EDGE = 0.92;
// Steps of the bodies to one frame.
const TICKS = 2;

export const gravity: Scene = {
	name: "Gravity",
	formula: "every body pulls every other: pull = mass / distance squared",
	steps: 12,
	code: `// every frame, twice, for every pair of bodies (each pair once):

gap   = place[b] - place[a]
far   = |gap|^2 + soft^2      // never quite zero: no explosions
pull[a] += gap * mass[b] / far^1.5
pull[b] -= gap * mass[a] / far^1.5

// then every body falls the way it is pulled
speed += pull * time
place += speed * time

// a body that strays past the edge is drawn back in.
// the pointer is a faint thread of mass: bodies lean toward
// the line from your eye through the pointer.
// a click kicks everything outward from the middle

// sound: the note is the speed of the fastest body; it
// climbs when something swings close past something heavy`,
	begin: (random, turn) => {
		const kind = KINDS[turn % KINDS.length] ?? KINDS[0];
		const beads = beadsOf();
		const total = kind.count;
		beads.count = total;
		const place = new Float32Array(total * 3);
		const speed = new Float32Array(total * 3);
		const pull = new Float32Array(total * 3);
		const mass = new Float32Array(total);
		let all = 0;
		let fastest = 0;
		let fastestPan = 0;
		let kick = false;
		let wait = 0;

		// A heavy body with `count` light ones in round orbits about it, in a
		// disc tipped by `tilt` about the first axis. The whole disc sits at
		// `middle` and moves with `drift`.
		const disc = (
			first: number,
			count: number,
			middle: readonly [number, number, number],
			drift: readonly [number, number, number],
			tilt: number,
			heavy: number,
			light: number,
			outer: number,
			spin: number,
		) => {
			const inner = 0.22 * outer;
			for (let axis = 0; axis < 3; axis++) {
				place[first * 3 + axis] = middle[axis] ?? 0;
				speed[first * 3 + axis] = drift[axis] ?? 0;
			}
			mass[first] = heavy;
			for (let body = first + 1; body < first + count; body++) {
				const share = random();
				const out = Math.sqrt(
					inner * inner + share * (outer * outer - inner * inner),
				);
				const angle = 2 * Math.PI * random();
				// Fast enough to go round what is inside its orbit, no faster.
				const inside = heavy + light * count * share;
				const pace =
					spin *
					Math.sqrt((inside * out * out) / (out * out + SOFT * SOFT) ** 1.5) *
					(1 + 0.04 * (random() - 0.5));
				const flat0 = out * Math.cos(angle);
				const flat1 = 0.03 * outer * (2 * random() - 1);
				const flat2 = out * Math.sin(angle);
				const go0 = -pace * Math.sin(angle);
				const go2 = pace * Math.cos(angle);
				const base = body * 3;
				place[base] = middle[0] + flat0;
				place[base + 1] =
					middle[1] + flat1 * Math.cos(tilt) - flat2 * Math.sin(tilt);
				place[base + 2] =
					middle[2] + flat1 * Math.sin(tilt) + flat2 * Math.cos(tilt);
				speed[base] = drift[0] + go0;
				speed[base + 1] = drift[1] - go2 * Math.sin(tilt);
				speed[base + 2] = drift[2] + go2 * Math.cos(tilt);
				mass[body] = light * (0.4 + 1.2 * random());
			}
		};

		const lay = () => {
			if (kind.shape === "disc") {
				disc(0, total, [0, 0, 0], [0, 0, 0], 0.35, 0.16, 0.00006, 0.8, 1);
				// Two moons in the disc, heavy enough to stir it.
				for (let moon = 1; moon < 3; moon++) mass[moon] = 0.0015;
				return;
			}
			if (kind.shape === "pair") {
				const half = total / 2;
				disc(
					0,
					half,
					[-0.5, 0.1, 0],
					[0.02, 0, 0.165],
					0.5,
					0.08,
					0.00004,
					0.34,
					1,
				);
				disc(
					half,
					half,
					[0.5, -0.1, 0],
					[-0.02, 0, -0.165],
					-0.9,
					0.08,
					0.00004,
					0.34,
					-1,
				);
				return;
			}
			// A ball of bodies at rest: nothing holds it up.
			for (let body = 0; body < total; body++) {
				let far = 2;
				while (far > 1) {
					far = 0;
					for (let axis = 0; axis < 3; axis++) {
						const along = 2 * random() - 1;
						place[body * 3 + axis] = 0.8 * along;
						far += along * along;
					}
				}
				mass[body] = (0.03 / total) * (0.4 + 1.2 * random());
			}
		};
		lay();
		for (let body = 0; body < total; body++) {
			const heft = mass[body] ?? 0;
			all += heft;
			beads.spots[body * 4 + 3] = Math.min(
				0.06,
				0.008 + 0.17 * Math.cbrt(heft),
			);
		}

		const tick = (span: number, pointer: Pointer | null) => {
			pull.fill(0);
			for (let body = 0; body < total; body++) {
				const base = body * 3;
				const here0 = place[base] ?? 0;
				const here1 = place[base + 1] ?? 0;
				const here2 = place[base + 2] ?? 0;
				const heft = mass[body] ?? 0;
				let [sum0, sum1, sum2] = [0, 0, 0];
				// Each pair once: the pull on one is the pull on the other, turned
				// round.
				for (let other = body + 1; other < total; other++) {
					const from = other * 3;
					const gap0 = (place[from] ?? 0) - here0;
					const gap1 = (place[from + 1] ?? 0) - here1;
					const gap2 = (place[from + 2] ?? 0) - here2;
					const far = gap0 * gap0 + gap1 * gap1 + gap2 * gap2 + SOFT * SOFT;
					const near = 1 / (far * Math.sqrt(far));
					const mine = (mass[other] ?? 0) * near;
					const theirs = heft * near;
					sum0 += gap0 * mine;
					sum1 += gap1 * mine;
					sum2 += gap2 * mine;
					pull[from] = (pull[from] ?? 0) - gap0 * theirs;
					pull[from + 1] = (pull[from + 1] ?? 0) - gap1 * theirs;
					pull[from + 2] = (pull[from + 2] ?? 0) - gap2 * theirs;
				}
				let add0 = (pull[base] ?? 0) + sum0;
				let add1 = (pull[base + 1] ?? 0) + sum1;
				let add2 = (pull[base + 2] ?? 0) + sum2;
				// Past the edge, drawn back toward the middle and slowed a little.
				const out = Math.sqrt(here0 * here0 + here1 * here1 + here2 * here2);
				const over = out - EDGE;
				let slow = 1;
				if (over > 0) {
					const back = (-5 * over) / out;
					add0 += here0 * back;
					add1 += here1 * back;
					add2 += here2 * back;
					slow = Math.exp(-0.8 * span);
				}
				// Toward the line the pointer lies on, as if it were a thread of
				// mass.
				if (pointer) {
					const to0 = here0 - pointer.eye[0];
					const to1 = here1 - pointer.eye[1];
					const to2 = here2 - pointer.eye[2];
					const along =
						to0 * pointer.ray[0] + to1 * pointer.ray[1] + to2 * pointer.ray[2];
					const off0 = to0 - along * pointer.ray[0];
					const off1 = to1 - along * pointer.ray[1];
					const off2 = to2 - along * pointer.ray[2];
					const tug =
						(-0.35 * all) / (off0 * off0 + off1 * off1 + off2 * off2 + 0.03);
					add0 += off0 * tug;
					add1 += off1 * tug;
					add2 += off2 * tug;
				}
				// A click: one shove straight out from the middle.
				const shove = kick ? (0.4 * kind.quick) / (out + 0.05) : 0;
				speed[base] = ((speed[base] ?? 0) + add0 * span + here0 * shove) * slow;
				speed[base + 1] =
					((speed[base + 1] ?? 0) + add1 * span + here1 * shove) * slow;
				speed[base + 2] =
					((speed[base + 2] ?? 0) + add2 * span + here2 * shove) * slow;
			}
			kick = false;
			for (let slot = 0; slot < total * 3; slot++) {
				place[slot] = (place[slot] ?? 0) + (speed[slot] ?? 0) * span;
			}
		};

		const step = (elapsed: number, pointer: Pointer | null): Note[] => {
			// A slow frame slows time down; it never takes a longer step.
			const span = Math.min(elapsed, 1 / 30) / TICKS;
			for (let count = 0; count < TICKS; count++) tick(span, pointer);
			fastest = 0;
			for (let body = 0; body < total; body++) {
				const base = body * 3;
				const pace = Math.hypot(
					speed[base] ?? 0,
					speed[base + 1] ?? 0,
					speed[base + 2] ?? 0,
				);
				beads.spots[body * 4] = place[base] ?? 0;
				beads.spots[body * 4 + 1] = place[base + 1] ?? 0;
				beads.spots[body * 4 + 2] = place[base + 2] ?? 0;
				// Coloured by speed; the heavy ones are lit.
				beads.slots[body] =
					(mass[body] ?? 0) > 0.01
						? -1
						: 2 * Math.min(1, (pace / kind.quick) ** 2);
				if (pace <= fastest) continue;
				fastest = pace;
				fastestPan = Math.max(-1, Math.min(1, place[base] ?? 0));
			}
			wait += elapsed;
			if (wait < 0.4) return [];
			wait = 0;
			return [
				{ step: Math.floor((8 * fastest) / kind.quick), pan: fastestPan },
			];
		};

		return {
			picture: beads,
			advance: step,
			label: () =>
				`${kind.name}   ${total} bodies   fastest ${fastest.toFixed(2)}`,
			poke: () => {
				kick = true;
			},
			spent: () => false,
		};
	},
};
