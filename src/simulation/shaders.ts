// How the two kinds of picture are drawn. See scene.ts for what they hold.

const AGED = `
float speck(vec2 seed) {
	return fract(sin(dot(seed, vec2(12.9898, 78.233))) * 43758.5453);
}

// The look of old film: darker corners and a grain that changes two dozen
// times a second.
vec4 aged(vec3 paint) {
	vec2 at = (gl_FragCoord.xy - 0.5 * uResolution) / min(uResolution.x, uResolution.y);
	float grain = speck(gl_FragCoord.xy + 37.0 * floor(uTime * 24.0)) - 0.5;
	paint *= mix(1.0, 0.65, smoothstep(0.35, 0.95, length(at)));
	return vec4(paint + 0.07 * grain, 1.0);
}

vec3 shade(float slot) {
	float base = floor(slot);
	float part = smoothstep(0.25, 0.75, slot - base);
	return mix(uPaint[int(mod(base, 3.0))], uPaint[int(mod(base + 1.0, 3.0))], part);
}
`;

// A block of cells, drawn per pixel: a ray from the eye steps from cell to
// cell through the block until it meets one that is not empty. A smooth
// block is walked in short even steps until the density passes half way.
export const BLOCK = `#version 300 es
precision highp float;
precision highp sampler3D;
uniform vec2 uResolution;
uniform vec3 uEye;
uniform vec3 uRight;
uniform vec3 uUp;
uniform vec3 uForward;
uniform float uFocal;
uniform float uLift;
uniform float uTime;
uniform sampler3D uCells;
uniform float uSize;
uniform float uSmooth;
uniform float uLoop;
uniform float uFog;
uniform vec3 uPaint[3];
uniform vec3 uDeep;
uniform vec3 uLit;
out vec4 colour;
${AGED}
float density(vec3 place) {
	return texture(uCells, place.xzy * 0.5 + 0.5).r;
}

vec3 finished(vec3 paint, vec3 slope, vec3 ray, float depth) {
	float bright = clamp(dot(slope, normalize(vec3(0.35, 0.8, 0.5))), 0.0, 1.0);
	float facing = clamp(-dot(slope, ray), 0.0, 1.0);
	paint = paint * (0.38 + 0.42 * bright + 0.2 * facing) + 0.18 * pow(facing, 16.0);
	return mix(paint, uDeep, 1.0 - exp(-uFog * depth));
}

void main() {
	vec2 at = (gl_FragCoord.xy - 0.5 * uResolution) / min(uResolution.x, uResolution.y);
	vec3 ray = normalize(at.x * uRight + (at.y - uLift) * uUp + uFocal * uForward);
	// A ray dead along an axis would divide by nothing below.
	ray = mix(ray, vec3(1e-5), lessThan(abs(ray), vec3(1e-5)));
	// Where the ray enters and leaves the box.
	vec3 near = (-sign(ray) - uEye) / ray;
	vec3 far = (sign(ray) - uEye) / ray;
	float enter = max(max(near.x, near.y), max(near.z, 0.0));
	float leave = min(far.x, min(far.y, far.z));
	if (enter >= leave) {
		colour = aged(uDeep);
		return;
	}

	if (uSmooth > 0.5) {
		float stride = 2.0 / uSize * 0.7;
		float travelled = enter + stride * speck(gl_FragCoord.xy);
		float before = 0.0;
		bool struck = false;
		for (int count = 0; count < 400; count++) {
			if (travelled > leave) break;
			float here = density(uEye + travelled * ray);
			if (here > 0.5) {
				travelled -= stride * (here - 0.5) / max(here - before, 0.001);
				struck = true;
				break;
			}
			before = here;
			travelled += stride;
		}
		if (!struck) {
			colour = aged(uDeep);
			return;
		}
		vec3 place = uEye + travelled * ray;
		vec2 nudge = vec2(1.5 / uSize, 0.0);
		vec3 slope = -normalize(vec3(
			density(place + nudge.xyy) - density(place - nudge.xyy),
			density(place + nudge.yxy) - density(place - nudge.yxy),
			density(place + nudge.yyx) - density(place - nudge.yyx)) + 1e-6);
		vec3 paint = shade(length(place) * 2.2 - uTime * 0.12);
		colour = aged(finished(paint, slope, ray, travelled - enter));
		return;
	}

	// The same walk in the order the bytes are stored in: x, z, y.
	vec3 from = (uEye + (enter + 1e-4) * ray).xzy * 0.5 * uSize + 0.5 * uSize;
	vec3 along = ray.xzy;
	ivec3 cell = ivec3(clamp(floor(from), 0.0, uSize - 1.0));
	ivec3 way = ivec3(sign(along));
	vec3 each = abs(1.0 / along);
	vec3 next = (vec3(cell) + max(sign(along), 0.0) - from) / along;
	vec3 face = vec3(0.0);
	// The side of the box the ray came in by.
	if (near.x >= near.y && near.x >= near.z) face = vec3(1.0, 0.0, 0.0);
	if (near.z > near.x && near.z >= near.y) face = vec3(0.0, 1.0, 0.0);
	if (near.y > near.x && near.y > near.z) face = vec3(0.0, 0.0, 1.0);
	float walked = 0.0;
	float found = 0.0;
	for (int count = 0; count < 400; count++) {
		found = texelFetch(uCells, cell, 0).r;
		if (found > 0.0) break;
		face = vec3(
			next.x <= next.y && next.x <= next.z ? 1.0 : 0.0,
			next.y < next.x && next.y <= next.z ? 1.0 : 0.0,
			next.z < next.x && next.z < next.y ? 1.0 : 0.0);
		walked = dot(face, next);
		next += face * each;
		cell += ivec3(face) * way;
		if (any(lessThan(cell, ivec3(0))) || any(greaterThanEqual(cell, ivec3(int(uSize))))) {
			found = 0.0;
			break;
		}
	}
	if (found <= 0.0) {
		colour = aged(uDeep);
		return;
	}
	// Where on the face of the cell the ray landed: near its rim the cell
	// is darker, which rounds it off.
	vec3 landed = from + walked * along - vec3(cell) - 0.5;
	vec3 across = abs(landed) * (1.0 - face);
	float rim = max(across.x, max(across.y, across.z));
	float value = found * 255.0;
	vec3 paint = value > 254.5 ? uLit : shade((value - 1.0) * 3.0 / uLoop);
	paint *= 1.0 - 0.45 * smoothstep(0.34, 0.5, rim);
	vec3 slope = -(face * vec3(way)).xzy;
	colour = aged(finished(paint, slope, ray, walked * 2.0 / uSize));
}`;

