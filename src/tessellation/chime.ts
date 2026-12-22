// The sound of the tilings: subtractive voices in the manner of the old
// analogue machines. Hovering and the keyboard play one voice, whose pitch
// slides from each note to the next; the sequencer plays it too. It has two
// characters. "sub" is a fat
// bass: two sawtooths a few cents apart and a square an octave down, through
// a low-pass filter that closes slowly. "acid" is one sawtooth through a
// ringing filter that snaps open on every note. A click adds a longer sub
// bass note under either.
//
// A scale here is the octave cut into equal steps, as many as the tiling
// has turns about its main point, so a tiling of sevens is played on seven
// notes that no piano has.

const BASE = 55;
// The sub bass keeps to the octave above this, where small speakers still
// carry it.
const SUB_BASE = 82.5;
const LEVEL = 0.5;
// Steps climb for this many octaves and then come back down.
const OCTAVES = 3;
const GAP_SECONDS = 0.035;
const SUB_PEAK = 4;

export type Character = "sub" | "acid";

// How the octave is cut into a tiling's number of notes, N.
//   equal: N equal steps, a turn of the tiling to a step.
//   overtones: harmonics N to 2N of one string, so the steps shrink as
//     they climb, as tiles do toward the rim of the disk.
//   undertones: the same scale seen in a mirror, from 2N down to N.
export type Scale = "equal" | "overtones" | "undertones";
export const SCALES: readonly Scale[] = ["equal", "overtones", "undertones"];

const ratioOf = (scale: Scale, degree: number, steps: number): number => {
	if (scale === "overtones") return (steps + degree) / steps;
	if (scale === "undertones") return (2 * steps) / (2 * steps - degree);
	return 2 ** (degree / steps);
};

// The degree of the scale nearest to an interval.
const nearest = (scale: Scale, steps: number, interval: number): number =>
	Array.from({ length: steps }, (_unused, degree) => degree).reduce(
		(best, degree) =>
			Math.abs(Math.log2(ratioOf(scale, degree, steps) / interval)) <
			Math.abs(Math.log2(ratioOf(scale, best, steps) / interval))
				? degree
				: best,
		0,
	);

// Cents the filter is swung by at full wobble.
const WOBBLE_CENTS = 1500;

type Patch = {
	// Levels of the sawtooth, the second sawtooth and the square below.
	mix: [number, number, number];
	// Resonance of each filter stage, in decibels at the cutoff.
	peak: number;
	// How far above the note the filter opens, plain and accented, and
	// where it rests, as multiples of the note.
	open: number;
	accent: number;
	floor: number;
	sustain: number;
	decay: number;
	slide: number;
	level: number;
};

const PATCHES: Record<Character, Patch> = {
	sub: {
		mix: [0.55, 0.55, 0.8],
		peak: 5,
		open: 5,
		accent: 8,
		floor: 1.2,
		sustain: 2.4,
		decay: 0.24,
		slide: 0.05,
		level: 0.3,
	},
	acid: {
		mix: [1, 0, 0],
		peak: 11,
		open: 7,
		accent: 14,
		floor: 1.4,
		sustain: 3,
		decay: 0.1,
		slide: 0.018,
		level: 0.2,
	},
};

export type Chime = {
	// Turns sound on at the first gesture, unless it was switched off by hand.
	wake: () => boolean;
	toggle: () => boolean;
	// Moves to the other character and says which it is now.
	swap: () => Character;
	tune: (scale: Scale) => void;
	// The clock the sequencer runs on, in seconds; null before any sound.
	now: () => number | null;
	// A note some seconds from now, for the sequencer.
	play: (step: number, steps: number, accent: boolean, delay: number) => void;
	// Swings the filter open and shut so many times a second; 0 is still.
	wobble: (hertz: number) => void;
	// Leans the filter open (1) or shut (-1) by hand.
	tilt: (lean: number) => void;
	note: (step: number, steps: number, pan: number) => void;
	chord: (step: number, steps: number, pan: number) => void;
	// A key of the keyboard: the click's deep note, at the key's own pitch.
	ring: (step: number, steps: number) => void;
};

