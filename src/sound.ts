// The patterns as sound. Each pattern has a voice built from the same numbers
// that draw it, and driven by the same pattern time, so what is heard is what
// is seen: a pendulum sounds when it reaches the end of its swing, a plate
// mode sounds at its own frequency. Sound starts off, because a browser only
// allows audio after a gesture.

import {
	lorenz,
	rk4Step,
	type System,
	TRAJECTORY_STEPS,
	thomas,
} from "./attractors";
import { createRandom } from "./random";

const TAU = 2 * Math.PI;
const MASTER_LEVEL = 0.6;
const CROSSFADE_SECONDS = 5;
const TOGGLE_SECONDS = 0.6;
// Time constant for values that follow the animation frame by frame.
const GLIDE_SECONDS = 0.03;

type Rack = {
	context: AudioContext;
	output: AudioNode;
	sources: AudioScheduledSourceNode[];
};

type Tone = { frequency: AudioParam; level: AudioParam; pan: AudioParam };

// A voice is advanced once per frame, from the previous pattern time to the
// current one, so it can sound every event that fell inside the frame.
type Voice = { update: (previous: number, time: number) => void };
type VoiceFactory = (rack: Rack) => Voice;

const addTone = (
	rack: Rack,
	type: OscillatorType,
	frequency: number,
	level: number,
	pan: number,
): Tone => {
	const oscillator = new OscillatorNode(rack.context, { type, frequency });
	const gain = new GainNode(rack.context, { gain: level });
	const panner = new StereoPannerNode(rack.context, { pan });
	oscillator.connect(gain).connect(panner).connect(rack.output);
	oscillator.start();
	rack.sources.push(oscillator);
	return {
		frequency: oscillator.frequency,
		level: gain.gain,
		pan: panner.pan,
	};
};

const glide = (rack: Rack, param: AudioParam, value: number): void => {
	param.setTargetAtTime(value, rack.context.currentTime, GLIDE_SECONDS);
};

const pluck = (
	rack: Rack,
	level: AudioParam,
	peak: number,
	decay: number,
): void => {
	const now = rack.context.currentTime;
	level.cancelScheduledValues(now);
	level.setTargetAtTime(peak, now, 0.003);
	level.setTargetAtTime(0, now + 0.015, decay);
};

const smoothstep = (low: number, high: number, value: number): number => {
	const amount = Math.min(Math.max((value - low) / (high - low), 0), 1);
	return amount * amount * (3 - 2 * amount);
};

// The three axes swing in the ratio 2 : 3 : 5, which as pitches is a fifth
// and a major sixth above it. The fibers of the ribbon are detuned by 1.2%,
// which is heard as a slow beat on each note.
const harmonograph: VoiceFactory = (rack) => {
	const base = 55;
	const spread = 1.012;
	const first = addTone(rack, "sine", 2 * base, 0.15, 0);
	const second = addTone(rack, "sine", 3 * base, 0.11, 0);
	const third = addTone(rack, "sine", 5 * base, 0.07, 0);
	addTone(rack, "sine", 2 * base * spread, 0.08, -0.6);
	addTone(rack, "sine", (3 * base) / spread, 0.07, 0.6);
	return {
		update: (_previous, time) => {
			const detune = 1 + 0.003 * Math.sin(0.07 * time);
			glide(rack, first.frequency, 2 * base * detune);
			glide(rack, second.frequency, (3 * base) / detune);
			glide(rack, third.frequency, 5 * base * detune);
		},
	};
};

// One trajectory, integrated at the speed the particles flow along theirs.
// Each coordinate bends the pitch of one tone by up to an octave either way.
const attractor =
	(
		system: System,
		period: number,
		base: number,
		type: OscillatorType,
	): VoiceFactory =>
	(rack) => {
		const rate =
			((TRAJECTORY_STEPS - 2) * system.stepSize * system.stride) / period;
		const tones = [-0.6, 0, 0.6].map((pan) =>
			addTone(rack, type, base, 0.16, pan),
		);
		let point = system.start;
		let owed = 0;
		return {
			update: (previous, time) => {
				owed += (time - previous) * rate;
				const steps = Math.floor(owed / system.stepSize);
				owed -= steps * system.stepSize;
				for (let step = 0; step < steps; step += 1) {
					point = rk4Step(system, point);
				}
				tones.forEach((tone, axis) => {
					const offset = (point[axis] ?? 0) - (system.center[axis] ?? 0);
					glide(rack, tone.frequency, base * 2 ** (offset * system.scale));
				});
			},
		};
	};

