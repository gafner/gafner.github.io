// Both pictures are drawn per pixel: the pixel's point is mirrored back into
// the one small piece the mirrors bound, and coloured by where it lands.

export const VERTEX = `#version 300 es
void main() {
	vec2 corner = vec2(gl_VertexID == 1 ? 3.0 : -1.0, gl_VertexID == 2 ? 3.0 : -1.0);
	gl_Position = vec4(corner, 0.0, 1.0);
}`;

// A plane tiling. See plane.ts for what a point and a line are.
export const PLANE = `#version 300 es
precision highp float;
uniform vec2 uResolution;
uniform float uKappa;
uniform float uScale;
uniform mat3 uMotion;
uniform vec3 uMirrors[3];
uniform vec3 uSpokes[3];
uniform vec3 uGenerator;
uniform vec3 uFaces[3];
uniform vec3 uInk;
uniform vec3 uDot;
uniform vec3 uGround;
uniform vec3 uCorners[3];
uniform float uCells;
uniform vec3 uHover;
uniform float uHoverOn;
uniform vec3 uOrigin;
uniform vec3 uMiddle;
uniform float uRing;
uniform float uTime;
uniform float uNest;
uniform float uFlow;
uniform float uRound;
uniform vec3 uTrail[5];
uniform float uTrailGlow[5];
uniform float uFront;
uniform vec3 uFacesNext[3];
uniform vec3 uInkNext;
uniform vec3 uDotNext;
uniform vec3 uMirrorShow;
uniform float uEdge;
uniform float uMirrorEdge;
uniform float uDotSize;
uniform float uParity;
out vec4 colour;

// Which face a folded point is in, and its distances to the two edges of
// the face that pass through the triangle.
vec3 faceAt(vec3 side) {
	if (side.x < 0.0 && side.y < 0.0) return vec3(0.0, -side.x, -side.y);
	if (side.x >= 0.0 && side.z < 0.0) return vec3(1.0, side.x, -side.z);
	return vec3(2.0, abs(side.y), abs(side.z));
}

// The distance to the nearest of some straight edges, with the corners
// where two of them meet rounded off.
float rounded(vec3 reaches, float radius) {
	float least = min(reaches.x, min(reaches.y, reaches.z));
	if (radius <= 0.0 || least >= radius) return least;
	return radius - length(max(vec3(radius) - reaches, 0.0));
}

float speck(vec2 seed) {
	return fract(sin(dot(seed, vec2(12.9898, 78.233))) * 43758.5453);
}

// The look of old print and film: darker corners and a grain that changes
// two dozen times a second.
vec4 aged(vec3 paint) {
	vec2 screen = (gl_FragCoord.xy - 0.5 * uResolution) / min(uResolution.x, uResolution.y);
	float grain = speck(gl_FragCoord.xy + 37.0 * floor(uTime * 24.0)) - 0.5;
	paint *= mix(1.0, 0.7, smoothstep(0.35, 0.95, length(screen)));
	return vec4(paint + 0.07 * grain, 1.0);
}

// The colour at a place along the three face colours, which run round in a
// loop; a whole number is one of them and anything between is a blend.
vec3 shade(bool fresh, float slot) {
	float base = floor(slot);
	int here = int(mod(base, 3.0));
	int there = int(mod(base + 1.0, 3.0));
	float part = smoothstep(0.3, 0.7, slot - base);
	return fresh
		? mix(uFacesNext[here], uFacesNext[there], part)
		: mix(uFaces[here], uFaces[there], part);
}

// How much of a pixel a line of the given half width covers.
float stroke(float distance, float halfWidth, float pixels) {
	float wide = max(halfWidth * pixels, 0.45);
	float faint = min(1.0, halfWidth * pixels / 0.45);
	return faint * clamp(wide - distance * pixels + 0.5, 0.0, 1.0);
}

void main() {
	// Every line wavers a little, as one drawn by hand does.
	float least = min(uResolution.x, uResolution.y);
	vec2 screen = (gl_FragCoord.xy - 0.5 * uResolution) / least;
	screen += 0.0035 * vec2(
		sin(screen.y * 23.0 + uTime * 0.7) + 0.5 * sin(screen.y * 61.0 - uTime),
		sin(screen.x * 19.0 - uTime * 0.6) + 0.5 * sin(screen.x * 53.0 + uTime));
	vec2 at = screen * least / uScale;
	float inside = 1.0 - dot(at, at);
	if (uKappa < 0.0 && inside <= 0.0) {
		colour = aged(uGround);
		return;
	}
	bool curved = uKappa < 0.0;
	vec3 point = curved ? vec3(2.0 * at, 1.0 + dot(at, at)) / inside : vec3(at, 1.0);
	float pixels = curved ? uScale * inside * 0.5 : uScale;
	point = uMotion * point;

	// The tile under the pointer and the middle of the ripple are mirrored
	// along with the pixel; where they land says how they lie to its tile.
	vec3 hover = uHover;
	vec3 origin = uOrigin;
	vec3 middle = uMiddle;
	vec3 trail[5];
	for (int past = 0; past < 5; past++) trail[past] = uTrail[past];
	float flips = 0.0;
	for (int round = 0; round < 120; round++) {
		bool moved = false;
		for (int mirror = 0; mirror < 3; mirror++) {
			float side = dot(uMirrors[mirror], point);
			if (side < 0.0) {
				vec3 turn = 2.0 * uMirrors[mirror] * vec3(1.0, 1.0, uKappa);
				point -= side * turn;
				hover -= dot(uMirrors[mirror], hover) * turn;
				origin -= dot(uMirrors[mirror], origin) * turn;
				middle -= dot(uMirrors[mirror], middle) * turn;
				for (int past = 0; past < 5; past++) {
					trail[past] -= dot(uMirrors[mirror], trail[past]) * turn;
				}
				flips += 1.0;
				moved = true;
			}
		}
		if (!moved) break;
	}

	vec3 face = faceAt(vec3(dot(uSpokes[0], point), dot(uSpokes[1], point), dot(uSpokes[2], point)));
	bool cells = uCells > 0.5;
	int kind = cells ? 0 : int(face.x);
	vec3 centre = cells ? uGenerator : uCorners[int(face.x)];
	float away = curved
		? acosh(max(origin.z * centre.z - origin.x * centre.x - origin.y * centre.y, 1.0))
		: length(origin.xy - centre.xy);
	// How far the tile is from the middle of the picture.
	float far = curved
		? acosh(max(middle.z * centre.z - middle.x * centre.x - middle.y * centre.y, 1.0))
		: length(middle.xy - centre.xy);
	// Tiles the ripple has passed wear the next colours; the one it is
	// passing flashes, and so do the one under the pointer and, fading,
	// the ones the pointer has just left.
	bool fresh = away < uFront;
	float crest = uFront < 0.0 ? 0.0 : exp(-pow((away - uFront) / 0.45, 2.0));
	float glow = 0.0;
	for (int past = 0; past < 5; past++) {
		glow = max(glow, uTrailGlow[past] * float(all(lessThan(abs(trail[past] - centre), vec3(0.01)))));
	}
	float held = uHoverOn * float(all(lessThan(abs(hover - centre), vec3(0.01))));
	// A key held down lights every tile on its step of the scale: those
	// with that many mirrors between them and the middle of the picture.
	// The middle is folded home with the tile's centre in tow, and then the
	// mirrors still in front of the centre are counted.
	float rung = 0.0;
	if (uRing >= 0.0) {
		vec3 seat = centre;
		for (int round = 0; round < 60; round++) {
			bool moved = false;
			for (int mirror = 0; mirror < 3; mirror++) {
				float side = dot(uMirrors[mirror], middle);
				if (side < 0.0) {
					vec3 turn = 2.0 * uMirrors[mirror] * vec3(1.0, 1.0, uKappa);
					middle -= side * turn;
					seat -= dot(uMirrors[mirror], seat) * turn;
					moved = true;
				}
			}
			if (!moved) break;
		}
		float between = 0.0;
		for (int round = 0; round < 60; round++) {
			bool moved = false;
			for (int mirror = 0; mirror < 3; mirror++) {
				float side = dot(uMirrors[mirror], seat);
				if (side < -1e-4) {
					seat -= 2.0 * side * uMirrors[mirror] * vec3(1.0, 1.0, uKappa);
					between += 1.0;
					moved = true;
				}
			}
			if (!moved) break;
		}
		rung = float(abs(between - uRing) < 0.5);
	}
	vec3 ink = fresh ? uInkNext : uInk;
	vec3 spot = fresh ? uDotNext : uDot;

	vec3 reach = vec3(dot(uMirrors[0], point), dot(uMirrors[1], point), dot(uMirrors[2], point));
	reach += (1.0 - uMirrorShow) * 1e6;
	vec3 sides = vec3(face.yz, 1e6);
	vec3 apart = point - uGenerator;
	float gap = sqrt(max(apart.x * apart.x + apart.y * apart.y + uKappa * apart.z * apart.z, 0.0));
	if (curved) {
		reach = asinh(reach);
		sides = asinh(sides);
		gap = 2.0 * asinh(0.5 * gap);
	}
	float mirrorReach = rounded(reach, uRound);
	float edgeReach = rounded(sides, uRound);
	// The colours move outward ring by ring, and a tile can be filled with
	// smaller copies of its own outline in the colour after its own.
	float slot = float(kind) + (uFlow > 0.0 ? far * uFlow - uTime * 0.12 : 0.0);
	vec3 paint = shade(fresh, slot);
	if (uNest > 0.0) {
		float band = fract((cells ? mirrorReach : edgeReach) * uNest - uTime * 0.08);
		float stripe = clamp((abs(band - 0.5) - 0.25) * pixels / uNest + 0.5, 0.0, 1.0);
		paint = mix(paint, shade(fresh, slot + 1.0), stripe);
	}
	paint *= 1.0 - uParity * mod(flips, 2.0);
	paint = mix(paint, vec3(1.0), min(0.3 * held + 0.4 * crest + 0.5 * rung + 0.3 * glow, 0.65));
	paint = mix(paint, ink, stroke(mirrorReach, uMirrorEdge, pixels));
	paint = mix(paint, ink, stroke(edgeReach, uEdge, pixels));
	paint = mix(paint, ink, stroke(gap, uDotSize * 1.25, pixels) * step(0.0001, uDotSize));
	paint = mix(paint, spot, stroke(gap, uDotSize, pixels) * step(0.0001, uDotSize));

	// Toward the rim the tiles shrink below a pixel; let them settle to a tone.
	float settle = curved ? smoothstep(0.8, 5.0, pixels) : 1.0;
	colour = aged(mix(ink, paint, settle));
}`;

