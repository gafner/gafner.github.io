import "../site";
import { requireElement, showFailure } from "../dom";
import { createProgram } from "../gl";
import { viewOf } from "../tessellation/cloud";
import { PALETTES } from "../tessellation/palettes";
import { SCENES, type Scene } from "./scenes";
import { FRACTAL } from "./shaders";

// Famous fractals, each drawn afresh for every pixel of every frame, so a
// knob can be turned while the picture is looked at. A drag moves a flat
// picture or turns a solid one; the wheel goes in and out.

// One triangle that covers the screen.
const VERTEX = `#version 300 es
void main() {
	gl_Position = vec4(gl_VertexID == 1 ? 3.0 : -1.0, gl_VertexID == 2 ? 3.0 : -1.0, 0.0, 1.0);
}`;

// The picture sits a little high, clear of the label.
const LIFT = 0.13;
// Past this the numbers a pixel is worked out with run out of digits.
const LEAST_SPAN = 0.00004;
const MOST_SPAN = 12;
const SOLID_PIXEL_RATIO = 1.25;
const TURN_SPEED = 0.07;
// Left to play: how fast a flat scene sinks (the span shrinks by e in
// 1 / SINK seconds), how fast its middle closes on the aim, and how long a
// solid takes to come near and go back.
const SINK = 0.3;
const CLOSE = 0.8;
const BREATH_SECONDS = 40;
const NEAREST = 0.5;
const WHEEL = 0.005;

// Where a scene has been left: its knobs and the way it is looked at.
type Seat = {
	knobs: number[];
	centre: [number, number];
	span: number;
	yaw: number;
	pitch: number;
	distance: number;
	// Play: which way it is going, how long it has played, and the place
	// the visitor last dragged to, which play then sinks toward.
	inward: boolean;
	played: number;
	chosen: [number, number] | null;
};

const seatOf = (scene: Scene): Seat => ({
	knobs: scene.knobs.map((knob) => knob.start),
	centre: [scene.centre[0], scene.centre[1]],
	span: scene.span,
	yaw: 0.6,
	pitch: 0.35,
	distance: scene.distance,
	inward: true,
	played: 0,
	chosen: null,
});

const pick = <Kind>(list: readonly Kind[], index: number): Kind => {
	const found = list[((index % list.length) + list.length) % list.length];
	if (found === undefined) throw new Error("empty list");
	return found;
};