// One tone per torus. A point on each base circle tumbles with the picture:
// its height bends the pitch and its sideways position moves the tone.
const hopf: VoiceFactory = (rack) => {
	const base = 110;
	const circles = [
		{ polar: 0.6, ratio: 1 },
		{ polar: 1.3, ratio: 1.5 },
		{ polar: 2.2, ratio: 2 },
	].map((circle) => ({
		...circle,
		tone: addTone(rack, "sine", base * circle.ratio, 0.16, 0),
	}));
	return {
		update: (_previous, time) => {
			const tumble = 0.17 * time;
			for (const circle of circles) {
				const height = Math.cos(circle.polar) * Math.cos(tumble);
				const side = -Math.cos(circle.polar) * Math.sin(tumble);
				glide(
					rack,
					circle.tone.frequency,
					base * circle.ratio * 2 ** (0.5 * height),
				);
				glide(rack, circle.tone.pan, 0.8 * side);
			}
		},
	};
};

// Eight seeds a second. Seed n sits at n golden angles around the head; the
// same angle picks its pitch within two octaves and its place left to right.
const phyllotaxis: VoiceFactory = (rack) => {
	const perSecond = 8;
	const pool = Array.from({ length: 8 }, () =>
		addTone(rack, "sine", 220, 0, 0),
	);
	return {
		update: (previous, time) => {
			const from = Math.floor(previous * perSecond);
			const to = Math.min(Math.floor(time * perSecond), from + pool.length);
			for (let seed = from + 1; seed <= to; seed += 1) {
				const tone = pool[seed % pool.length];
				if (!tone) continue;
				const turns = (seed * 0.381966) % 1;
				const now = rack.context.currentTime;
				tone.frequency.setValueAtTime(220 * 2 ** (2 * turns), now);
				tone.pan.setValueAtTime(0.8 * Math.cos(TAU * turns), now);
				pluck(rack, tone.level, 0.22, 0.16);
			}
		},
	};
};

// Each pendulum sounds once per swing, at the end nearest the viewer. Pitch
// is inverse to cord length, so the short fast pendulums are the high notes.
// All 32 strike together at the start and again every 60 seconds.
const pendulumWave: VoiceFactory = (rack) => {
	const pendulums = Array.from({ length: 32 }, (_unused, index) => {
		const swings = 40 + index;
		const frequency = 180 * (swings / 40) ** 2;
		return {
			swings,
			tone: addTone(rack, "sine", frequency, 0, (index / 31) * 1.6 - 0.8),
		};
	});
	return {
		update: (previous, time) => {
			for (const pendulum of pendulums) {
				const before = Math.floor((pendulum.swings * previous) / 60);
				const after = Math.floor((pendulum.swings * time) / 60);
				if (after > before) pluck(rack, pendulum.tone.level, 0.14, 0.11);
			}
		},
	};
};

const PLATE_MODES: readonly (readonly [number, number])[] = [
	[1, 2],
	[2, 3],
	[1, 4],
	[3, 4],
	[2, 5],
	[3, 5],
];
const PLATE_HOLD = 5;

// A square plate in mode (n, m) rings at a frequency proportional to
// n^2 + m^2. Two tones trade places as one mode gives way to the next, and
// the sand hisses while it is on the move.
const chladni: VoiceFactory = (rack) => {
	const modeFrequency = (step: number): number => {
		const [first, second] = PLATE_MODES[step % PLATE_MODES.length] ?? [1, 2];
		return 30 * (first * first + second * second);
	};
	const tones = [0, 1].map((step) =>
		addTone(rack, "sine", modeFrequency(step), 0, 0),
	);

	const random = createRandom(1);
	const rate = rack.context.sampleRate;
	const buffer = new AudioBuffer({ length: rate, sampleRate: rate });
	const samples = buffer.getChannelData(0);
	for (let sample = 0; sample < samples.length; sample += 1) {
		samples[sample] = random() * 2 - 1;
	}
	const noise = new AudioBufferSourceNode(rack.context, { buffer, loop: true });
	const band = new BiquadFilterNode(rack.context, {
		type: "bandpass",
		frequency: 3500,
		Q: 0.8,
	});
	const hiss = new GainNode(rack.context, { gain: 0 });
	noise.connect(band).connect(hiss).connect(rack.output);
	noise.start();
	rack.sources.push(noise);

	return {
		update: (_previous, time) => {
			const step = Math.floor(time / PLATE_HOLD);
			const blend = smoothstep(0.55, 1, (time / PLATE_HOLD) % 1);
			// The tone with the parity of this step holds the current mode; the
			// other is silent until the blend, so it can be retuned unheard.
			const current = tones[step % 2];
			const next = tones[(step + 1) % 2];
			if (!current || !next) return;
			if (blend === 0) {
				next.frequency.setValueAtTime(
					modeFrequency(step + 1),
					rack.context.currentTime,
				);
			}
			glide(rack, current.level, 0.2 * (1 - blend));
			glide(rack, next.level, 0.2 * blend);
			glide(rack, hiss.gain, 0.2 * blend * (1 - blend));
		},
	};
};

