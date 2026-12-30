// Cloth. A square of beads, each tied to its neighbours by threads of a
// fixed length. Nothing more is said about folds or drape: the sheet
// falls, the threads pull back, and the folds are what comes of that.

import { beadsOf, type Note, type Scene } from "../scene";

// `flat` lays the sheet level at height `top`; otherwise it hangs down
// from there. `wind` is how hard it blows, `ball` the radius of the ball.
const KINDS = [
	{
		name: "hung by two corners",
		pins: "two",
		flat: false,
		top: 0.8,
		wind: 1.3,
		ball: 0.27,
		weave: "stripes",
	},
	{
		name: "a flag in the wind",
		pins: "edge",
		flat: false,
		top: 0.8,
		wind: 3.2,
		ball: 0.22,
		weave: "checks",
	},
	{
		name: "dropped on a ball",
		pins: "none",
		flat: true,
		top: 0.55,
		wind: 0.25,
		ball: 0.4,
		weave: "rings",
	},
	{
		name: "a hammock",
		pins: "four",
		flat: true,
		top: 0.35,
		wind: 0.7,
		ball: 0.24,
		weave: "checks",
	},
] as const;

type Kind = (typeof KINDS)[number];

const SIDE = 44;
const WIDTH = 1.3;
const REST = WIDTH / (SIDE - 1);
const SLANT = REST * Math.SQRT2;
const RADIUS = 0.62 * REST;
const FLOOR = -0.86;
const FALL = 2.2;
// Steps of the sheet to one frame, and rounds of pulling the threads back
// to length in each step.
const TICKS = 2;
const PASSES = 5;

const pinned = (kind: Kind, row: number, column: number): boolean => {
	const corner = column === 0 || column === SIDE - 1;
	if (kind.pins === "two") return row === 0 && corner;
	if (kind.pins === "edge") return row === 0;
	if (kind.pins === "four") return corner && (row === 0 || row === SIDE - 1);
	return false;
};

// The colour of the bead at a row and column: broad bands of the three
// colours, so a fold shows as a bend in the pattern.
const weave = (kind: Kind, row: number, column: number): number => {
	if (kind.weave === "stripes") return Math.floor(column / 4) % 3;
	if (kind.weave === "checks")
		return (Math.floor(row / 6) + 2 * Math.floor(column / 6)) % 3;
	const middle = (SIDE - 1) / 2;
	return (
		Math.floor(
			Math.max(Math.abs(row - middle), Math.abs(column - middle)) / 4,
		) % 3
	);
};

// Where the ball is, `time` seconds into the run.
const ballAt = (kind: Kind, time: number): [number, number, number] => {
	// Through the hanging sheet from behind, and back again.
	if (kind.pins === "two")
		return [0.2 * Math.sin(0.21 * time), -0.05, -0.8 * Math.cos(0.4 * time)];
	if (kind.pins === "edge")
		return [0.3 * Math.sin(0.3 * time), -0.1, -0.7 * Math.cos(0.35 * time)];
	if (kind.pins === "none") return [0.03, -0.3, -0.02];
	// Lowered onto the hammock, then rolled round in it.
	return [
		0.3 * Math.cos(0.5 * time),
		Math.max(0.22, 0.8 - 0.2 * time),
		0.3 * Math.sin(0.5 * time),
	];
};

