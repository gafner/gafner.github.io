// Simulation: a handful of simple rules, each run in a box and left to get
// on with it. A scene is either a block of cells or a heap of beads; see
// scene.ts. The page turns the box, draws it, and plays the notes a run
// asks for.

import "../site";
import { requireElement, showFailure } from "../dom";
import { createProgram } from "../gl";
import { createRandom } from "../random";
import { createChime, SCALES, type Scale } from "../tessellation/chime";
import { viewOf } from "../tessellation/cloud";
import { PALETTES } from "../tessellation/palettes";
import type { Vec3 } from "../tessellation/plane";
import { VERTEX } from "../tessellation/shaders";
import { LOOP, MOST_BEADS, type Run, type Scene } from "./scene";
import { ant2d } from "./scenes/ant2d";
import { ant3d } from "./scenes/ant3d";
import { antStack } from "./scenes/antStack";
import { boids } from "./scenes/boids";
import { cloth } from "./scenes/cloth";
import { dla } from "./scenes/dla";
import { gravity } from "./scenes/gravity";
import { grayScott } from "./scenes/grayScott";
import { life2d } from "./scenes/life2d";
import { life3d } from "./scenes/life3d";
import { lifeStack } from "./scenes/lifeStack";
import { physarum } from "./scenes/physarum";
import { sandpile } from "./scenes/sandpile";
import { tree } from "./scenes/tree";
import { BEAD_FRAGMENT, BEAD_VERTEX, BLOCK, GROUND } from "./shaders";

const SCENES: Scene[] = [
	life2d,
	lifeStack,
	life3d,
	ant2d,
	antStack,
	ant3d,
	sandpile,
	dla,
	grayScott,
	physarum,
	tree,
	boids,
	gravity,
	cloth,
];

// How far off the eye circles, its lens, how far above the middle of the
// screen the box sits, and how fast it circles by itself.
const DISTANCE = 6;
// Beads rarely fill the box, so the eye stands nearer to them.
const BEAD_DISTANCE = 4.7;
// A flat board is looked at from above, near enough to fill the screen.
const FLAT_DISTANCE = 3.9;
const ABOVE: [number, number] = [0, Math.PI / 2];
const ASKEW: [number, number] = [0.6, 0.4];
const FOCAL = 1.5;
const LIFT = 0.12;
const ORBIT_SPEED = 0.09;
// Blocks cost far more per pixel than beads.
const BLOCK_PIXEL_RATIO = 1.5;
const DRAG_PIXELS = 4;
// The least time between two notes a run asks for.
const NOTE_GAP = 0.11;
// A run that is spent stays on show this long before the next begins.
const REST_SECONDS = 2.5;
// No run goes on longer than this; the next variation takes over.
const RUN_SECONDS = 70;
// A scene moves on by itself after this long with nobody touching it.
const IDLE_SECONDS = 75;

const pick = <Item>(list: readonly Item[], index: number): Item => {
	const item = list[index];
	if (item === undefined) throw new Error(`nothing at ${index}`);
	return item;
};