// Seven rings of the disc. Pitch is the orbital rate, r^(-3/2), so the inner
// rings are the high notes. Each ring swells as one of the three arms passes,
// and the swells drift apart as the bar winds up.
const kepler: VoiceFactory = (rack) => {
	const rings = Array.from({ length: 7 }, (_unused, index) => {
		const radius = 0.16 * (1 / 0.16) ** (index / 6);
		const speed = radius ** -1.5;
		return {
			radius,
			speed,
			peak: 0.22 * Math.sqrt(radius),
			tone: addTone(rack, "sine", 82 * speed, 0, 0),
		};
	});
	return {
		update: (_previous, time) => {
			for (const ring of rings) {
				const angle = (time + 2) * 0.1 * ring.speed;
				glide(
					rack,
					ring.tone.level,
					ring.peak * (0.5 + 0.5 * Math.cos(3 * angle)),
				);
				glide(rack, ring.tone.pan, 0.8 * ring.radius * Math.cos(angle));
			}
		},
	};
};

// Same order as PATTERNS in patterns.ts.
const VOICES: readonly VoiceFactory[] = [
	harmonograph,
	attractor(lorenz, 22, 165, "triangle"),
	hopf,
	phyllotaxis,
	pendulumWave,
	chladni,
	attractor(thomas, 30, 196, "sine"),
	kepler,
];

type Playing = { rack: Rack; fader: GainNode; voice: Voice; time: number };

export type Sound = {
	// Turns sound on or off and returns the new state.
	toggle: () => boolean;
	// Crossfades to another pattern, whose time starts again from zero.
	change: (index: number) => void;
	// Advances every sounding voice by one frame of pattern time.
	tick: (delta: number) => void;
};

export const createSound = (startIndex: number): Sound => {
	// Replaced on input or advanced every frame.
	let context: AudioContext | null = null;
	let master: GainNode | null = null;
	let playing: Playing[] = [];
	let index = startIndex;
	let time = 0;
	let enabled = false;

	const fadeIn = (seconds: number): void => {
		const factory = VOICES[index];
		if (!context || !master || !factory) return;
		const fader = new GainNode(context, { gain: 0 });
		fader.connect(master);
		fader.gain.setTargetAtTime(1, context.currentTime, seconds / 4);
		const rack: Rack = { context, output: fader, sources: [] };
		playing.push({ rack, fader, voice: factory(rack), time });
	};

	const fadeOutAll = (seconds: number): void => {
		if (!context) return;
		// A copy: the voice that fades in next is pushed onto `playing`.
		const retired = [...playing];
		for (const entry of retired) {
			entry.fader.gain.cancelScheduledValues(context.currentTime);
			entry.fader.gain.setTargetAtTime(0, context.currentTime, seconds / 4);
		}
		// A retired voice keeps being advanced until it is silent.
		window.setTimeout(
			() => {
				// Turning sound off mid-crossfade retires the same voice twice.
				const silent = retired.filter((entry) => playing.includes(entry));
				playing = playing.filter((entry) => !silent.includes(entry));
				for (const entry of silent) {
					for (const source of entry.rack.sources) source.stop();
					entry.fader.disconnect();
				}
			},
			seconds * 1000 + 200,
		);
	};

	const open = (): void => {
		if (context) return;
		context = new AudioContext();
		master = new GainNode(context, { gain: MASTER_LEVEL });
		master
			.connect(new DynamicsCompressorNode(context))
			.connect(context.destination);
	};

	document.addEventListener("visibilitychange", () => {
		if (!context || !enabled) return;
		if (document.hidden) {
			context.suspend();
			return;
		}
		context.resume();
	});

	return {
		toggle: () => {
			enabled = !enabled;
			if (!enabled) {
				fadeOutAll(TOGGLE_SECONDS);
				return enabled;
			}
			open();
			context?.resume();
			fadeIn(TOGGLE_SECONDS);
			return enabled;
		},
		change: (next) => {
			index = next;
			time = 0;
			if (!enabled) return;
			fadeOutAll(CROSSFADE_SECONDS);
			fadeIn(CROSSFADE_SECONDS);
		},
		tick: (delta) => {
			time += delta;
			for (const entry of playing) {
				const previous = entry.time;
				entry.time += delta;
				entry.voice.update(previous, entry.time);
			}
		},
	};
};
