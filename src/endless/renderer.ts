import { createProgram } from "../gl";
import {
	type Colour,
	GROUND,
	type Painting,
	SOLID,
	VERTEX_FLOATS,
} from "./paint";

// Draws a painting: the canvas ground, then every triangle in the order it
// was laid down, through a camera given as a centre and a scale.

const VERTEX = `#version 300 es
precision highp float;

uniform vec2 uCenter;
uniform vec2 uScale;
layout(location = 0) in vec2 aPosition;
layout(location = 1) in vec4 aPaint;
out vec4 vPaint;

void main() {
  vPaint = aPaint;
  gl_Position = vec4((aPosition - uCenter) * uScale, 0.0, 1.0);
}
`;

const FRAGMENT = `#version 300 es
precision highp float;

uniform float uTooth;
in vec4 vPaint;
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
  // The tooth of the canvas. Thin marks only catch the raised part of it.
  vec2 pixel = gl_FragCoord.xy;
  float tooth = 0.6 * grain(pixel / 2.4) + 0.4 * grain(pixel / 7.0);
  float weave = grain(pixel / vec2(60.0, 4.0)) + grain(pixel / vec2(4.0, 60.0));
  float rough = smoothstep(0.0, 0.22, tooth - (1.0 - vPaint.a));
  float held = mix(clamp(vPaint.a, 0.0, 1.0), rough, uTooth);
  float shade = mix(1.0, 0.93 + 0.07 * tooth + 0.02 * weave, uTooth);
  outColor = vec4(vPaint.rgb * shade, held);
}
`;

const FLOAT_BYTES = 4;

export type Renderer = {
	// Matches the drawing buffer to the canvas size. Call once per frame.
	resize: () => void;
	// `reach` is the distance from the centre to the top of the screen.
	draw: (
		painting: Painting,
		centerX: number,
		centerY: number,
		reach: number,
	) => void;
};

// `tooth` is how much the grain of the canvas shows: 1 for a painting, 0 for
// flat print, where cover is plain opacity.
export const createRenderer = (
	gl: WebGL2RenderingContext,
	canvas: HTMLCanvasElement,
	painting: Painting,
	ground: Colour = GROUND,
	tooth = 1,
): Renderer => {
	const program = createProgram(gl, VERTEX, FRAGMENT);
	const stride = VERTEX_FLOATS * FLOAT_BYTES;

	const bindLayout = (): void => {
		gl.enableVertexAttribArray(0);
		gl.vertexAttribPointer(0, 2, gl.FLOAT, false, stride, 0);
		gl.enableVertexAttribArray(1);
		gl.vertexAttribPointer(1, 4, gl.FLOAT, false, stride, 2 * FLOAT_BYTES);
	};

	const groundArray = gl.createVertexArray();
	gl.bindVertexArray(groundArray);
	gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
	gl.bufferData(
		gl.ARRAY_BUFFER,
		new Float32Array(
			[
				[-1, -1],
				[1, -1],
				[1, 1],
				[-1, -1],
				[1, 1],
				[-1, 1],
			].flatMap(([cornerX, cornerY]) => [
				cornerX ?? 0,
				cornerY ?? 0,
				...ground,
				SOLID,
			]),
		),
		gl.STATIC_DRAW,
	);
	bindLayout();

	const paintArray = gl.createVertexArray();
	const paintBuffer = gl.createBuffer();
	gl.bindVertexArray(paintArray);
	gl.bindBuffer(gl.ARRAY_BUFFER, paintBuffer);
	gl.bufferData(gl.ARRAY_BUFFER, painting.vertices.byteLength, gl.DYNAMIC_DRAW);
	bindLayout();

	const resize = (): void => {
		const scale = Math.min(window.devicePixelRatio, 2);
		const width = Math.max(Math.round(canvas.clientWidth * scale), 1);
		const height = Math.max(Math.round(canvas.clientHeight * scale), 1);
		if (canvas.width === width && canvas.height === height) return;
		canvas.width = width;
		canvas.height = height;
	};

	const draw = (
		current: Painting,
		centerX: number,
		centerY: number,
		reach: number,
	): void => {
		gl.viewport(0, 0, canvas.width, canvas.height);
		gl.useProgram(program.handle);
		gl.enable(gl.BLEND);
		gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);

		gl.uniform1f(program.uniform("uTooth"), tooth);
		gl.bindVertexArray(groundArray);
		gl.uniform2f(program.uniform("uCenter"), 0, 0);
		gl.uniform2f(program.uniform("uScale"), 1, 1);
		gl.drawArrays(gl.TRIANGLES, 0, 6);

		gl.bindVertexArray(paintArray);
		gl.bindBuffer(gl.ARRAY_BUFFER, paintBuffer);
		// Only what was painted since the last frame is sent.
		const from = Math.min(current.sent, current.used);
		gl.bufferSubData(
			gl.ARRAY_BUFFER,
			from * FLOAT_BYTES,
			current.vertices,
			from,
			current.used - from,
		);
		current.sent = current.used;
		gl.uniform2f(program.uniform("uCenter"), centerX, centerY);
		gl.uniform2f(
			program.uniform("uScale"),
			canvas.height / canvas.width / reach,
			1 / reach,
		);
		gl.drawArrays(gl.TRIANGLES, 0, current.used / VERTEX_FLOATS);
	};

	return { resize, draw };
};
