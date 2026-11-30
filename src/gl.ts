export type Target = {
	framebuffer: WebGLFramebuffer;
	texture: WebGLTexture;
	width: number;
	height: number;
};

export type Program = {
	handle: WebGLProgram;
	uniform: (name: string) => WebGLUniformLocation | null;
};

const compileShader = (
	gl: WebGL2RenderingContext,
	kind: number,
	source: string,
): WebGLShader => {
	const shader = gl.createShader(kind);
	if (!shader) throw new Error("createShader failed");
	gl.shaderSource(shader, source);
	gl.compileShader(shader);
	if (gl.getShaderParameter(shader, gl.COMPILE_STATUS)) return shader;
	throw new Error(`shader compile failed: ${gl.getShaderInfoLog(shader)}`);
};

export const createProgram = (
	gl: WebGL2RenderingContext,
	vertexSource: string,
	fragmentSource: string,
): Program => {
	const handle = gl.createProgram();
	gl.attachShader(handle, compileShader(gl, gl.VERTEX_SHADER, vertexSource));
	gl.attachShader(
		handle,
		compileShader(gl, gl.FRAGMENT_SHADER, fragmentSource),
	);
	gl.linkProgram(handle);
	if (!gl.getProgramParameter(handle, gl.LINK_STATUS)) {
		throw new Error(`program link failed: ${gl.getProgramInfoLog(handle)}`);
	}
	const locations = new Map<string, WebGLUniformLocation | null>();
	const uniform = (name: string): WebGLUniformLocation | null => {
		const cached = locations.get(name);
		if (cached !== undefined) return cached;
		const location = gl.getUniformLocation(handle, name);
		locations.set(name, location);
		return location;
	};
	return { handle, uniform };
};

export type TargetFormat = {
	internalFormat: number;
	type: number;
};

export const createTarget = (
	gl: WebGL2RenderingContext,
	width: number,
	height: number,
	format: TargetFormat,
): Target => {
	const texture = gl.createTexture();
	gl.bindTexture(gl.TEXTURE_2D, texture);
	gl.texImage2D(
		gl.TEXTURE_2D,
		0,
		format.internalFormat,
		width,
		height,
		0,
		gl.RGBA,
		format.type,
		null,
	);
	gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
	gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
	gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
	gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
	const framebuffer = gl.createFramebuffer();
	gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
	gl.framebufferTexture2D(
		gl.FRAMEBUFFER,
		gl.COLOR_ATTACHMENT0,
		gl.TEXTURE_2D,
		texture,
		0,
	);
	gl.clearColor(0, 0, 0, 1);
	gl.clear(gl.COLOR_BUFFER_BIT);
	return { framebuffer, texture, width, height };
};

export const deleteTarget = (
	gl: WebGL2RenderingContext,
	target: Target,
): void => {
	gl.deleteFramebuffer(target.framebuffer);
	gl.deleteTexture(target.texture);
};