const start = (): void => {
	const canvas = requireElement<HTMLCanvasElement>("stage");
	const caption = requireElement("caption");
	const counterLabel = requireElement("counter");
	const nameLabel = requireElement("name");
	const formulaLabel = requireElement("formula");
	const liveLabel = requireElement("live");
	const soundButton = requireElement<HTMLButtonElement>("sound");
	const codeBlock = requireElement("code");
	const revealButton = requireElement("reveal");
	const gl = canvas.getContext("webgl2", { antialias: false });
	if (!gl) {
		showFailure("This piece needs WebGL2.");
		return;
	}
	const block = createProgram(gl, VERTEX, BLOCK);
	const ground = createProgram(gl, VERTEX, GROUND);
	const bead = createProgram(gl, BEAD_VERTEX, BEAD_FRAGMENT);
	const chime = createChime();

	// A triangle that covers the screen needs no data; the beads need two
	// lists, one entry to a bead.
	const plain = gl.createVertexArray();
	const heap = gl.createVertexArray();
	const spotBuffer = gl.createBuffer();
	const slotBuffer = gl.createBuffer();
	gl.bindVertexArray(heap);
	gl.bindBuffer(gl.ARRAY_BUFFER, spotBuffer);
	gl.bufferData(gl.ARRAY_BUFFER, MOST_BEADS * 16, gl.DYNAMIC_DRAW);
	gl.enableVertexAttribArray(0);
	gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 0, 0);
	gl.vertexAttribDivisor(0, 1);
	gl.bindBuffer(gl.ARRAY_BUFFER, slotBuffer);
	gl.bufferData(gl.ARRAY_BUFFER, MOST_BEADS * 4, gl.DYNAMIC_DRAW);
	gl.enableVertexAttribArray(1);
	gl.vertexAttribPointer(1, 1, gl.FLOAT, false, 0, 0);
	gl.vertexAttribDivisor(1, 1);
	gl.bindVertexArray(plain);
	gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
	// A texture's size is fixed when it is made, so a block of another size
	// gets a new one.
	const layCells = (size: number): WebGLTexture => {
		const made = gl.createTexture();
		gl.bindTexture(gl.TEXTURE_3D, made);
		gl.texStorage3D(gl.TEXTURE_3D, 1, gl.R8, size, size, size);
		for (const side of [
			gl.TEXTURE_WRAP_S,
			gl.TEXTURE_WRAP_T,
			gl.TEXTURE_WRAP_R,
		]) {
			gl.texParameteri(gl.TEXTURE_3D, side, gl.CLAMP_TO_EDGE);
		}
		return made;
	};

	const asked = Number.parseInt(window.location.hash.slice(1), 10);
	// Everything below is replaced on input or advanced every frame.
	let index = Number.isFinite(asked)
		? Math.min(Math.max(asked - 1, 0), SCENES.length - 1)
		: 0;
	let turn = 0;
	let run: Run | null = null;
	// The texture the block is sent to, and the size it was made for.
	let cells: WebGLTexture | null = null;
	let laidSize = 0;
	let lastStamp = 0;
	let startStamp = 0;
	let touchedStamp = 0;
	let spentStamp: number | null = null;
	let notedAt = 0;
	let shownLabel = "";
	let nightShown: boolean | null = null;
	let orbit: [number, number] = ASKEW;
	let scale: Scale = "equal";
	// The pointer, in CSS pixels from the corner of the canvas.
	let pointerAt: [number, number] | null = null;
	let pointerDown = false;
	let dragged = false;
	let pressedAt: [number, number] = [0, 0];

	const showSound = (enabled: boolean): void => {
		soundButton.textContent = enabled ? "sound: on" : "sound: off";
		soundButton.setAttribute("aria-pressed", String(enabled));
	};

	const begin = (): void => {
		const scene = pick(SCENES, index);
		run = scene.begin(createRandom(1009 * (index + 1) + 31 * turn), turn);
		startStamp = lastStamp;
		spentStamp = null;
	};

	const show = (next: number): void => {
		index = (next + SCENES.length) % SCENES.length;
		turn = 0;
		touchedStamp = lastStamp;
		window.history.replaceState(null, "", `#${index + 1}`);
		const scene = pick(SCENES, index);
		orbit = scene.flat ? ABOVE : ASKEW;
		counterLabel.textContent = `${index + 1} / ${SCENES.length}`;
		nameLabel.textContent = scene.name;
		formulaLabel.textContent = scene.formula;
		codeBlock.textContent = scene.code;
		caption.classList.remove("changing");
		begin();
	};

	const again = (): void => {
		turn += 1;
		begin();
	};

	// The words laid over the picture turn light on a dark ground.
	const showGround = (deep: Vec3): void => {
		const night = deep[0] + deep[1] + deep[2] < 1.2;
		if (night === nightShown) return;
		nightShown = night;
		document.body.style.color = night ? "#ebe6d8" : "";
	};

	const resize = (ratio: number): void => {
		const width = Math.round(canvas.clientWidth * ratio);
		const height = Math.round(canvas.clientHeight * ratio);
		if (canvas.width === width && canvas.height === height) return;
		canvas.width = width;
		canvas.height = height;
	};

	const panOf = (place: [number, number]): number =>
		Math.min(
			Math.max((2 * place[0]) / Math.max(canvas.clientWidth, 1) - 1, -1),
			1,
		) * 0.8;

	const draw = (stamp: number): void => {
		const elapsed = Math.min((stamp - lastStamp) / 1000, 0.1);
		lastStamp = stamp;
		if (stamp - touchedStamp > IDLE_SECONDS * 1000) show(index + 1);
		const scene = pick(SCENES, index);
		const live = run;
		if (!live) return;
		const seconds = Math.max((stamp - startStamp) / 1000, 0);
		if (!pointerDown && !scene.flat) {
			orbit = [orbit[0] + ORBIT_SPEED * elapsed, orbit[1]];
		}
		const distance = scene.flat
			? FLAT_DISTANCE
			: live.picture.kind === "beads"
				? BEAD_DISTANCE
				: DISTANCE;
		const view = viewOf(orbit[0], orbit[1], distance);
		const least = Math.max(
			Math.min(canvas.clientWidth, canvas.clientHeight),
			1,
		);
		const aim: [number, number] | null = pointerAt
			? [
					(pointerAt[0] - canvas.clientWidth / 2) / least,
					(canvas.clientHeight / 2 - pointerAt[1]) / least - LIFT,
				]
			: null;
		const length = aim ? Math.hypot(aim[0], aim[1], FOCAL) : 1;
		const ray: Vec3 | null = aim
			? [
					(aim[0] * view.right[0] +
						aim[1] * view.up[0] +
						FOCAL * view.forward[0]) /
						length,
					(aim[0] * view.right[1] +
						aim[1] * view.up[1] +
						FOCAL * view.forward[1]) /
						length,
					(aim[0] * view.right[2] +
						aim[1] * view.up[2] +
						FOCAL * view.forward[2]) /
						length,
				]
			: null;

		const notes = live.advance(elapsed, ray ? { eye: view.eye, ray } : null);
		const note = notes[0];
		if (note && stamp - notedAt > NOTE_GAP * 1000) {
			notedAt = stamp;
			chime.note(Math.max(Math.round(note.step), 0), scene.steps, note.pan);
		}
		if ((live.spent() || seconds > RUN_SECONDS) && spentStamp === null) {
			spentStamp = stamp;
		}
		if (spentStamp !== null && stamp - spentStamp > REST_SECONDS * 1000) {
			again();
		}

		const palette = pick(PALETTES, (index + turn) % PALETTES.length);
		const night =
			palette.ground[0] + palette.ground[1] + palette.ground[2] < 1.2;
		showGround(palette.ground);
		const picture = live.picture;
		resize(
			picture.kind === "block"
				? Math.min(window.devicePixelRatio, BLOCK_PIXEL_RATIO)
				: window.devicePixelRatio,
		);
		gl.viewport(0, 0, canvas.width, canvas.height);
		const common = (program: typeof block): void => {
			gl.useProgram(program.handle);
			gl.uniform2f(program.uniform("uResolution"), canvas.width, canvas.height);
			gl.uniform3fv(program.uniform("uEye"), view.eye);
			gl.uniform3fv(program.uniform("uRight"), view.right);
			gl.uniform3fv(program.uniform("uUp"), view.up);
			gl.uniform3fv(program.uniform("uForward"), view.forward);
			gl.uniform1f(program.uniform("uFocal"), FOCAL);
			gl.uniform1f(program.uniform("uLift"), LIFT);
			gl.uniform1f(program.uniform("uTime"), seconds);
			gl.uniform1f(program.uniform("uFog"), 0.16);
			gl.uniform3fv(program.uniform("uPaint"), palette.faces.flat());
			gl.uniform3fv(program.uniform("uDeep"), palette.ground);
			gl.uniform3fv(program.uniform("uLit"), night ? palette.dot : palette.ink);
		};
		if (picture.kind === "block") {
			const { size } = picture;
			const smoothing = picture.smooth ? gl.LINEAR : gl.NEAREST;
			if (size !== laidSize) {
				gl.deleteTexture(cells);
				cells = layCells(size);
				laidSize = size;
			}
			gl.bindTexture(gl.TEXTURE_3D, cells);
			gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MIN_FILTER, smoothing);
			gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MAG_FILTER, smoothing);
			gl.texSubImage3D(
				gl.TEXTURE_3D,
				0,
				0,
				0,
				0,
				size,
				size,
				size,
				gl.RED,
				gl.UNSIGNED_BYTE,
				picture.cells,
			);
			gl.disable(gl.DEPTH_TEST);
			common(block);
			gl.uniform1i(block.uniform("uCells"), 0);
			gl.uniform1f(block.uniform("uSize"), size);
			gl.uniform1f(block.uniform("uSmooth"), picture.smooth ? 1 : 0);
			gl.uniform1f(block.uniform("uLoop"), LOOP);
			gl.bindVertexArray(plain);
			gl.drawArrays(gl.TRIANGLES, 0, 3);
		}
		if (picture.kind === "beads") {
			gl.disable(gl.DEPTH_TEST);
			common(ground);
			gl.bindVertexArray(plain);
			gl.drawArrays(gl.TRIANGLES, 0, 3);
			gl.enable(gl.DEPTH_TEST);
			gl.clear(gl.DEPTH_BUFFER_BIT);
			common(bead);
			gl.uniform1f(bead.uniform("uNear"), distance - 1.8);
			gl.bindVertexArray(heap);
			gl.bindBuffer(gl.ARRAY_BUFFER, spotBuffer);
			gl.bufferSubData(gl.ARRAY_BUFFER, 0, picture.spots, 0, picture.count * 4);
			gl.bindBuffer(gl.ARRAY_BUFFER, slotBuffer);
			gl.bufferSubData(gl.ARRAY_BUFFER, 0, picture.slots, 0, picture.count);
			gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, picture.count);
		}

		const line = live.label();
		if (line !== shownLabel) {
			shownLabel = line;
			liveLabel.textContent = line;
		}
		window.requestAnimationFrame(draw);
	};

	const placeOf = (event: PointerEvent): [number, number] => {
		const box = canvas.getBoundingClientRect();
		return [event.clientX - box.left, event.clientY - box.top];
	};

	canvas.addEventListener("pointerdown", (event) => {
		canvas.setPointerCapture(event.pointerId);
		pointerDown = true;
		dragged = false;
		pressedAt = placeOf(event);
		pointerAt = pressedAt;
		touchedStamp = lastStamp;
		showSound(chime.wake());
	});
	canvas.addEventListener("pointermove", (event) => {
		const at = placeOf(event);
		const from = pointerAt;
		pointerAt = at;
		touchedStamp = lastStamp;
		if (!pointerDown || !from) return;
		if (Math.hypot(at[0] - pressedAt[0], at[1] - pressedAt[1]) > DRAG_PIXELS) {
			dragged = true;
		}
		orbit = [
			orbit[0] - (at[0] - from[0]) * 0.008,
			Math.min(Math.max(orbit[1] + (at[1] - from[1]) * 0.008, -1.4), 1.4),
		];
	});
	const release = (event: PointerEvent): void => {
		const wasClick = pointerDown && !dragged;
		pointerDown = false;
		if (event.pointerType !== "mouse") pointerAt = null;
		if (!wasClick || event.type !== "pointerup") return;
		run?.poke();
		const scene = pick(SCENES, index);
		chime.chord(turn % scene.steps, scene.steps, panOf(placeOf(event)));
	};
	canvas.addEventListener("pointerup", release);
	canvas.addEventListener("pointercancel", release);
	canvas.addEventListener("pointerleave", () => {
		if (!pointerDown) pointerAt = null;
	});

	soundButton.addEventListener("click", () => {
		showSound(chime.toggle());
		soundButton.blur();
	});
	revealButton.addEventListener("click", () => {
		codeBlock.hidden = !codeBlock.hidden;
		revealButton.textContent = codeBlock.hidden ? "show code" : "hide code";
		revealButton.setAttribute("aria-expanded", String(!codeBlock.hidden));
		revealButton.blur();
	});
	const scaleButton = requireElement("scale");
	scaleButton.addEventListener("click", () => {
		scale = pick(SCALES, (SCALES.indexOf(scale) + 1) % SCALES.length);
		chime.tune(scale);
		scaleButton.textContent = `scale: ${scale}`;
		scaleButton.blur();
	});
	const voiceButton = requireElement("voice");
	voiceButton.addEventListener("click", () => {
		voiceButton.textContent = `voice: ${chime.swap()}`;
		voiceButton.blur();
	});
	const againButton = requireElement("again");
	againButton.addEventListener("click", () => {
		touchedStamp = lastStamp;
		again();
		againButton.blur();
	});
	for (const [id, step] of [
		["back", -1],
		["onward", 1],
	] as const) {
		const button = requireElement(id);
		button.addEventListener("click", () => {
			show(index + step);
			button.blur();
		});
	}
	window.addEventListener("keydown", (event) => {
		if (event.metaKey || event.ctrlKey || event.altKey) return;
		if (event.key === "ArrowRight" || event.key === " ") show(index + 1);
		if (event.key === "ArrowLeft") show(index - 1);
		if (event.key === "r") again();
	});

	window.requestAnimationFrame((stamp) => {
		lastStamp = stamp;
		touchedStamp = stamp;
		show(index);
		window.requestAnimationFrame(draw);
	});
};

start();