// The one voice. It never stops; notes only open it.
type Lead = {
	// Each oscillator's frequency and how it stands to the note.
	pitches: { param: AudioParam; ratio: number }[];
	mixes: AudioParam[];
	cutoffs: AudioParam[];
	// The same filters' cutoffs in cents, for swinging them without
	// disturbing the envelope.
	leans: AudioParam[];
	swing: { rate: AudioParam; depth: AudioParam };
	peaks: AudioParam[];
	level: AudioParam;
	pan: AudioParam;
};

const softClip = (drive: number): Float32Array<ArrayBuffer> => {
	const curve = new Float32Array(1024);
	for (let slot = 0; slot < curve.length; slot += 1) {
		curve[slot] = Math.tanh(drive * ((2 * slot) / (curve.length - 1) - 1));
	}
	return curve;
};

export const createChime = (): Chime => {
	let context: AudioContext | null = null;
	let master: GainNode | null = null;
	let lead: Lead | null = null;
	let enabled = false;
	let chosen = false;
	let lastNote = 0;
	let character: Character = "sub";
	let scale: Scale = "equal";
	let wobbleHertz = 0;

	const dress = (): void => {
		if (!context || !lead) return;
		const patch = PATCHES[character];
		lead.mixes.forEach((mix, slot) => {
			mix.setTargetAtTime(
				patch.mix[slot] ?? 0,
				context?.currentTime ?? 0,
				0.02,
			);
		});
		for (const peak of lead.peaks) peak.value = patch.peak;
		lead.swing.rate.value = Math.max(wobbleHertz, 0.01);
		lead.swing.depth.setTargetAtTime(
			wobbleHertz > 0 ? WOBBLE_CENTS : 0,
			context.currentTime,
			0.05,
		);
	};

	const lowPass = (
		audio: AudioContext,
		frequency: number,
		peak: number,
	): BiquadFilterNode =>
		new BiquadFilterNode(audio, { type: "lowpass", frequency, Q: peak });

	const open = (): void => {
		if (context) {
			context.resume();
			return;
		}
		const audio = new AudioContext();
		const output = new GainNode(audio, { gain: LEVEL });
		output
			.connect(new DynamicsCompressorNode(audio))
			.connect(audio.destination);

		const first = lowPass(audio, 200, 1);
		const second = lowPass(audio, 200, 1);
		const sources = (
			[
				["sawtooth", 1, 0],
				["sawtooth", 1, 9],
				["square", 0.5, 0],
			] as const
		).map(([type, ratio, detune]) => {
			const oscillator = new OscillatorNode(audio, {
				type,
				frequency: BASE * ratio,
				detune,
			});
			const mix = new GainNode(audio, { gain: 0 });
			oscillator.connect(mix).connect(first);
			oscillator.start();
			return { param: oscillator.frequency, ratio, mix: mix.gain };
		});
		const swing = new OscillatorNode(audio, { type: "sine", frequency: 1 });
		const depth = new GainNode(audio, { gain: 0 });
		swing.connect(depth);
		depth.connect(first.detune);
		depth.connect(second.detune);
		swing.start();
		const grit = new WaveShaperNode(audio, { curve: softClip(2.5) });
		const gain = new GainNode(audio, { gain: 0 });
		const panner = new StereoPannerNode(audio, { pan: 0 });
		first
			.connect(second)
			.connect(grit)
			.connect(gain)
			.connect(panner)
			.connect(output);
		context = audio;
		master = output;
		lead = {
			pitches: sources,
			mixes: sources.map((source) => source.mix),
			cutoffs: [first.frequency, second.frequency],
			leans: [first.detune, second.detune],
			swing: { rate: swing.frequency, depth: depth.gain },
			peaks: [first.Q, second.Q],
			level: gain.gain,
			pan: panner.pan,
		};
		dress();
	};

	const pitch = (step: number, steps: number): number => {
		const span = OCTAVES * steps;
		const wrapped = ((step % (2 * span)) + 2 * span) % (2 * span);
		const folded = wrapped > span ? 2 * span - wrapped : wrapped;
		const degree = folded % steps;
		return (
			BASE * 2 ** ((folded - degree) / steps) * ratioOf(scale, degree, steps)
		);
	};

	// One note of the acid line, some seconds from now. An accent opens the
	// filter wider and hits harder.
	const squelch = (
		frequency: number,
		pan: number,
		accent: boolean,
		delay: number,
	): void => {
		if (!context || !lead) return;
		const from = context.currentTime + delay;
		const patch = PATCHES[character];
		const floor = frequency * patch.floor;
		const top = Math.min(
			frequency * (accent ? patch.accent : patch.open),
			9000,
		);
		const decay = patch.decay * (accent ? 1.6 : 1);
		for (const source of lead.pitches) {
			source.param.setTargetAtTime(frequency * source.ratio, from, patch.slide);
		}
		lead.pan.setTargetAtTime(pan, from, 0.02);
		for (const cutoff of lead.cutoffs) {
			cutoff.cancelScheduledValues(from);
			cutoff.setTargetAtTime(top, from, 0.004);
			cutoff.setTargetAtTime(floor, from + 0.02, decay);
		}
		lead.level.cancelScheduledValues(from);
		lead.level.setTargetAtTime(patch.level * (accent ? 1.4 : 1), from, 0.004);
		lead.level.setTargetAtTime(0, from + 0.03, decay * 1.6);
	};

	// A sub bass note, with the pitch brought down to the bottom octave
	// unless it is to be kept.
	const sub = (frequency: number, pan: number, keep: boolean): void => {
		if (!context || !master) return;
		const from = context.currentTime;
		const low = keep
			? frequency
			: frequency / 2 ** Math.floor(Math.log2(frequency / SUB_BASE));
		const saw = new OscillatorNode(context, {
			type: "sawtooth",
			frequency: low,
			detune: 6,
		});
		const square = new OscillatorNode(context, {
			type: "square",
			frequency: low / 2,
		});
		const under = new GainNode(context, { gain: 0.7 });
		const first = lowPass(context, low * 9, SUB_PEAK);
		const second = lowPass(context, low * 9, SUB_PEAK);
		const gain = new GainNode(context, { gain: 0 });
		const panner = new StereoPannerNode(context, { pan: pan * 0.3 });
		saw.connect(first);
		square.connect(under).connect(first);
		first.connect(second).connect(gain).connect(panner).connect(master);
		for (const cutoff of [first.frequency, second.frequency]) {
			cutoff.setTargetAtTime(low * 1.6, from + 0.01, 0.28);
		}
		gain.gain.setTargetAtTime(0.5, from, 0.006);
		gain.gain.setTargetAtTime(0, from + 0.25, 0.4);
		for (const oscillator of [saw, square]) {
			oscillator.start(from);
			oscillator.stop(from + 3);
		}
	};

	return {
		wake: () => {
			if (chosen) return enabled;
			chosen = true;
			enabled = true;
			open();
			return enabled;
		},
		toggle: () => {
			chosen = true;
			enabled = !enabled;
			if (enabled) open();
			if (!enabled) context?.suspend();
			return enabled;
		},
		tune: (next) => {
			scale = next;
		},
		now: () => (enabled && context ? context.currentTime : null),
		play: (step, steps, accent, delay) => {
			if (!enabled) return;
			squelch(pitch(step, steps), 0, accent, delay);
		},
		wobble: (hertz) => {
			wobbleHertz = hertz;
			dress();
		},
		tilt: (lean) => {
			if (!context || !lead) return;
			for (const cents of lead.leans) {
				cents.setTargetAtTime(lean * 1800, context.currentTime, 0.06);
			}
		},
		swap: () => {
			character = character === "sub" ? "acid" : "sub";
			dress();
			return character;
		},
		// The first note of each octave is accented.
		note: (step, steps, pan) => {
			if (!enabled || !context) return;
			if (context.currentTime - lastNote < GAP_SECONDS) return;
			lastNote = context.currentTime;
			squelch(pitch(step, steps), pan, step % steps === 0, 0);
		},
		ring: (step, steps) => {
			if (!enabled) return;
			sub(pitch(step, steps), 0, true);
		},
		// The sub under the note, and over it a run up the scale's nearest
		// steps to a third, a fifth and the octave.
		chord: (step, steps, pan) => {
			if (!enabled) return;
			const third = nearest(scale, steps, 5 / 4);
			const fifth = nearest(scale, steps, 3 / 2);
			sub(pitch(step, steps), pan, false);
			[0, third, fifth, steps].forEach((rise, order) => {
				squelch(pitch(step + rise, steps), pan, order === 3, order * 0.11);
			});
		},
	};
};