const start = (): void => {
	const canvas = requireElement<HTMLCanvasElement>("stage");
	const caption = requireElement("caption");
	const counter = requireElement("counter");
	const nameLabel = requireElement("name");
	const ruleLabel = requireElement("formula");
	const knobBox = requireElement("knobs");
	const gl = canvas.getContext("webgl2", { antialias: false, alpha: false });
	if (!gl) {
		showFailure(
			"This piece needs WebGL2, which this browser does not provide.",
		);
		return;
	}
	const program = createProgram(gl, VERTEX, FRACTAL);
	const seats = SCENES.map(seatOf);

	const asked = Number.parseInt(window.location.hash.slice(1), 10);
	// The scene shown, the palette worn, and the drag under way: all change
	// with what the visitor does.
	let index = asked >= 1 && asked <= SCENES.length ? asked - 1 : 0;
	let colours = 0;
	let held: { pointer: number; lastX: number; lastY: number } | null = null;
	let playing = true;

	const scene = (): Scene => pick(SCENES, index);
	const seat = (): Seat => pick(seats, index);
	const least = (): number =>
		Math.min(canvas.clientWidth, canvas.clientHeight) || 1;

	const reading = (value: number, step: number): string =>
		step >= 1 ? String(Math.round(value)) : value.toFixed(step >= 0.01 ? 2 : 3);

	const layKnobs = (): void => {
		knobBox.replaceChildren(
			...scene().knobs.map((knob, place) => {
				const row = document.createElement("label");
				const title = document.createElement("output");
				const input = document.createElement("input");
				const shown = document.createElement("output");
				const show = (): void => {
					const value = seat().knobs[place] ?? knob.start;
					shown.textContent =
						knob.names?.[Math.round(value)] ?? reading(value, knob.step);
				};
				title.textContent = knob.name;
				input.type = "range";
				input.min = String(knob.least);
				input.max = String(knob.most);
				input.step = String(knob.step);
				input.value = String(seat().knobs[place] ?? knob.start);
				input.addEventListener("input", () => {
					seat().knobs[place] = Number(input.value);
					show();
				});
				show();
				row.append(title, input, shown);
				return row;
			}),
		);
	};

	const show = (): void => {
		counter.textContent = `${String(index + 1).padStart(2, "0")} / ${String(SCENES.length).padStart(2, "0")}`;
		nameLabel.textContent = scene().name;
		ruleLabel.textContent = scene().rule;
		window.history.replaceState(null, "", `#${index + 1}`);
		layKnobs();
	};

	const move = (by: number): void => {
		index = (index + by + SCENES.length) % SCENES.length;
		show();
	};

	requireElement("back").addEventListener("click", () => move(-1));
	requireElement("onward").addEventListener("click", () => move(1));
	requireElement("again").addEventListener("click", () => {
		seats[index] = seatOf(scene());
		layKnobs();
	});
	requireElement("colours").addEventListener("click", () => {
		colours += 1;
	});
	const playButton = requireElement("play");
	const setPlaying = (wanted: boolean): void => {
		playing = wanted;
		playButton.textContent = `play: ${wanted ? "on" : "off"}`;
		playButton.setAttribute("aria-pressed", String(wanted));
	};
	playButton.addEventListener("click", () => setPlaying(!playing));
	window.addEventListener("keydown", (event) => {
		if (event.target instanceof HTMLInputElement) return;
		if (event.key === "ArrowRight") move(1);
		if (event.key === "ArrowLeft") move(-1);
	});
	window.addEventListener("hashchange", () => {
		const wanted = Number.parseInt(window.location.hash.slice(1), 10);
		if (!(wanted >= 1 && wanted <= SCENES.length) || wanted - 1 === index)
			return;
		index = wanted - 1;
		show();
	});

	canvas.addEventListener("pointerdown", (event) => {
		held = {
			pointer: event.pointerId,
			lastX: event.clientX,
			lastY: event.clientY,
		};
		canvas.setPointerCapture(event.pointerId);
	});
	canvas.addEventListener("pointermove", (event) => {
		if (!held || held.pointer !== event.pointerId) return;
		const movedX = event.clientX - held.lastX;
		const movedY = event.clientY - held.lastY;
		held.lastX = event.clientX;
		held.lastY = event.clientY;
		const here = seat();
		if (scene().solid) {
			here.yaw -= movedX * 0.006;
			here.pitch = Math.min(Math.max(here.pitch + movedY * 0.006, -1.4), 1.4);
			return;
		}
		here.centre[0] -= (movedX / least()) * here.span;
		here.centre[1] += (movedY / least()) * here.span;
		// Play goes on from wherever the picture is left.
		here.chosen = [here.centre[0], here.centre[1]];
	});
	const release = (event: PointerEvent): void => {
		if (held?.pointer === event.pointerId) held = null;
	};
	canvas.addEventListener("pointerup", release);
	canvas.addEventListener("pointercancel", release);
	canvas.addEventListener(
		"wheel",
		(event) => {
			event.preventDefault();
			// The wheel takes over from play.
			setPlaying(false);
			const here = seat();
			const scale = Math.exp(event.deltaY * WHEEL);
			if (scene().solid) {
				here.distance = Math.min(
					Math.max(here.distance * scale, scene().distance * 0.35),
					scene().distance * 2.5,
				);
				return;
			}
			const span = Math.min(Math.max(here.span * scale, LEAST_SPAN), MOST_SPAN);
			// The place under the pointer stays under the pointer.
			const box = canvas.getBoundingClientRect();
			const acrossX = (event.clientX - box.left - box.width / 2) / least();
			const acrossY =
				-(event.clientY - box.top - box.height / 2) / least() - LIFT;
			here.centre[0] += acrossX * (here.span - span);
			here.centre[1] += acrossY * (here.span - span);
			here.span = span;
		},
		{ passive: false },
	);

	const resize = (ratio: number): void => {
		const width = Math.round(canvas.clientWidth * ratio);
		const height = Math.round(canvas.clientHeight * ratio);
		if (canvas.width === width && canvas.height === height) return;
		canvas.width = width;
		canvas.height = height;
	};

	// One frame of play: a solid turns and comes near and goes back; a flat
	// scene sinks toward its aim, and at the bottom comes back out.
	const play = (here: Seat, elapsed: number): void => {
		here.played += elapsed;
		if (scene().solid) {
			const near =
				0.5 - 0.5 * Math.cos((here.played / BREATH_SECONDS) * 2 * Math.PI);
			here.yaw += elapsed * TURN_SPEED;
			here.distance = scene().distance * (1 - (1 - NEAREST) * near);
			return;
		}
		// It comes back out around the same place, so nothing jumps.
		const goal = here.chosen ?? scene().aim(here.knobs);
		const closing = 1 - Math.exp(-elapsed * CLOSE);
		here.centre[0] += (goal[0] - here.centre[0]) * closing;
		here.centre[1] += (goal[1] - here.centre[1]) * closing;
		here.span *= Math.exp(elapsed * (here.inward ? -SINK : SINK * 2.5));
		if (here.span <= scene().deepest) here.inward = false;
		if (here.span >= scene().span) here.inward = true;
	};

	// Changes every frame: the stamp of the frame before.
	let previousStamp = 0;

	const frame = (stamp: number): void => {
		window.requestAnimationFrame(frame);
		const elapsed = Math.min((stamp - previousStamp) / 1000, 0.1);
		previousStamp = stamp;
		const here = seat();
		if (playing && !held) play(here, elapsed);

		resize(
			scene().solid
				? Math.min(window.devicePixelRatio, SOLID_PIXEL_RATIO)
				: Math.min(window.devicePixelRatio, 2),
		);
		gl.viewport(0, 0, canvas.width, canvas.height);
		gl.useProgram(program.handle);
		const palette = pick(PALETTES, index + colours);
		const view = viewOf(here.yaw, here.pitch, here.distance);
		gl.uniform2f(program.uniform("uResolution"), canvas.width, canvas.height);
		gl.uniform1f(program.uniform("uTime"), stamp / 1000);
		gl.uniform1i(program.uniform("uScene"), index);
		gl.uniform3f(
			program.uniform("uKnob"),
			here.knobs[0] ?? 0,
			here.knobs[1] ?? 0,
			here.knobs[2] ?? 0,
		);
		gl.uniform2f(program.uniform("uCentre"), here.centre[0], here.centre[1]);
		gl.uniform1f(program.uniform("uSpan"), here.span);
		gl.uniform3fv(program.uniform("uEye"), view.eye);
		gl.uniform3fv(program.uniform("uRight"), view.right);
		gl.uniform3fv(program.uniform("uUp"), view.up);
		gl.uniform3fv(program.uniform("uForward"), view.forward);
		gl.uniform1f(program.uniform("uLift"), LIFT);
		gl.uniform3fv(program.uniform("uPaint"), palette.faces.flat());
		gl.uniform3fv(program.uniform("uInk"), palette.ink);
		gl.uniform3fv(program.uniform("uDeep"), palette.ground);
		gl.drawArrays(gl.TRIANGLES, 0, 3);
	};

	caption.classList.remove("changing");
	show();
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