export const cloth: Scene = {
	name: "Cloth",
	formula:
		"beads tied by threads: fall freely, then pull every thread to length",
	steps: 4,
	code: `// every bead, every frame, twice:

moved  = place - before            // it keeps going as it was
before = place
place += moved * drag + (gravity + wind) * time^2

// then, a few times over, every thread (to the bead beside,
// the bead below and both beads cornerwise):

gap    = place[b] - place[a]
slack  = (|gap| - length) / |gap|
place[a] += gap * slack / 2
place[b] -= gap * slack / 2

// a bead inside the ball is put back on its surface;
// a pinned bead is put back on its pin.
// the wind turns slowly and pushes a patch by how squarely
// it faces the wind. the pointer pushes the sheet away from
// the line from your eye through it; a click is a gust

// sound: the note is how far the threads are stretched,
// plus how hard the wind is blowing`,
	begin: (random, turn) => {
		const kind = KINDS[turn % KINDS.length] ?? KINDS[0];
		const beads = beadsOf();
		const total = SIDE * SIDE;
		beads.count = total + 1;
		const place = new Float32Array(total * 3);
		const before = new Float32Array(total * 3);
		const pin = new Float32Array(total * 3);
		// 1 for a bead that is free to move, 0 for a pinned one.
		const loose = new Float32Array(total);
		const ball = new Float32Array(3);
		for (let row = 0; row < SIDE; row++) {
			for (let column = 0; column < SIDE; column++) {
				const bead = row * SIDE + column;
				const across = column * REST - WIDTH / 2;
				const down = row * REST;
				// A little unevenness, so a flat sheet has a way to start folding.
				place[bead * 3] = across;
				place[bead * 3 + 1] = kind.flat
					? kind.top + 0.004 * (random() - 0.5)
					: kind.top - down;
				place[bead * 3 + 2] = kind.flat
					? down - WIDTH / 2
					: 0.004 * (random() - 0.5);
				loose[bead] = pinned(kind, row, column) ? 0 : 1;
				beads.slots[bead] = weave(kind, row, column);
				beads.spots[bead * 4 + 3] = RADIUS;
			}
		}
		before.set(place);
		pin.set(place);
		beads.slots[total] = -1;
		beads.spots[total * 4 + 3] = kind.ball - RADIUS;
		const gustWay = new Float32Array(3);
		let time = 0;
		let lastSpan = 1 / 120;
		let gust = 0;
		let blow = 0;
		let stretch = 0;
		let pace = 0;
		let calm = 0;
		let wait = 0;
		let pan = 0;

		// Pulls one thread back to its length, each end by its share.
		const tie = (one: number, two: number, length: number, firm: number) => {
			const share = (loose[one] ?? 0) + (loose[two] ?? 0);
			if (share === 0) return;
			const gap0 = (place[two * 3] ?? 0) - (place[one * 3] ?? 0);
			const gap1 = (place[two * 3 + 1] ?? 0) - (place[one * 3 + 1] ?? 0);
			const gap2 = (place[two * 3 + 2] ?? 0) - (place[one * 3 + 2] ?? 0);
			const far = Math.sqrt(gap0 * gap0 + gap1 * gap1 + gap2 * gap2) + 1e-9;
			const slack = (firm * (far - length)) / far / share;
			const mine = slack * (loose[one] ?? 0);
			const theirs = slack * (loose[two] ?? 0);
			place[one * 3] = (place[one * 3] ?? 0) + gap0 * mine;
			place[one * 3 + 1] = (place[one * 3 + 1] ?? 0) + gap1 * mine;
			place[one * 3 + 2] = (place[one * 3 + 2] ?? 0) + gap2 * mine;
			place[two * 3] = (place[two * 3] ?? 0) - gap0 * theirs;
			place[two * 3 + 1] = (place[two * 3 + 1] ?? 0) - gap1 * theirs;
			place[two * 3 + 2] = (place[two * 3 + 2] ?? 0) - gap2 * theirs;
		};

		const tighten = () => {
			for (let row = 0; row < SIDE; row++) {
				for (let column = 0; column < SIDE; column++) {
					const bead = row * SIDE + column;
					const side = column < SIDE - 1;
					const below = row < SIDE - 1;
					if (side) tie(bead, bead + 1, REST, 1);
					if (below) tie(bead, bead + SIDE, REST, 1);
					// Cornerwise threads, a little slacker, keep it from shearing
					// flat without making it stiff as paper.
					if (side && below) {
						tie(bead, bead + SIDE + 1, SLANT, 0.5);
						tie(bead + 1, bead + SIDE, SLANT, 0.5);
					}
				}
			}
		};

		// Beads inside the ball go back to its surface, beads under the floor
		// back onto it, and both lose some of their slide.
		const collide = () => {
			const room = kind.ball + 0.4 * RADIUS;
			for (let bead = 0; bead < total; bead++) {
				if ((loose[bead] ?? 0) === 0) continue;
				const base = bead * 3;
				const out0 = (place[base] ?? 0) - (ball[0] ?? 0);
				const out1 = (place[base + 1] ?? 0) - (ball[1] ?? 0);
				const out2 = (place[base + 2] ?? 0) - (ball[2] ?? 0);
				const far = out0 * out0 + out1 * out1 + out2 * out2;
				if (far < room * room) {
					const fix = room / (Math.sqrt(far) + 1e-9);
					place[base] = (ball[0] ?? 0) + out0 * fix;
					place[base + 1] = (ball[1] ?? 0) + out1 * fix;
					place[base + 2] = (ball[2] ?? 0) + out2 * fix;
					for (let axis = 0; axis < 3; axis++) {
						const now = place[base + axis] ?? 0;
						before[base + axis] =
							now - (now - (before[base + axis] ?? 0)) * 0.6;
					}
				}
				if ((place[base + 1] ?? 0) > FLOOR) continue;
				place[base + 1] = FLOOR;
				before[base] =
					(place[base] ?? 0) -
					((place[base] ?? 0) - (before[base] ?? 0)) * 0.15;
				before[base + 2] =
					(place[base + 2] ?? 0) -
					((place[base + 2] ?? 0) - (before[base + 2] ?? 0)) * 0.15;
			}
		};

		// One bead's neighbour along a row or column, kept on the sheet.
		const kept = (index: number): number =>
			Math.max(0, Math.min(SIDE - 1, index));

		return {
			picture: beads,
			advance: (elapsed, pointer) => {
				// A slow frame slows time down; it never takes a longer step.
				const span = Math.min(elapsed, 1 / 30) / TICKS;
				gust *= Math.exp(-1.5 * elapsed);
				for (let count = 0; count < TICKS; count++) {
					time += span;
					const [ball0, ball1, ball2] = ballAt(kind, time);
					ball[0] = ball0;
					ball[1] = ball1;
					ball[2] = ball2;
					// The wind swings round slowly and comes and goes.
					const turned = 0.23 * time + 0.9 * Math.sin(0.11 * time);
					const hard =
						kind.wind * (0.55 + 0.45 * Math.sin(0.37 * time + 1) ** 2);
					const wind0 = hard * Math.cos(turned) + 9 * gust * (gustWay[0] ?? 0);
					const wind1 =
						0.35 * hard * Math.sin(0.6 * turned + 1) +
						9 * gust * (gustWay[1] ?? 0);
					const wind2 = hard * Math.sin(turned) + 9 * gust * (gustWay[2] ?? 0);
					blow = Math.hypot(wind0, wind1, wind2);
					pan = Math.max(-1, Math.min(1, wind0 / (blow + 1e-6)));
					const carry = Math.exp(-0.9 * span) * (span / lastSpan);
					let moving = 0;
					for (let row = 0; row < SIDE; row++) {
						for (let column = 0; column < SIDE; column++) {
							const bead = row * SIDE + column;
							if ((loose[bead] ?? 0) === 0) continue;
							const base = bead * 3;
							const here0 = place[base] ?? 0;
							const here1 = place[base + 1] ?? 0;
							const here2 = place[base + 2] ?? 0;
							// The way this patch of the sheet faces: across its two
							// neighbours along the row and its two along the column.
							const east = (row * SIDE + kept(column + 1)) * 3;
							const west = (row * SIDE + kept(column - 1)) * 3;
							const south = (kept(row + 1) * SIDE + column) * 3;
							const north = (kept(row - 1) * SIDE + column) * 3;
							const row0 = (place[east] ?? 0) - (place[west] ?? 0);
							const row1 = (place[east + 1] ?? 0) - (place[west + 1] ?? 0);
							const row2 = (place[east + 2] ?? 0) - (place[west + 2] ?? 0);
							const fall0 = (place[south] ?? 0) - (place[north] ?? 0);
							const fall1 = (place[south + 1] ?? 0) - (place[north + 1] ?? 0);
							const fall2 = (place[south + 2] ?? 0) - (place[north + 2] ?? 0);
							const face0 = row1 * fall2 - row2 * fall1;
							const face1 = row2 * fall0 - row0 * fall2;
							const face2 = row0 * fall1 - row1 * fall0;
							const size =
								face0 * face0 + face1 * face1 + face2 * face2 + 1e-12;
							// The wind is not even: it comes in ripples that travel.
							const ripple =
								1 +
								0.6 *
									Math.sin(9 * here0 + 3.1 * time) *
									Math.sin(7 * here1 - 2.3 * time + 5 * here2);
							const caught =
								((face0 * wind0 + face1 * wind1 + face2 * wind2) * ripple) /
								size;
							let push0 = face0 * caught;
							let push1 = face1 * caught - FALL;
							let push2 = face2 * caught;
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
								if (off < 0.25) {
									const shove = (60 * (0.25 - off)) / (off + 0.02);
									push0 += out0 * shove;
									push1 += out1 * shove;
									push2 += out2 * shove;
								}
							}
							const moved0 = (here0 - (before[base] ?? 0)) * carry;
							const moved1 = (here1 - (before[base + 1] ?? 0)) * carry;
							const moved2 = (here2 - (before[base + 2] ?? 0)) * carry;
							before[base] = here0;
							before[base + 1] = here1;
							before[base + 2] = here2;
							place[base] = here0 + moved0 + push0 * span * span;
							place[base + 1] = here1 + moved1 + push1 * span * span;
							place[base + 2] = here2 + moved2 + push2 * span * span;
							moving += Math.abs(moved0) + Math.abs(moved1) + Math.abs(moved2);
						}
					}
					pace = moving / total / span;
					lastSpan = span;
					for (let pass = 0; pass < PASSES; pass++) {
						tighten();
						collide();
					}
				}
				// How far the threads along the rows are stretched, on average.
				let long = 0;
				for (let row = 0; row < SIDE; row++) {
					for (let column = 0; column < SIDE - 1; column++) {
						const base = (row * SIDE + column) * 3;
						long += Math.hypot(
							(place[base + 3] ?? 0) - (place[base] ?? 0),
							(place[base + 4] ?? 0) - (place[base + 1] ?? 0),
							(place[base + 5] ?? 0) - (place[base + 2] ?? 0),
						);
					}
				}
				stretch = long / (SIDE * (SIDE - 1)) / REST - 1;
				for (let bead = 0; bead < total; bead++) {
					beads.spots[bead * 4] = place[bead * 3] ?? 0;
					beads.spots[bead * 4 + 1] = place[bead * 3 + 1] ?? 0;
					beads.spots[bead * 4 + 2] = place[bead * 3 + 2] ?? 0;
				}
				beads.spots[total * 4] = ball[0] ?? 0;
				beads.spots[total * 4 + 1] = ball[1] ?? 0;
				beads.spots[total * 4 + 2] = ball[2] ?? 0;
				calm = pace < 0.035 ? calm + elapsed : 0;
				wait += elapsed;
				if (wait < 0.5) return [];
				wait = 0;
				const note: Note = {
					step: Math.floor(Math.max(0, stretch) * 60 + blow * 1.5),
					pan,
				};
				return [note];
			},
			label: () =>
				`${kind.name}   wind ${blow.toFixed(1)}   stretched ${(100 * stretch).toFixed(1)}%`,
			poke: () => {
				gust = 1;
				gustWay[0] = 2 * random() - 1;
				gustWay[1] = 0.6 * random();
				gustWay[2] = 2 * random() - 1;
			},
			// Only the dropped sheet ends: once it has come to rest.
			spent: () => kind.pins === "none" && calm > 10,
		};
	},
};
