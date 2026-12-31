// Every fractal on the page, drawn per pixel. uScene picks one; the order
// must match SCENES in scenes.ts. uKnob holds the values of the knobs the
// scene shows.

export const FRACTAL = `#version 300 es
precision highp float;
uniform vec2 uResolution;
uniform float uTime;
uniform int uScene;
uniform vec3 uKnob;
// Flat scenes: the place at the middle of the screen and how much of the
// plane the shorter side of the screen shows.
uniform vec2 uCentre;
uniform float uSpan;
// Solid scenes: where the eye is and how it is turned.
uniform vec3 uEye;
uniform vec3 uRight;
uniform vec3 uUp;
uniform vec3 uForward;
uniform float uLift;
uniform vec3 uPaint[3];
uniform vec3 uInk;
uniform vec3 uDeep;
out vec4 colour;

const float TAU = 6.2831853;

float speck(vec2 seed) {
	return fract(sin(dot(seed, vec2(12.9898, 78.233))) * 43758.5453);
}

vec4 aged(vec3 paint) {
	vec2 at = (gl_FragCoord.xy - 0.5 * uResolution) / min(uResolution.x, uResolution.y);
	float grain = speck(gl_FragCoord.xy + 37.0 * floor(uTime * 24.0)) - 0.5;
	paint *= mix(1.0, 0.68, smoothstep(0.35, 0.95, length(at)));
	return vec4(paint + 0.06 * grain, 1.0);
}

vec3 shade(float slot) {
	float base = floor(slot);
	float part = smoothstep(0.15, 0.85, slot - base);
	return mix(uPaint[int(mod(base, 3.0))], uPaint[int(mod(base + 1.0, 3.0))], part);
}

vec2 times(vec2 left, vec2 right) {
	return vec2(left.x * right.x - left.y * right.y, left.x * right.y + left.y * right.x);
}

// A complex number raised to a power, which need not be whole.
vec2 raised(vec2 value, float power) {
	if (power == 2.0) return times(value, value);
	if (power == 3.0) return times(times(value, value), value);
	float size = length(value);
	if (size == 0.0) return vec2(0.0);
	float turn = atan(value.y, value.x) * power;
	return pow(size, power) * vec2(cos(turn), sin(turn));
}

// How many rounds of z = z^power + c it takes z to fly off, smoothed so
// the colours do not come in steps; -1 if it never does. fold bends each
// round toward the absolute value, which is the burning ship.
float flight(vec2 value, vec2 add, float power, float fold, float most) {
	for (int round = 0; round < 500; round++) {
		if (float(round) >= most) break;
		value = mix(value, abs(value), fold);
		value = raised(value, power) + add;
		float size = dot(value, value);
		if (size > 256.0) {
			return float(round) + 4.0 - log(0.5 * log(size)) / log(max(power, 1.05));
		}
	}
	return -1.0;
}

vec3 flown(float rounds) {
	if (rounds < 0.0) return uInk;
	return shade(sqrt(rounds) * 0.9 - uTime * 0.08);
}

vec3 newton(vec2 value) {
	float roots = floor(uKnob.x + 0.5);
	vec2 stride = vec2(uKnob.y, uKnob.z);
	float rounds = 0.0;
	for (int round = 0; round < 48; round++) {
		vec2 below = roots * raised(value, roots - 1.0);
		vec2 above = raised(value, roots) - vec2(1.0, 0.0);
		vec2 move = times(above, vec2(below.x, -below.y)) / max(dot(below, below), 1e-12);
		value -= times(stride, move);
		rounds += 1.0;
		if (dot(move, move) < 1e-7) break;
	}
	// Which root it came to rest at, by its direction from the middle.
	float root = floor(atan(value.y, value.x) / TAU * roots + 0.5);
	vec3 paint = shade(mod(root + roots, roots) * 3.0 / roots + 0.02);
	return mix(uInk, paint, 0.25 + 0.75 * exp(-0.07 * rounds));
}

// One round of the map whose long run is the diagram: a hump of height
// rate / 4, sharp as a tent, round as a parabola, or flat on top.
float hump(float value, float rate) {
	float curve = 1.0 - pow(abs(2.0 * value - 1.0), uKnob.x);
	float wave = sin(3.14159265 * value);
	return rate * 0.25 * mix(curve, wave, uKnob.y);
}

vec3 forking(vec2 place, float fine) {
	if (place.y < 0.0 || place.y > 1.0 || place.x < 0.0 || place.x > 4.0) return uDeep;
	float value = 0.5;
	for (int round = 0; round < 80; round++) value = hump(value, place.x);
	float hits = 0.0;
	for (int round = 0; round < 260; round++) {
		value = hump(value, place.x);
		hits += smoothstep(fine * 2.4, 0.0, abs(value - place.y));
	}
	return mix(uDeep, shade(place.x * 1.5 - uTime * 0.05), 1.0 - exp(-0.7 * hits));
}

// Six orders in which two rates take turns, as their lengths and as bits.
const int LENGTHS[6] = int[6](2, 3, 3, 5, 5, 12);
const int ORDERS[6] = int[6](2, 4, 6, 20, 5, 4032);

vec3 lyapunov(vec2 place) {
	if (min(place.x, place.y) < 0.0 || max(place.x, place.y) > 4.0) return uDeep;
	int which = int(clamp(floor(uKnob.x + 0.5), 0.0, 5.0));
	float value = uKnob.y;
	float sum = 0.0;
	for (int round = 0; round < 240; round++) {
		int turn = round % LENGTHS[which];
		float rate = ((ORDERS[which] >> turn) & 1) == 1 ? place.y : place.x;
		value = rate * value * (1.0 - value);
		if (round >= 60) sum += log(abs(rate * (1.0 - 2.0 * value)) + 1e-9);
	}
	float spread = sum / 180.0;
	// Order shines; chaos is dark.
	if (spread > 0.0) return mix(uDeep, uInk, clamp(spread * 1.5, 0.0, 1.0)) * 0.7;
	return shade(1.0 + sqrt(-spread) * 2.2) * (0.35 + 0.65 * exp(spread * 1.5));
}

vec3 snowflake(vec2 place, float fine) {
	vec2 at = place;
	at.x = abs(at.x);
	at.y += tan(TAU * 5.0 / 12.0) * 0.5;
	vec2 lean = vec2(sin(TAU * 5.0 / 12.0), cos(TAU * 5.0 / 12.0));
	at -= lean * max(0.0, dot(at - vec2(0.5, 0.0), lean)) * 2.0;
	lean = vec2(sin(uKnob.x), cos(uKnob.x));
	float grown = 1.0;
	at.x += 0.5;
	for (int round = 0; round < 7; round++) {
		at *= uKnob.y;
		grown *= uKnob.y;
		at.x -= 0.5 * uKnob.y;
		at.x = abs(at.x);
		at.x -= 0.5;
		at -= lean * min(0.0, dot(at, lean)) * 2.0;
	}
	float reach = length(at - vec2(clamp(at.x, -1.0, 1.0), 0.0)) / grown;
	vec3 paint = shade(at.x * 1.2 + at.y * 2.0 + reach * 30.0 - uTime * 0.1);
	paint = mix(paint, uDeep, smoothstep(0.0, 0.12, reach));
	return mix(uInk, paint, smoothstep(fine * 0.6, fine * 2.2, reach));
}

// What the last call of solid() passed nearest, for its colour.
float trapped = 0.0;

float bulb(vec3 place) {
	vec3 value = place;
	float stretch = 1.0;
	float size = 0.0;
	trapped = 1e9;
	for (int round = 0; round < 9; round++) {
		size = length(value);
		if (size > 2.0) break;
		float tilt = acos(value.z / max(size, 1e-6)) * uKnob.x + uKnob.y;
		float turn = atan(value.y, value.x) * uKnob.x;
		stretch = pow(size, uKnob.x - 1.0) * uKnob.x * stretch + 1.0;
		value = pow(size, uKnob.x) * vec3(sin(tilt) * cos(turn), sin(tilt) * sin(turn), cos(tilt)) + place;
		trapped = min(trapped, size);
	}
	return 0.5 * log(max(size, 1e-6)) * size / stretch;
}

float sponge(vec3 place) {
	float turn = uKnob.y * place.y;
	place.xz = mat2(cos(turn), -sin(turn), sin(turn), cos(turn)) * place.xz;
	vec3 out3 = abs(place) - 1.0;
	float reach = length(max(out3, 0.0)) + min(max(out3.x, max(out3.y, out3.z)), 0.0);
	float grown = 1.0;
	trapped = 0.0;
	for (int round = 0; round < 4; round++) {
		vec3 cell = mod(place * grown, 2.0) - 1.0;
		grown *= 3.0;
		vec3 bars = abs(1.0 - uKnob.x * abs(cell));
		float hole = (min(max(bars.x, bars.y), min(max(bars.y, bars.z), max(bars.z, bars.x))) - 1.0) / grown;
		if (hole > reach) trapped = float(round) + 1.0;
		reach = max(reach, hole);
	}
	// A twisted block is a little nearer than its measure says.
	return reach * (1.0 - 0.45 * min(abs(uKnob.y), 1.0));
}

float solid(vec3 place) {
	return uScene == 7 ? bulb(place) : sponge(place);
}

vec3 carved(vec2 at) {
	vec3 ray = normalize(at.x * uRight + (at.y - uLift) * uUp + 1.5 * uForward);
	float travelled = 0.0;
	bool struck = false;
	float strides = 0.0;
	for (int stride = 0; stride < 110; stride++) {
		float reach = solid(uEye + travelled * ray);
		if (reach < 0.0008 * travelled) {
			struck = true;
			break;
		}
		travelled += reach;
		strides += 1.0;
		if (travelled > 9.0) break;
	}
	if (!struck) return uDeep;
	vec3 place = uEye + travelled * ray;
	solid(place);
	float kind = trapped;
	vec2 nudge = vec2(1.0, -1.0) * 0.0012 * travelled;
	vec3 slope = normalize(
		nudge.xyy * solid(place + nudge.xyy) +
		nudge.yyx * solid(place + nudge.yyx) +
		nudge.yxy * solid(place + nudge.yxy) +
		nudge.xxx * solid(place + nudge.xxx));
	float lit = clamp(dot(slope, normalize(vec3(0.4, 0.8, 0.45))), 0.0, 1.0);
	float facing = clamp(-dot(slope, ray), 0.0, 1.0);
	vec3 paint = shade(kind * (uScene == 7 ? 4.0 : 1.0) - uTime * 0.05);
	// The more strides it took to arrive, the deeper in a fold the place is.
	paint *= (0.25 + 0.5 * lit + 0.25 * facing) * (1.0 - 0.55 * strides / 110.0);
	return mix(paint, uDeep, 1.0 - exp(-0.07 * travelled));
}

void main() {
	float least = min(uResolution.x, uResolution.y);
	vec2 at = (gl_FragCoord.xy - 0.5 * uResolution) / least;
	if (uScene >= 7) {
		colour = aged(carved(at));
		return;
	}
	vec2 place = uCentre + vec2(at.x, at.y - uLift) * uSpan;
	float fine = uSpan / least;
	vec3 paint = uDeep;
	if (uScene == 0) paint = flown(flight(vec2(uKnob.y, 0.0), place, uKnob.x, 0.0, uKnob.z));
	if (uScene == 1) paint = flown(flight(place, uKnob.y * vec2(cos(uKnob.x), sin(uKnob.x)), uKnob.z, 0.0, 160.0));
	if (uScene == 2) paint = flown(flight(vec2(0.0), vec2(place.x, -place.y), uKnob.y, uKnob.x, 140.0));
	if (uScene == 3) paint = newton(place);
	if (uScene == 4) paint = forking(place, fine);
	if (uScene == 5) paint = lyapunov(place);
	if (uScene == 6) paint = snowflake(place, fine);
	colour = aged(paint);
}`;
