// A flock. Nobody leads: each bird looks only at the birds near it and
// follows three rules, and the flock is what comes of that.

import { beadsOf, type Note, type Scene } from "../scene";

const KINDS = [
	{ name: "a loose flock", count: 650, apart: 1.6, align: 1, together: 0.8 },
	{ name: "a tight shoal", count: 800, apart: 1.1, align: 1.5, together: 1.5 },
	{ name: "a swarm", count: 700, apart: 2.2, align: 0.25, together: 1.2 },
] as const;

const SIGHT = 0.26;
const SPACE = 0.09;
const SPEED = 0.55;

export const boids: Scene = {
	name: "Flocking",
	formula: "keep apart, line up, stay close: three rules per bird, no leader",
	steps: 7,
	code: `// every bird, every frame, looks at the birds within sight:

apart    = away from any bird that is too close
align    = toward the average heading of the birds in sight
together = toward the middle of the birds in sight

heading += apart * a + align * b + together * c
heading  = heading, kept near cruising speed
place   += heading * time

// the pointer is a hawk: birds near the line from your eye
// through the pointer turn away from it

// sound: the note is how many birds the busiest bird can
// see; it climbs as the flock closes up`,
	begin: (random, turn) => {
		const kind = KINDS[turn % KINDS.length] ?? KINDS[0];
		const beads = beadsOf();
		const total = kind.count;
		beads.count = total;
		const place = new Float32Array(total * 3);
		const heading = new Float32Array(total * 3);
		const push = new Float32Array(total * 3);
		for (let slot = 0; slot < total * 3; slot++) {
			place[slot] = 1.6 * random() - 0.8;
			heading[slot] = SPEED * (2 * random() - 1);
		}
		let busiest = 0;
		let scare = 0;
		let wait = 0;

		return {
			picture: beads,
			advance: (elapsed, pointer) => {
				push.fill(0);
				busiest = 0;
				for (let bird = 0; bird < total; bird++) {
					const base = bird * 3;
					const [here0, here1, here2] = [
						place[base] ?? 0,
						place[base + 1] ?? 0,
						place[base + 2] ?? 0,
					];
					let seen = 0;
					let [mid0, mid1, mid2] = [0, 0, 0];
					let [way0, way1, way2] = [0, 0, 0];
					let [off0, off1, off2] = [0, 0, 0];
					for (let other = 0; other < total; other++) {
						if (other === bird) continue;
						const from = other * 3;
						const gap0 = (place[from] ?? 0) - here0;
						const gap1 = (place[from + 1] ?? 0) - here1;
						const gap2 = (place[from + 2] ?? 0) - here2;
						const far = gap0 * gap0 + gap1 * gap1 + gap2 * gap2;
						if (far > SIGHT * SIGHT) continue;
						seen += 1;
						mid0 += gap0;
						mid1 += gap1;
						mid2 += gap2;
						way0 += heading[from] ?? 0;
						way1 += heading[from + 1] ?? 0;
						way2 += heading[from + 2] ?? 0;
						if (far > SPACE * SPACE) continue;
						const near = 1 / (Math.sqrt(far) + 0.01);
						off0 -= gap0 * near;
						off1 -= gap1 * near;
						off2 -= gap2 * near;
					}
					busiest = Math.max(busiest, seen);
					const share = seen > 0 ? 1 / seen : 0;
					push[base] =
						kind.apart * off0 +
						kind.align *
							(way0 * share - (heading[base] ?? 0)) *
							(seen > 0 ? 1 : 0) +
						kind.together * 3 * mid0 * share;
					push[base + 1] =
						kind.apart * off1 +
						kind.align *
							(way1 * share - (heading[base + 1] ?? 0)) *
							(seen > 0 ? 1 : 0) +
						kind.together * 3 * mid1 * share;
					push[base + 2] =
						kind.apart * off2 +
						kind.align *
							(way2 * share - (heading[base + 2] ?? 0)) *
							(seen > 0 ? 1 : 0) +
						kind.together * 3 * mid2 * share;
					// The walls of the box turn a bird back before it gets there.
					for (let axis = 0; axis < 3; axis++) {
						const along = place[base + axis] ?? 0;
						if (Math.abs(along) > 0.72) {
							push[base + axis] =
								(push[base + axis] ?? 0) -
								6 * (along - 0.72 * Math.sign(along));
						}
					}
					// Away from the line the pointer lies on.
					if (pointer) {
						const to0 = here0 - pointer.eye[0];
						const to1 = here1 - pointer.eye[1];
						const to2 = here2 - pointer.eye[2];
						const along =
							to0 * pointer.ray[0] +
							to1 * pointer.ray[1] +
							to2 * pointer.ray[2];
						const out0 = to0 - along * pointer.ray[0];
						const out1 = to1 - along * pointer.ray[1];
						const out2 = to2 - along * pointer.ray[2];
						const off = Math.sqrt(out0 * out0 + out1 * out1 + out2 * out2);
						if (off < 0.3) {
							const fright = (4 * (0.3 - off)) / (off + 0.02);
							push[base] = (push[base] ?? 0) + out0 * fright;
							push[base + 1] = (push[base + 1] ?? 0) + out1 * fright;
							push[base + 2] = (push[base + 2] ?? 0) + out2 * fright;
						}
					}
				}
				scare *= Math.exp(-2 * elapsed);
				for (let bird = 0; bird < total; bird++) {
					const base = bird * 3;
					let pace = 0;
					for (let axis = 0; axis < 3; axis++) {
						const along = place[base + axis] ?? 0;
						const moved =
							(heading[base + axis] ?? 0) +
							((push[base + axis] ?? 0) + scare * along * 6) * elapsed * 2.2;
						heading[base + axis] = moved;
						pace += moved * moved;
					}
					// Kept near cruising speed, whichever way it is going.
					const fix =
						(0.7 * SPEED + 0.3 * Math.sqrt(pace)) / (Math.sqrt(pace) + 1e-6);
					for (let axis = 0; axis < 3; axis++) {
						const kept = (heading[base + axis] ?? 0) * fix;
						heading[base + axis] = kept;
						place[base + axis] = (place[base + axis] ?? 0) + kept * elapsed;
						beads.spots[bird * 4 + axis] = place[base + axis] ?? 0;
					}
					beads.spots[bird * 4 + 3] = 0.017;
					// Coloured by the way it is heading.
					beads.slots[bird] =
						1.5 +
						1.5 *
							Math.sin(
								Math.atan2(heading[base + 2] ?? 0, heading[base] ?? 0) +
									2 * (heading[base + 1] ?? 0),
							);
				}
				wait += elapsed;
				const notes: Note[] = [];
				if (wait > 0.4) {
					wait = 0;
					notes.push({ step: Math.floor(busiest / 6), pan: 0 });
				}
				return notes;
			},
			label: () =>
				`${kind.name} of ${total}   the busiest bird sees ${busiest}`,
			poke: () => {
				scare = 1;
			},
			spent: () => false,
		};
	},
};
