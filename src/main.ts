import { createTrajectoryTexture } from "./attractors";
import {
	createProgram,
	createTarget,
	deleteTarget,
	type Target,
	type TargetFormat,
} from "./gl";
import { PATTERNS, type Pattern } from "./patterns";
import {
	COMPOSITE_FRAGMENT,
	FADE_FRAGMENT,
	PARTICLE_COUNT,
	PARTICLE_FRAGMENT,
	PARTICLE_VERTEX,
	SCREEN_VERTEX,
} from "./shaders";

const HOLD_SECONDS = 24;
const TRANSITION_SECONDS = 5;
const PIXEL_BUDGET = 2_500_000;
const DRAG_THRESHOLD = 5;
const ORBIT_SPEED = 0.06;
const CAPTION_FADE_MS = 900;

const requireElement = <Kind extends HTMLElement>(id: string): Kind => {
	const element = document.getElementById(id);
	if (!element) throw new Error(`missing element #${id}`);
	return element as Kind;
};

const patternAt = (index: number): Pattern => {
	const pattern = PATTERNS[index];
	if (!pattern) throw new Error(`no pattern at index ${index}`);
	return pattern;
};

const wrapIndex = (index: number): number =>
	((index % PATTERNS.length) + PATTERNS.length) % PATTERNS.length;

const lerp = (from: number, to: number, amount: number): number =>
	from + (to - from) * amount;

// Rendering to a float texture is an extension in WebGL2. Half float is all
// the trails need, and 8 bit targets cannot hold them: a dim value times the
// decay rounds back to itself and leaves a permanent ghost.
const pickTrailFormat = (gl: WebGL2RenderingContext): TargetFormat | null => {
	const supported =
		gl.getExtension("EXT_color_buffer_float") ??
		gl.getExtension("EXT_color_buffer_half_float");
	if (!supported) return null;
	const format = { internalFormat: gl.RGBA16F, type: gl.HALF_FLOAT };
	const probe = createTarget(gl, 4, 4, format);
	const complete =
		gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
	deleteTarget(gl, probe);
	return complete ? format : null;
};

const showFailure = (message: string): void => {
	const failure = document.createElement("div");
	failure.id = "failure";
	failure.textContent = message;
	document.body.append(failure);
};

const start = (): void => {
	const canvas = requireElement<HTMLCanvasElement>("stage");
	const caption = requireElement("caption");
	const counterLabel = requireElement("counter");
	const nameLabel = requireElement("name");
	const formulaLabel = requireElement("formula");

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

	const trailFormat = pickTrailFormat(gl);
	const particles = createProgram(gl, PARTICLE_VERTEX, PARTICLE_FRAGMENT);
	const fade = createProgram(gl, SCREEN_VERTEX, FADE_FRAGMENT);
	const composite = createProgram(gl, SCREEN_VERTEX, COMPOSITE_FRAGMENT);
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
	let pixelScale = 1;
	let trails: [Target, Target] | null = null;
	let captionTimer = 0;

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
		window.history.replaceState(null, "", `#${patternAt(nextIndex).slug}`);
		caption.classList.add("changing");
		window.clearTimeout(captionTimer);
		captionTimer = window.setTimeout(() => {
			writeCaption(nextIndex);
		}, CAPTION_FADE_MS);
	};

	const resize = (): void => {
		const cssWidth = canvas.clientWidth;
		const cssHeight = canvas.clientHeight;
		// Fill rate, not vertex count, is the cost here, so cap total pixels
		// instead of the device pixel ratio.
		pixelScale = Math.min(
			window.devicePixelRatio,
			Math.sqrt(PIXEL_BUDGET / Math.max(cssWidth * cssHeight, 1)),
		);
		const width = Math.max(Math.round(cssWidth * pixelScale), 1);
		const height = Math.max(Math.round(cssHeight * pixelScale), 1);
		if (canvas.width === width && canvas.height === height) return;
		canvas.width = width;
		canvas.height = height;
		if (!trailFormat) return;
		if (trails) {
			deleteTarget(gl, trails[0]);
			deleteTarget(gl, trails[1]);
		}
		trails = [
			createTarget(gl, width, height, trailFormat),
			createTarget(gl, width, height, trailFormat),
		];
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
			Math.max(1.7 * pixelScale, 1),
		);
		gl.uniform1f(particles.uniform("uIntensity"), intensity);
		gl.enable(gl.BLEND);
		gl.blendFunc(gl.ONE, gl.ONE);
		gl.drawArrays(gl.POINTS, 0, PARTICLE_COUNT);
		gl.disable(gl.BLEND);
	};

	const drawScreen = (program: typeof fade, source: WebGLTexture): void => {
		gl.activeTexture(gl.TEXTURE0);
		gl.bindTexture(gl.TEXTURE_2D, source);
		gl.uniform1i(program.uniform("uSource"), 0);
		gl.drawArrays(gl.TRIANGLES, 0, 3);
	};

	const frame = (stamp: number): void => {
		window.requestAnimationFrame(frame);
		// Clamp so a background tab does not come back with one huge step.
		const elapsed = Math.min((stamp - previousStamp) / 1000, 0.1);
		previousStamp = stamp;
		const delta = elapsed * (reducedMotion.matches ? 0.3 : 1);

		resize();
		currentTime += delta;
		nextTime += delta;
		heldSeconds += delta;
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

		gl.viewport(0, 0, canvas.width, canvas.height);

		if (!trails) {
			gl.bindFramebuffer(gl.FRAMEBUFFER, null);
			gl.clearColor(0.02, 0.02, 0.03, 1);
			gl.clear(gl.COLOR_BUFFER_BIT);
			drawParticles(0.12, pitch, distance);
			return;
		}

		// Trails live in screen space, so they are cut short while dragging,
		// otherwise the whole image smears. The decay is per second, not per
		// frame, and the light added scales with the frame time, so 60 Hz and
		// 120 Hz displays look the same.
		const lifetime = dragged && pointerDown ? 0.05 : trailSeconds;
		const [previous, target] = trails;
		gl.bindFramebuffer(gl.FRAMEBUFFER, target.framebuffer);
		gl.useProgram(fade.handle);
		gl.uniform1f(fade.uniform("uDecay"), Math.exp(-elapsed / lifetime));
		drawScreen(fade, previous.texture);
		drawParticles((0.2 * elapsed) / lifetime, pitch, distance);

		gl.bindFramebuffer(gl.FRAMEBUFFER, null);
		gl.useProgram(composite.handle);
		drawScreen(composite, target.texture);
		trails = [target, previous];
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
	});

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
