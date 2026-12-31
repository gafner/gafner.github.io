import "../site";
import { requireElement, showFailure } from "../dom";
import { createProgram } from "../gl";
import { createRandom } from "../random";
import { createTrails } from "../trails";
import type { Clock, Scene, SceneDefinition } from "./scene";
import { bfs } from "./scenes/bfs";
import { delaunay } from "./scenes/delaunay";
import { force } from "./scenes/force";
import { kruskal } from "./scenes/kruskal";
import { maze } from "./scenes/maze";
import { paths } from "./scenes/paths";
import { sorting } from "./scenes/sorting";
import { surfer } from "./scenes/surfer";
import {
	EDGE_FRAGMENT,
	EDGE_SEGMENTS,
	EDGE_VERTEX,
	NODE_FRAGMENT,
	NODE_VERTEX,
} from "./shaders";
import {
	EDGE_STRIDE,
	NODE_STRIDE,
	WORLD_HALF_HEIGHT,
	WORLD_HALF_WIDTH,
} from "./store";

const SCENES: readonly SceneDefinition[] = [
	bfs,
	maze,
	paths,
	kruskal,
	delaunay,
	force,
	surfer,
	sorting,
];

// How long a finished result stays on screen before the next scene.
const HOLD_SECONDS = 5;
// Cap on algorithm steps per frame, so a slow frame cannot snowball.
const MAX_STEPS_PER_FRAME = 600;
const CAPTION_FADE_MS = 900;
const FLOAT_BYTES = 4;
// The scenes are sparse next to 262k particles, so each element is brighter.
const GAIN = 7;
const FIT = 0.8;
// The picture sits a little above centre, clear of the caption.
const SHIFT_UP = 0.14;

const sceneAt = (index: number): SceneDefinition => {
	const definition = SCENES[index];
	if (!definition) throw new Error(`no scene at index ${index}`);
	return definition;
};

const wrapIndex = (index: number): number =>
	((index % SCENES.length) + SCENES.length) % SCENES.length;