// The inside of a honeycomb of hyperbolic space. See space.ts. A ray walks
// forward by the distance to the nearest thing, and is folded back into the
// tetrahedron after every stride, so it can go on for ever. The things are
// the edges of the cells, which can swell and thin along their length, with
// balls on the corners of the cells and on the middles of the edges, all
// melted into each other where they meet. See variations.ts.
export const SPACE = `#version 300 es
precision highp float;
uniform vec2 uResolution;
uniform vec4 uFrame[4];
uniform vec4 uNormals[4];
uniform float uCosine;
uniform float uRadius;
uniform float uBead;
uniform float uBeads;
uniform float uHalf;
uniform vec4 uVertex;
uniform float uBall;
uniform vec4 uMid;
uniform float uMidBall;
uniform float uMelt;
uniform float uFocal;
uniform float uFog;
uniform float uFlow;
uniform float uTime;
uniform vec3 uPaint[3];
uniform vec3 uDeep;
out vec4 colour;

// What the last call of thing() was nearest: 0 a corner ball, 1 an edge,
// 2 a ball on an edge.
float nearest = 1.0;

float form(vec4 left, vec4 right) {
	return dot(left.xyz, right.xyz) - left.w * right.w;
}

// The part of a vector that lies along the space at a point.
vec4 level(vec4 vector, vec4 point) {
	return vector + form(vector, point) * point;
}

vec3 shade(float slot) {
	float base = floor(slot);
	float part = smoothstep(0.3, 0.7, slot - base);
	return mix(uPaint[int(mod(base, 3.0))], uPaint[int(mod(base + 1.0, 3.0))], part);
}

// The nearer of two things, rounded into one where they meet.
float melted(float first, float second) {
	if (uMelt <= 0.0) return min(first, second);
	float share = max(uMelt - abs(first - second), 0.0) / uMelt;
	return min(first, second) - share * share * uMelt * 0.25;
}

// How far a point of the tetrahedron is from the nearest thing.
float thing(vec4 point) {
	float first = form(point, uNormals[2]);
	float second = form(point, uNormals[3]);
	float spread = first * first + second * second + 2.0 * first * second * uCosine;
	float toEdge = asinh(sqrt(max(spread, 0.0) / (1.0 - uCosine * uCosine)));
	float toMid = acosh(max(-form(point, uMid), 1.0));
	// How far along the edge, from its middle, the nearest point of it is.
	float along = acosh(max(cosh(toMid) / cosh(toEdge), 1.0));
	float reach = toEdge - uRadius * (1.0 + uBead * cos(uBeads * 3.14159265 * along / uHalf));
	nearest = 1.0;
	if (uBall > 0.0) {
		float ball = acosh(max(-form(point, uVertex), 1.0)) - uBall;
		if (ball < reach) nearest = 0.0;
		reach = melted(reach, ball);
	}
	if (uMidBall > 0.0) {
		float ball = toMid - uMidBall;
		if (ball < reach) nearest = 2.0;
		reach = melted(reach, ball);
	}
	return reach;
}

float speck(vec2 seed) {
	return fract(sin(dot(seed, vec2(12.9898, 78.233))) * 43758.5453);
}

// The look of old film: darker corners and a grain that changes two dozen
// times a second.
vec4 aged(vec3 paint, vec2 at) {
	float grain = speck(gl_FragCoord.xy + 37.0 * floor(uTime * 24.0)) - 0.5;
	paint *= mix(1.0, 0.65, smoothstep(0.35, 0.95, length(at)));
	return vec4(paint + 0.07 * grain, 1.0);
}

void main() {
	vec2 at = (gl_FragCoord.xy - 0.5 * uResolution) / min(uResolution.x, uResolution.y);
	vec4 eye = uFrame[0];
	vec4 ray = at.x * uFrame[1] + at.y * uFrame[2] + uFocal * uFrame[3];
	ray /= sqrt(form(ray, ray));

	float travelled = 0.0;
	bool struck = false;
	for (int stride = 0; stride < 140; stride++) {
		for (int fold = 0; fold < 12; fold++) {
			bool moved = false;
			for (int mirror = 0; mirror < 4; mirror++) {
				float side = form(eye, uNormals[mirror]);
				if (side < 0.0) {
					eye -= 2.0 * side * uNormals[mirror];
					ray -= 2.0 * form(ray, uNormals[mirror]) * uNormals[mirror];
					moved = true;
				}
			}
			if (!moved) break;
		}
		float reach = thing(eye);
		// Nothing nearer than a hand's breadth is drawn, so the eye can go
		// through a thing without the picture going blank.
		if (reach < 0.0012 * (1.0 + travelled) && travelled > 0.08) {
			struck = true;
			break;
		}
		if (travelled > 14.0) break;
		// A swelling edge is a little nearer than its measure says.
		reach = max(reach * 0.85, 0.012);
		float lean = cosh(reach);
		float push = sinh(reach);
		vec4 next = lean * eye + push * ray;
		ray = push * eye + lean * ray;
		eye = next / sqrt(-form(next, next));
		ray += form(ray, eye) * eye;
		ray /= sqrt(form(ray, ray));
		travelled += reach;
	}

	if (!struck) {
		colour = aged(uDeep, at);
		return;
	}
	// The way out of the thing at the point struck: the direction in which
	// the distance to it grows fastest.
	float here = thing(eye);
	float kind = nearest;
	vec4 slope = vec4(0.0);
	for (int axis = 0; axis < 4; axis++) {
		vec4 nudged = eye;
		nudged[axis] += 0.002;
		nudged /= sqrt(-form(nudged, nudged));
		slope[axis] = (thing(nudged) - here) * (axis == 3 ? -1.0 : 1.0);
	}
	slope = level(slope, eye);
	slope /= sqrt(max(form(slope, slope), 1e-12));
	// Lit from the eye, with the shine of moulded plastic.
	float lit = clamp(-form(slope, ray), 0.0, 1.0);
	vec3 paint = shade(kind + (uFlow > 0.0 ? travelled * uFlow - uTime * 0.15 : 0.0));
	paint = paint * (0.22 + 0.78 * lit) + 0.3 * pow(lit, 24.0);
	colour = aged(mix(paint, uDeep, 1.0 - exp(-uFog * travelled)), at);
}`;
