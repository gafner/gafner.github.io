import "./site";
import { createTrajectoryTexture } from "./attractors";
import { requireElement, showFailure } from "./dom";
import { createProgram } from "./gl";
import { PATTERNS, type Pattern } from "./patterns";
import { PARTICLE_COUNT, PARTICLE_FRAGMENT, PARTICLE_VERTEX } from "./shaders";
import { createSound } from "./sound";
import { createTrails } from "./trails";

const HOLD_SECONDS = 24;
const TRANSITION_SECONDS = 5;
const DRAG_THRESHOLD = 5;
const ORBIT_SPEED = 0.06;
const CAPTION_FADE_MS = 900;

const patternAt = (index: number): Pattern => {
	const pattern = PATTERNS[index];
	if (!pattern) throw new Error(`no pattern at index ${index}`);
	return pattern;
};

const wrapIndex = (index: number): number =>
	((index % PATTERNS.length) + PATTERNS.length) % PATTERNS.length;

const lerp = (from: number, to: number, amount: number): number =>
	from + (to - from) * amount;

const start = (): void => {
	const canvas = requireElement<HTMLCanvasElement>("stage");
	const caption = requireElement("caption");
	const counterLabel = requireElement("counter");
	const nameLabel = requireElement("name");
	const formulaLabel = requireElement("formula");
	const soundButton = requireElement<HTMLButtonElement>("sound");

	const gl = canvas.getContext("webgl2", {
		antialias: false,
		alpha: false,
		powerPreference: "high-performance",
	});
	if (!gl) {
		showFailure(
			"This piece needs WebGL2, which this browser does not provide.",
		);
		return;
	}

	const particles = createProgram(gl, PARTICLE_VERTEX, PARTICLE_FRAGMENT);
	const trails = createTrails(gl, canvas);
	const trajectories = createTrajectoryTexture(gl);
	// WebGL2 can draw from gl_VertexID alone, but still wants a bound VAO.
	gl.bindVertexArray(gl.createVertexArray());

	const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
	const requestedSlug = window.location.hash.slice(1);
	const requestedIndex = PATTERNS.findIndex(
		(pattern) => pattern.slug === requestedSlug,
	);

	// Everything below is the animation state. It changes every frame or on
	// input, which is why these are `let`.
	let currentIndex = Math.max(requestedIndex, 0);
	let nextIndex = currentIndex;
	let currentTime = 0;
	let nextTime = 0;
	let mix = 0;
	let transitioning = false;
	let heldSeconds = 0;
	let autoAdvance = requestedIndex < 0;
	let yaw = 0;
	let pitchOffset = 0;
	let pointerDown = false;
	let dragged = false;
	let pointerX = 0;
	let pointerY = 0;
	let previousStamp = 0;
	let captionTimer = 0;

	const sound = createSound(currentIndex);
	const toggleSound = (): void => {
		const enabled = sound.toggle();
		soundButton.textContent = enabled ? "sound: on" : "sound: off";
		soundButton.setAttribute("aria-pressed", String(enabled));
		// Keep focus off the button, so space still means "next pattern".
		soundButton.blur();
	};

	const writeCaption = (index: number): void => {
		const pattern = patternAt(index);
		const position = String(index + 1).padStart(2, "0");
		const total = String(PATTERNS.length).padStart(2, "0");
		counterLabel.textContent = `${position} / ${total}`;
		nameLabel.textContent = pattern.name;
		formulaLabel.textContent = pattern.formula;
		caption.classList.remove("changing");
	};

	const finishTransition = (): void => {
		if (!transitioning) return;
		currentIndex = nextIndex;
		currentTime = nextTime;
		mix = 0;
		transitioning = false;
	};

	const goTo = (index: number): void => {
		// A second press mid-transition snaps the first one to its end.
		finishTransition();
		nextIndex = wrapIndex(index);
		nextTime = 0;
		transitioning = true;
		heldSeconds = 0;
		sound.change(nextIndex);
		window.history.replaceState(null, "", `#${patternAt(nextIndex).slug}`);
		caption.classList.add("changing");
		window.clearTimeout(captionTimer);
		captionTimer = window.setTimeout(() => {
			writeCaption(nextIndex);
		}, CAPTION_FADE_MS);
	};

	const drawParticles = (
		intensity: number,
		pitch: number,
		distance: number,
	): void => {
		const current = patternAt(currentIndex);
		const next = patternAt(nextIndex);
		gl.useProgram(particles.handle);
		gl.activeTexture(gl.TEXTURE0);
		gl.bindTexture(gl.TEXTURE_2D, trajectories);
		gl.uniform1i(particles.uniform("uTrajectories"), 0);
		gl.uniform1i(particles.uniform("uPatternA"), currentIndex);
		gl.uniform1i(particles.uniform("uPatternB"), nextIndex);
		gl.uniform1f(particles.uniform("uTimeA"), currentTime);
		gl.uniform1f(particles.uniform("uTimeB"), nextTime);
		gl.uniform1f(particles.uniform("uMix"), mix);
		gl.uniform3fv(particles.uniform("uPaletteA"), current.palette);
		gl.uniform3fv(particles.uniform("uPaletteB"), next.palette);
		gl.uniform1f(particles.uniform("uGainA"), current.gain);
		gl.uniform1f(particles.uniform("uGainB"), next.gain);
		gl.uniform2f(particles.uniform("uOrbit"), yaw, pitch);
		gl.uniform1f(particles.uniform("uDistance"), distance);
		gl.uniform1f(particles.uniform("uAspect"), canvas.width / canvas.height);
		gl.uniform1f(
			particles.uniform("uPointSize"),
			Math.max(1.7 * trails.pixelScale(), 1),
		);
		gl.uniform1f(particles.uniform("uIntensity"), intensity);
		gl.enable(gl.BLEND);
		gl.blendFunc(gl.ONE, gl.ONE);
		gl.drawArrays(gl.POINTS, 0, PARTICLE_COUNT);
		gl.disable(gl.BLEND);
	};

	const frame = (stamp: number): void => {
		window.requestAnimationFrame(frame);
		// Clamp so a background tab does not come back with one huge step.
		const elapsed = Math.min((stamp - previousStamp) / 1000, 0.1);
		previousStamp = stamp;
		const delta = elapsed * (reducedMotion.matches ? 0.3 : 1);

		trails.resize();
		currentTime += delta;
		nextTime += delta;
		heldSeconds += delta;
		sound.tick(delta);
		if (!pointerDown) yaw += delta * ORBIT_SPEED;
		if (transitioning) mix = Math.min(mix + delta / TRANSITION_SECONDS, 1);
		if (mix >= 1) finishTransition();
		if (autoAdvance && !transitioning && heldSeconds > HOLD_SECONDS) {
			goTo(currentIndex + 1);
		}

		const current = patternAt(currentIndex);
		const next = patternAt(nextIndex);
		const blend = mix * mix * (3 - 2 * mix);
		const pitch = lerp(current.pitch, next.pitch, blend) + pitchOffset;
		const distance = lerp(current.distance, next.distance, blend);
		const trailSeconds = lerp(current.trailSeconds, next.trailSeconds, blend);

		// Trails live in screen space, so they are cut short while dragging,
		// otherwise the whole image smears.
		const lifetime = dragged && pointerDown ? 0.05 : trailSeconds;
		trails.render(elapsed, lifetime, (intensity) => {
			drawParticles(intensity, pitch, distance);
		});
	};

	canvas.addEventListener("pointerdown", (event) => {
		pointerDown = true;
		dragged = false;
		pointerX = event.clientX;
		pointerY = event.clientY;
		canvas.setPointerCapture(event.pointerId);
	});
	canvas.addEventListener("pointermove", (event) => {
		if (!pointerDown) return;
		const moveX = event.clientX - pointerX;
		const moveY = event.clientY - pointerY;
		if (!dragged && Math.hypot(moveX, moveY) < DRAG_THRESHOLD) return;
		dragged = true;
		pointerX = event.clientX;
		pointerY = event.clientY;
		yaw += moveX * 0.006;
		pitchOffset = Math.min(Math.max(pitchOffset + moveY * 0.006, -1.4), 1.4);
	});
	canvas.addEventListener("pointerup", () => {
		pointerDown = false;
		if (dragged) return;
		autoAdvance = true;
		goTo((transitioning ? nextIndex : currentIndex) + 1);
	});
	canvas.addEventListener("pointercancel", () => {
		pointerDown = false;
	});
	window.addEventListener("keydown", (event) => {
		const base = transitioning ? nextIndex : currentIndex;
		if (event.key === "ArrowRight" || event.key === " ") goTo(base + 1);
		if (event.key === "ArrowLeft") goTo(base - 1);
		if (event.key === "m") toggleSound();
	});
	soundButton.addEventListener("click", toggleSound);

	writeCaption(currentIndex);
	window.requestAnimationFrame((stamp) => {
		previousStamp = stamp;
		frame(stamp);
	});
};

try {
	start();
} catch (error) {
	showFailure(error instanceof Error ? error.message : String(error));
	throw error;
}