const start = (): void => {
	const canvas = requireElement<HTMLCanvasElement>("stage");
	const caption = requireElement("caption");
	const counterLabel = requireElement("counter");
	const nameLabel = requireElement("name");
	const ruleLabel = requireElement("formula");
	const liveLabel = requireElement("live");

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

	const trails = createTrails(gl, canvas);
	const nodeProgram = createProgram(gl, NODE_VERTEX, NODE_FRAGMENT);
	const edgeProgram = createProgram(gl, EDGE_VERTEX, EDGE_FRAGMENT);
	const pointRange: Float32Array = gl.getParameter(gl.ALIASED_POINT_SIZE_RANGE);

	const nodeBuffer = gl.createBuffer();
	const nodeArray = gl.createVertexArray();
	gl.bindVertexArray(nodeArray);
	gl.bindBuffer(gl.ARRAY_BUFFER, nodeBuffer);
	const nodeBytes = NODE_STRIDE * FLOAT_BYTES;
	gl.enableVertexAttribArray(0);
	gl.vertexAttribPointer(0, 2, gl.FLOAT, false, nodeBytes, 0);
	gl.enableVertexAttribArray(1);
	gl.vertexAttribPointer(1, 1, gl.FLOAT, false, nodeBytes, 2 * FLOAT_BYTES);
	gl.enableVertexAttribArray(2);
	gl.vertexAttribPointer(2, 3, gl.FLOAT, false, nodeBytes, 3 * FLOAT_BYTES);

	// One quad per edge: four corners from gl_VertexID, one instance per edge.
	const edgeBuffer = gl.createBuffer();
	const edgeArray = gl.createVertexArray();
	gl.bindVertexArray(edgeArray);
	gl.bindBuffer(gl.ARRAY_BUFFER, edgeBuffer);
	const edgeBytes = EDGE_STRIDE * FLOAT_BYTES;
	gl.enableVertexAttribArray(0);
	gl.vertexAttribPointer(0, 4, gl.FLOAT, false, edgeBytes, 0);
	gl.vertexAttribDivisor(0, 1);
	gl.enableVertexAttribArray(1);
	gl.vertexAttribPointer(1, 4, gl.FLOAT, false, edgeBytes, 4 * FLOAT_BYTES);
	gl.vertexAttribDivisor(1, 1);

	// The full-screen passes in trails.ts draw from gl_VertexID alone.
	const plainArray = gl.createVertexArray();
	gl.bindVertexArray(plainArray);

	const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
	const requestedSlug = window.location.hash.slice(1);
	const requestedIndex = SCENES.findIndex(
		(definition) => definition.slug === requestedSlug,
	);

	// Animation state: replaced on every scene change or advanced every frame.
	let index = Math.max(requestedIndex, 0);
	let autoAdvance = requestedIndex < 0;
	let builds = 0;
	let clock: Clock = { now: 0 };
	let scene: Scene | null = null;
	let pendingSteps = 0;
	let finished = false;
	let heldSeconds = 0;
	let previousStamp = 0;
	let captionTimer = 0;
	let shownCounters = "";

	const build = (): void => {
		scene?.algorithm.return();
		builds += 1;
		clock = { now: 0 };
		// Seeded, so a scene is the same on every machine but differs between
		// one run and the next.
		scene = sceneAt(index).create(createRandom(index * 7919 + builds), clock);
		pendingSteps = 0;
		finished = false;
		heldSeconds = 0;
		gl.bindBuffer(gl.ARRAY_BUFFER, nodeBuffer);
		gl.bufferData(gl.ARRAY_BUFFER, scene.store.nodes, gl.DYNAMIC_DRAW);
		gl.bindBuffer(gl.ARRAY_BUFFER, edgeBuffer);
		gl.bufferData(gl.ARRAY_BUFFER, scene.store.edges, gl.DYNAMIC_DRAW);
	};

	const writeCaption = (): void => {
		const definition = sceneAt(index);
		const position = String(index + 1).padStart(2, "0");
		const total = String(SCENES.length).padStart(2, "0");
		counterLabel.textContent = `${position} / ${total}`;
		nameLabel.textContent = definition.name;
		ruleLabel.textContent = definition.rule;
		caption.classList.remove("changing");
	};

	const goTo = (target: number): void => {
		index = wrapIndex(target);
		window.history.replaceState(null, "", `#${sceneAt(index).slug}`);
		// The old picture is not cleared: its trail fades as the new one starts.
		build();
		caption.classList.add("changing");
		window.clearTimeout(captionTimer);
		captionTimer = window.setTimeout(writeCaption, CAPTION_FADE_MS);
	};

	const stepAlgorithm = (current: Scene, delta: number): void => {
		if (finished) {
			heldSeconds += delta;
			return;
		}
		// Whole steps only. The fraction carries over, so the result does not
		// depend on the frame rate, only how the steps are grouped.
		pendingSteps += delta * current.rate();
		const steps = Math.min(Math.floor(pendingSteps), MAX_STEPS_PER_FRAME);
		pendingSteps -= steps;
		for (let step = 0; step < steps && !finished; step += 1) {
			finished = current.algorithm.next().done === true;
		}
	};

	const draw = (current: Scene, intensity: number): void => {
		const store = current.store;
		const pixelScale = trails.pixelScale();
		const pixelsPerUnit =
			Math.min(
				canvas.width / (2 * WORLD_HALF_WIDTH),
				canvas.height / (2 * WORLD_HALF_HEIGHT),
			) * FIT;
		const scaleX = (2 * pixelsPerUnit) / canvas.width;
		const scaleY = (2 * pixelsPerUnit) / canvas.height;

		gl.enable(gl.BLEND);
		gl.blendFunc(gl.ONE, gl.ONE);

		gl.useProgram(edgeProgram.handle);
		gl.bindVertexArray(edgeArray);
		gl.bindBuffer(gl.ARRAY_BUFFER, edgeBuffer);
		gl.bufferSubData(
			gl.ARRAY_BUFFER,
			0,
			store.edges,
			0,
			store.edgeCount * EDGE_STRIDE,
		);
		gl.uniform2f(edgeProgram.uniform("uWorldToClip"), scaleX, scaleY);
		gl.uniform2f(edgeProgram.uniform("uShift"), 0, SHIFT_UP);
		gl.uniform2f(
			edgeProgram.uniform("uResolution"),
			canvas.width,
			canvas.height,
		);
		gl.uniform1f(edgeProgram.uniform("uPixelScale"), pixelScale);
		gl.uniform1f(edgeProgram.uniform("uTime"), clock.now);
		gl.uniform1f(edgeProgram.uniform("uIntensity"), intensity * GAIN);
		// Every line is drawn twice, the second pass fainter and a little off
		// the first, as a hand goes back over a line.
		const edgeVertices = 2 * (EDGE_SEGMENTS + 1);
		for (const pass of [0, 1]) {
			gl.uniform1f(edgeProgram.uniform("uPass"), pass);
			gl.drawArraysInstanced(
				gl.TRIANGLE_STRIP,
				0,
				edgeVertices,
				store.edgeCount,
			);
		}

		gl.useProgram(nodeProgram.handle);
		gl.bindVertexArray(nodeArray);
		gl.bindBuffer(gl.ARRAY_BUFFER, nodeBuffer);
		gl.bufferSubData(
			gl.ARRAY_BUFFER,
			0,
			store.nodes,
			0,
			store.nodeCount * NODE_STRIDE,
		);
		gl.uniform2f(nodeProgram.uniform("uWorldToClip"), scaleX, scaleY);
		gl.uniform2f(nodeProgram.uniform("uShift"), 0, SHIFT_UP);
		gl.uniform1f(nodeProgram.uniform("uPixelScale"), pixelScale);
		gl.uniform2f(
			nodeProgram.uniform("uPointRange"),
			pointRange[0] ?? 1,
			pointRange[1] ?? 64,
		);
		gl.uniform1f(nodeProgram.uniform("uTime"), clock.now);
		gl.uniform1f(nodeProgram.uniform("uIntensity"), intensity * GAIN);
		gl.drawArrays(gl.POINTS, 0, store.nodeCount);

		gl.disable(gl.BLEND);
		gl.bindVertexArray(plainArray);
	};

	const frame = (stamp: number): void => {
		window.requestAnimationFrame(frame);
		// Clamp so a background tab does not come back with one huge step.
		const elapsed = Math.min((stamp - previousStamp) / 1000, 0.1);
		previousStamp = stamp;
		const delta = elapsed * (reducedMotion.matches ? 0.3 : 1);

		// A scene that never finishes is left after its stay instead.
		const stay = sceneAt(index).stay ?? Number.POSITIVE_INFINITY;
		if ((finished && heldSeconds > HOLD_SECONDS) || clock.now > stay) {
			// A deep-linked scene stays put and replays on a fresh graph.
			goTo(autoAdvance ? index + 1 : index);
		}
		const current = scene;
		if (!current) return;

		clock.now += delta;
		stepAlgorithm(current, delta);
		current.animate?.();

		const counters = current.counters();
		if (counters !== shownCounters) {
			shownCounters = counters;
			liveLabel.textContent = counters;
		}

		trails.resize();
		trails.render(elapsed, sceneAt(index).trailSeconds, (intensity) => {
			draw(current, intensity);
		});
	};

	canvas.addEventListener("click", () => {
		autoAdvance = true;
		goTo(index + 1);
	});
	window.addEventListener("keydown", (event) => {
		if (event.key === "ArrowRight" || event.key === " ") goTo(index + 1);
		if (event.key === "ArrowLeft") goTo(index - 1);
	});

	build();
	writeCaption();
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
