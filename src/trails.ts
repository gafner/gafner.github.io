import {
	createProgram,
	createTarget,
	deleteTarget,
	type Program,
	type Target,
	type TargetFormat,
} from "./gl";

// The glow shared by every piece on the site: the scene is drawn additively
// into a half-float target on top of a dimmed copy of the previous frame, so
// anything that moves leaves a fading trail, then tone-mapped to the canvas.

const PIXEL_BUDGET = 2_500_000;

const SCREEN_VERTEX = `#version 300 es
precision highp float;

out vec2 vUv;

void main() {
  vec2 corner = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  vUv = corner;
  gl_Position = vec4(corner * 2.0 - 1.0, 0.0, 1.0);
}
`;

// Copies the previous frame, dimmed, so particles leave fading trails.
const FADE_FRAGMENT = `#version 300 es
precision highp float;
precision highp sampler2D;

uniform sampler2D uSource;
uniform float uDecay;
in vec2 vUv;
out vec4 outColor;

void main() {
  outColor = vec4(texture(uSource, vUv).rgb * uDecay, 1.0);
}
`;

// What accumulates is not light but pigment: the amount of each colour the
// marks absorb. The ground is unprimed canvas, and thin pigment only catches
// the raised grain of it, the way a crayon or a dry brush does.
const COMPOSITE_FRAGMENT = `#version 300 es
precision highp float;
precision highp sampler2D;

uniform sampler2D uSource;
in vec2 vUv;
out vec4 outColor;

float hash(vec2 point) {
  point = fract(point * vec2(123.34, 456.21));
  point += dot(point, point + 45.32);
  return fract(point.x * point.y);
}

float grain(vec2 point) {
  vec2 cell = floor(point);
  vec2 blend = fract(point);
  blend = blend * blend * (3.0 - 2.0 * blend);
  return mix(
    mix(hash(cell), hash(cell + vec2(1.0, 0.0)), blend.x),
    mix(hash(cell + vec2(0.0, 1.0)), hash(cell + vec2(1.0, 1.0)), blend.x),
    blend.y
  );
}

void main() {
  vec3 pigment = texture(uSource, vUv).rgb;
  vec2 pixel = gl_FragCoord.xy;
  float tooth = 0.65 * grain(pixel / 2.2) + 0.35 * grain(pixel / 8.0);
  float weave = grain(pixel / vec2(70.0, 5.0)) + grain(pixel / vec2(5.0, 70.0));
  vec3 ground = vec3(0.84, 0.79, 0.68) * (0.95 + 0.06 * tooth + 0.02 * weave);
  vec3 held = pigment * (0.5 + 1.0 * tooth);
  outColor = vec4(pow(ground * exp(-4.0 * held), vec3(1.0 / 2.2)), 1.0);
}
`;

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

export type Trails = {
	// Matches the drawing buffer to the canvas size. Call once per frame.
	resize: () => void;
	// Device pixels per CSS pixel actually in use, after the pixel budget.
	pixelScale: () => number;
	// Draws one frame. `drawScene` must draw additively and scale its light by
	// the intensity it is given.
	render: (
		elapsed: number,
		lifetime: number,
		drawScene: (intensity: number) => void,
	) => void;
};

export const createTrails = (
	gl: WebGL2RenderingContext,
	canvas: HTMLCanvasElement,
): Trails => {
	const format = pickTrailFormat(gl);
	const fade = createProgram(gl, SCREEN_VERTEX, FADE_FRAGMENT);
	const composite = createProgram(gl, SCREEN_VERTEX, COMPOSITE_FRAGMENT);
	// Reassigned on resize and swapped every frame.
	let targets: [Target, Target] | null = null;
	let scale = 1;

	const resize = (): void => {
		const cssWidth = canvas.clientWidth;
		const cssHeight = canvas.clientHeight;
		// Fill rate, not vertex count, is the cost here, so cap total pixels
		// instead of the device pixel ratio.
		scale = Math.min(
			window.devicePixelRatio,
			Math.sqrt(PIXEL_BUDGET / Math.max(cssWidth * cssHeight, 1)),
		);
		const width = Math.max(Math.round(cssWidth * scale), 1);
		const height = Math.max(Math.round(cssHeight * scale), 1);
		if (canvas.width === width && canvas.height === height) return;
		canvas.width = width;
		canvas.height = height;
		if (!format) return;
		if (targets) {
			deleteTarget(gl, targets[0]);
			deleteTarget(gl, targets[1]);
		}
		targets = [
			createTarget(gl, width, height, format),
			createTarget(gl, width, height, format),
		];
	};

	const drawScreen = (program: Program, source: WebGLTexture): void => {
		gl.activeTexture(gl.TEXTURE0);
		gl.bindTexture(gl.TEXTURE_2D, source);
		gl.uniform1i(program.uniform("uSource"), 0);
		gl.drawArrays(gl.TRIANGLES, 0, 3);
	};

	const render = (
		elapsed: number,
		lifetime: number,
		drawScene: (intensity: number) => void,
	): void => {
		gl.viewport(0, 0, canvas.width, canvas.height);
		if (!targets) {
			// No float targets: draw straight to the canvas, without trails.
			gl.bindFramebuffer(gl.FRAMEBUFFER, null);
			gl.clearColor(0.92, 0.9, 0.84, 1);
			gl.clear(gl.COLOR_BUFFER_BIT);
			drawScene(0.12);
			return;
		}
		// The decay is per second, not per frame, and the light added scales
		// with the frame time, so 60 Hz and 120 Hz displays look the same.
		const [previous, target] = targets;
		gl.bindFramebuffer(gl.FRAMEBUFFER, target.framebuffer);
		gl.useProgram(fade.handle);
		gl.uniform1f(fade.uniform("uDecay"), Math.exp(-elapsed / lifetime));
		drawScreen(fade, previous.texture);
		drawScene((0.2 * elapsed) / lifetime);

		gl.bindFramebuffer(gl.FRAMEBUFFER, null);
		gl.useProgram(composite.handle);
		drawScreen(composite, target.texture);
		targets = [target, previous];
	};

	return { resize, pixelScale: () => scale, render };
};