// The ground behind the beads.
export const GROUND = `#version 300 es
precision highp float;
uniform vec2 uResolution;
uniform float uTime;
uniform vec3 uPaint[3];
uniform vec3 uDeep;
out vec4 colour;
${AGED}
void main() {
	colour = aged(uDeep);
}`;

// Beads: each is a square that faces the eye, and the pixels of the square
// are painted as the ball that fits in it.
export const BEAD_VERTEX = `#version 300 es
layout(location = 0) in vec4 aSpot;
layout(location = 1) in float aSlot;
uniform vec2 uResolution;
uniform vec3 uEye;
uniform vec3 uRight;
uniform vec3 uUp;
uniform vec3 uForward;
uniform float uFocal;
uniform float uLift;
out vec2 vCorner;
out float vSlot;
out float vDepth;

void main() {
	vec2 corner = vec2(gl_VertexID % 2 == 0 ? -1.0 : 1.0, gl_VertexID < 2 ? -1.0 : 1.0);
	vec3 from = aSpot.xyz - uEye;
	float depth = dot(from, uForward);
	vec2 at = uFocal * vec2(dot(from, uRight), dot(from, uUp)) / depth + vec2(0.0, uLift);
	at += corner * uFocal * aSpot.w / depth;
	vec2 screen = 2.0 * at * min(uResolution.x, uResolution.y) / uResolution;
	vCorner = corner;
	vSlot = aSlot;
	vDepth = depth;
	gl_Position = vec4(screen, depth / 8.0 - 1.0, 1.0);
}`;

export const BEAD_FRAGMENT = `#version 300 es
precision highp float;
uniform vec2 uResolution;
uniform float uTime;
uniform float uFog;
uniform float uNear;
uniform vec3 uPaint[3];
uniform vec3 uDeep;
uniform vec3 uLit;
in vec2 vCorner;
in float vSlot;
in float vDepth;
out vec4 colour;
${AGED}
void main() {
	float out2 = dot(vCorner, vCorner);
	if (out2 > 1.0) discard;
	vec3 slope = vec3(vCorner, sqrt(1.0 - out2));
	float bright = clamp(dot(slope, normalize(vec3(0.3, 0.6, 0.75))), 0.0, 1.0);
	vec3 paint = vSlot < 0.0 ? uLit : shade(vSlot);
	paint = paint * (0.3 + 0.7 * bright) + 0.25 * pow(bright, 20.0);
	colour = aged(mix(paint, uDeep, 1.0 - exp(-uFog * max(vDepth - uNear, 0.0))));
}`;
