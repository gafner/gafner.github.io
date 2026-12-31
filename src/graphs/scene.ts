import type { Store } from "./store";

// Scene time in seconds, advanced by the page before the algorithm steps.
export type Clock = { now: number };

export type Scene = {
	store: Store;
	// The algorithm itself. Each `yield` is one step worth watching.
	algorithm: Generator<void, void, void>;
	// Steps per second right now. Read every frame, so pacing can follow
	// the algorithm (a wider frontier runs faster).
	rate: () => number;
	// Optional motion between steps, for things that travel.
	animate?: () => void;
	// Live figures, read from the algorithm's own state.
	counters: () => string;
};

export type SceneDefinition = {
	slug: string;
	name: string;
	rule: string;
	trailSeconds: number;
	// For a scene whose algorithm never finishes: seconds of scene time it is
	// given before the page moves on.
	stay?: number;
	create: (random: () => number, clock: Clock) => Scene;
};

export const pad = (value: number, width: number): string =>
	String(value).padStart(width, " ");
