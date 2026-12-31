// Both pictures are drawn per pixel: the pixel's point is mirrored back into
// the one small piece the mirrors bound, and coloured by where it lands.

export const VERTEX = `#version 300 es
void main() {
	vec2 corner = vec2(gl_VertexID == 1 ? 3.0 : -1.0, gl_VertexID == 2 ? 3.0 : -1.0);
	gl_Position = vec4(corner, 0.0, 1.0);
}`;

// What every picture on this page shares: the style it wears. See styles.ts.
// seen() is where on the screen a pixel is taken to be, after the picture
// has been cut into blocks and bent; aged() is the finish laid over the
// colour; lighted() is how a solid thing takes the light.
const STYLE = `
uniform float uWarp;
uniform float uRipple;
uniform float uPixel;
uniform float uGrain;
uniform float uVignette;
uniform float uLevels;
uniform float uDither;
uniform float uHalftone;
uniform float uScan;
uniform float uShading;

float speck(vec2 seed) {
	return fract(sin(dot(seed, vec2(12.9898, 78.233))) * 43758.5453);
}

// A soft cloud of values between 0 and 1.
float cloud(vec2 place) {
	vec2 cell = floor(place);
	vec2 part = fract(place);
	part = part * part * (3.0 - 2.0 * part);
	return mix(
		mix(speck(cell), speck(cell + vec2(1.0, 0.0)), part.x),
		mix(speck(cell + vec2(0.0, 1.0)), speck(cell + vec2(1.0, 1.0)), part.x),
		part.y);
}

vec2 seen() {
	vec2 pixel = gl_FragCoord.xy;
	if (uPixel > 0.0) pixel = (floor(pixel / uPixel) + 0.5) * uPixel;
	vec2 screen = (pixel - 0.5 * uResolution) / min(uResolution.x, uResolution.y);
	// Every line wavers a little, as one drawn by hand does; a lot, and
	// the picture is liquid.
	return screen + uWarp * vec2(
		sin(screen.y * uRipple + uTime * 0.7) + 0.5 * sin(screen.y * uRipple * 2.65 - uTime),
		sin(screen.x * uRipple * 0.83 - uTime * 0.6) + 0.5 * sin(screen.x * uRipple * 2.3 + uTime));
}

// An ordered pattern of thresholds, for breaking steps of colour into dots.
float weave(vec2 place) {
	vec2 coarse = floor(place * 0.5);
	vec2 fine = floor(place);
	return fract(coarse.x / 2.0 + coarse.y * coarse.y * 0.75) * 0.25
		+ fract(fine.x / 2.0 + fine.y * fine.y * 0.75) - 0.5;
}

vec4 aged(vec3 paint) {
	vec2 at = (gl_FragCoord.xy - 0.5 * uResolution) / min(uResolution.x, uResolution.y);
	if (uHalftone > 0.0) {
		// Newsprint: the darker the colour, the bigger the dot of ink.
		vec2 turned = mat2(0.8, -0.6, 0.6, 0.8) * gl_FragCoord.xy / uHalftone;
		float tone = dot(paint, vec3(0.3, 0.59, 0.11));
		float size = 0.72 * sqrt(clamp(1.0 - tone, 0.0, 1.0));
		float paper = smoothstep(size - 0.1, size + 0.1, length(fract(turned) - 0.5));
		paint = mix(paint * 0.3, min(paint * 1.25 + 0.06, 1.0), paper);
	}
	if (uLevels > 0.0) {
		float nudge = uDither * weave(gl_FragCoord.xy / max(uPixel, 1.0));
		paint = floor(paint * uLevels + 0.5 + nudge) / uLevels;
	}
	paint *= 1.0 - uScan * step(1.0, mod(gl_FragCoord.y, 3.0));
	float grain = speck(gl_FragCoord.xy + 37.0 * floor(uTime * 24.0)) - 0.5;
	paint *= mix(1.0, 1.0 - uVignette, smoothstep(0.35, 0.95, length(at)));
	return vec4(paint + uGrain * grain, 1.0);
}

vec3 lighted(vec3 paint, float lit) {
	if (uShading < 0.5) return paint * (0.22 + 0.78 * lit) + 0.3 * pow(lit, 24.0);
	if (uShading < 1.5) return paint * (0.3 + 0.7 * floor(lit * 3.0 + 0.5) / 3.0);
	if (uShading < 2.5) return paint * (0.1 + 1.7 * pow(1.0 - lit, 2.5));
	// Engraved: the darker the place, the more lines cross it.
	float dark = 1.0 - lit;
	float lines = 0.5 + 0.5 * sin((gl_FragCoord.x + gl_FragCoord.y) * 0.9);
	float across = 0.5 + 0.5 * sin((gl_FragCoord.x - gl_FragCoord.y) * 0.9);
	float cut = max(step(1.05 - dark * 1.1, lines), step(1.7 - dark * 1.4, across));
	return mix(paint, paint * 0.12, cut);
}
`;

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
uniform float uFill;
uniform float uBlotch;
uniform float uStepped;
out vec4 colour;
${STYLE}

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
	float least = min(uResolution.x, uResolution.y);
	vec2 screen = seen();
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
	float run = uFlow > 0.0 ? far * uFlow - (uStepped > 0.5 ? 0.0 : uTime * 0.12) : 0.0;
	float slot = float(kind) + (uStepped > 0.5 ? floor(run + 0.5) : run);
	// Patches that take no notice of the tiles, as camouflage does.
	slot += uBlotch * (cloud(screen * 3.2 + vec2(uTime * 0.02, 0.0)) - 0.5) * 3.0;
	vec3 paint = shade(fresh, slot);
	float inner = cells ? mirrorReach : edgeReach;
	if (uFill > 1.5) {
		// Lit like a cushion: dark where a tile meets its edge.
		paint *= 0.5 + 0.6 * smoothstep(0.0, 0.22, inner);
	}
	if (uFill > 0.5 && uFill < 1.5) {
		// Hatched, each kind of face its own way.
		float slant = 1.0472 * float(kind) + 0.4;
		float lines = sin(dot(gl_FragCoord.xy, vec2(cos(slant), sin(slant))) * 0.8);
		paint = mix(paint, ink, 0.55 * smoothstep(0.35, 0.6, lines));
	}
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
${STYLE}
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

void main() {
	vec2 at = seen();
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
		colour = aged(uDeep);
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
	paint = lighted(paint, lit);
	colour = aged(mix(paint, uDeep, 1.0 - exp(-uFog * travelled)));
}`;

// The three pictures of a cloud of points in a box. See cloud.ts. Each is
// walked through by a ray as the honeycombs are, in ordinary flat space;
// they differ only in thing(), which says how far a place is from the
// nearest bar or ball, what that is (nearest) and whether it is lit (lit).
const CLOUD_HEAD = `#version 300 es
precision highp float;
uniform vec2 uResolution;
uniform vec3 uEye;
uniform vec3 uRight;
uniform vec3 uUp;
uniform vec3 uForward;
uniform float uFocal;
uniform float uLift;
uniform float uTime;
uniform vec3 uPoints[32];
uniform int uCount;
uniform int uLit;
uniform float uRadius;
uniform float uBall;
uniform float uFog;
uniform float uFlow;
uniform vec3 uPaint[3];
uniform vec3 uDeep;
uniform vec3 uDot;
out vec4 colour;
${STYLE}
float nearest = 0.0;
bool lit = false;
// The furthest a ray may go from here before it must ask again.
float room = 1e9;

float most(vec3 parts) {
	return max(parts.x, max(parts.y, parts.z));
}

vec3 shade(float slot) {
	float base = floor(slot);
	float part = smoothstep(0.3, 0.7, slot - base);
	return mix(uPaint[int(mod(base, 3.0))], uPaint[int(mod(base + 1.0, 3.0))], part);
}
`;

const CLOUD_TAIL = `
void main() {
	vec2 at = seen();
	// The box sits above the middle of the screen, clear of the caption.
	vec3 ray = normalize(at.x * uRight + (at.y - uLift) * uUp + uFocal * uForward);
	// Everything lies in a ball about the middle; a ray that misses it sees
	// only the ground.
	float middle = -dot(uEye, ray);
	float miss = dot(uEye, uEye) - middle * middle;
	if (miss > 3.3) {
		colour = aged(veil(uDeep, ray, 1e9));
		return;
	}
	float within = sqrt(3.3 - miss);
	float travelled = max(middle - within, 0.0);
	float far = middle + within;
	bool struck = false;
	vec3 place = uEye;
	for (int stride = 0; stride < 110; stride++) {
		place = uEye + travelled * ray;
		float reach = thing(place);
		if (reach < 0.0015) {
			struck = true;
			break;
		}
		travelled += min(reach, room);
		if (travelled > far) break;
	}
	if (!struck) {
		colour = aged(veil(uDeep, ray, 1e9));
		return;
	}
	float kind = nearest;
	bool glowing = lit;
	// The way out of the thing: four tries about the place struck.
	vec2 nudge = vec2(1.0, -1.0) * 0.0015;
	vec3 slope = normalize(
		nudge.xyy * thing(place + nudge.xyy) +
		nudge.yyx * thing(place + nudge.yyx) +
		nudge.yxy * thing(place + nudge.yxy) +
		nudge.xxx * thing(place + nudge.xxx));
	float bright = clamp(-dot(slope, ray), 0.0, 1.0);
	float depth = travelled - (middle - within);
	vec3 paint = shade(kind + (uFlow > 0.0 ? depth * uFlow - uTime * 0.15 : 0.0));
	paint = glowing ? mix(paint, uDot, 0.8) : paint;
	paint = lighted(paint, bright);
	paint = mix(paint, uDeep, 1.0 - exp(-uFog * depth));
	colour = aged(veil(paint, ray, travelled));
}`;

// The balls on the points, common to all three.
const CLOUD_BALLS = `
float balls(vec3 place) {
	float reach = 1e9;
	for (int index = 0; index < 32; index++) {
		if (index >= uCount) break;
		float ball = length(place - uPoints[index]) - uBall;
		if (ball < reach) {
			reach = ball;
			lit = index == uLit;
		}
	}
	return reach;
}
`;

const NO_VEIL = `
vec3 veil(vec3 paint, vec3 ray, float limit) {
	return paint;
}
`;

// An octree: a cube that holds more points than it may is cut into eight.
// Each cube is drawn a little inside its own room, as a frame or a block.
export const OCTREE = `${CLOUD_HEAD}
uniform int uCapacity;
uniform float uInset;
uniform float uBlock;
${CLOUD_BALLS}${NO_VEIL}
// How far a place is from the twelve edges of a cube, given how far it is
// from the middle of the cube along each axis.
float frame(vec3 from, float size) {
	vec3 past = from - size;
	return min(
		length(vec3(max(past.x, 0.0), past.y, past.z)),
		min(length(vec3(past.x, max(past.y, 0.0), past.z)),
			length(vec3(past.x, past.y, max(past.z, 0.0)))));
}

float thing(vec3 place) {
	room = 1e9;
	float dots = balls(place);
	bool dotLit = lit;
	nearest = 0.0;
	vec3 outside = abs(place) - 1.0;
	if (most(outside) > 0.0) {
		room = length(max(outside, 0.0)) + 0.004;
		return dots;
	}
	vec3 centre = vec3(0.0);
	float span = 1.0;
	float level = 0.0;
	for (int depth = 0; depth < 5; depth++) {
		int inside = 0;
		for (int index = 0; index < 32; index++) {
			if (index >= uCount) break;
			if (most(abs(uPoints[index] - centre)) < span) inside++;
		}
		if (inside <= uCapacity) break;
		span *= 0.5;
		centre += span * (step(centre, place) * 2.0 - 1.0);
		level += 1.0;
	}
	vec3 from = abs(place - centre);
	room = span - most(from) + 0.004;
	float size = span * (1.0 - uInset) - uRadius;
	float core = size * 0.5;
	float curve = size * 0.18;
	vec3 past = from - (core - curve);
	float cube = uBlock > 0.5
		? length(max(past, 0.0)) + min(most(past), 0.0) - curve
		: frame(from, size) - uRadius;
	if (dots < cube) {
		lit = dotLit;
		return dots;
	}
	nearest = 1.0 + level;
	lit = uLit >= 0 && most(abs(uPoints[max(uLit, 0)] - centre)) < span;
	return cube;
}
${CLOUD_TAIL}`;

// The cells of nearest points. Bars run where three cells meet, and lines
// on the box where two do. Distance is the sum of the steps along the three
// axes, each raised to a power, and the root taken: the power decides what
// shape "everything at one distance" is, and so the shape of the cells.
export const CELLS = `${CLOUD_HEAD}
uniform float uPower;
uniform float uSlack;
${NO_VEIL}
float measure(vec3 gap) {
	vec3 parts = pow(abs(gap) + 1e-6, vec3(uPower));
	return pow(parts.x + parts.y + parts.z, 1.0 / uPower);
}

float thing(vec3 place) {
	float first = 1e9;
	float second = 1e9;
	float third = 1e9;
	int owner = 0;
	for (int index = 0; index < 32; index++) {
		if (index >= uCount) break;
		float gap = measure(place - uPoints[index]);
		if (gap < first) owner = index;
		third = min(third, max(second, gap));
		second = min(second, max(first, gap));
		first = min(first, gap);
	}
	vec3 outside = abs(place) - 1.0;
	float box = length(max(outside, 0.0)) + min(most(outside), 0.0);
	float bars = max((third - first) / (2.0 * uSlack) - uRadius, box);
	float rim = max((second - first) / (2.0 * uSlack) - uRadius, abs(box) - uRadius);
	float dots = (first - uBall) / uSlack;
	float lines = min(bars, rim);
	nearest = dots < lines ? 0.0 : 1.0 + float(owner);
	lit = owner == uLit;
	return min(dots, lines);
}
${CLOUD_TAIL}`;

// Delaunay's tetrahedra, as their edges, with the empty ball of one of them
// shown as glass. The edges are worked out off the screen; see cloud.ts.
export const TETRAHEDRA = `${CLOUD_HEAD}
uniform vec3 uFrom[66];
uniform vec3 uTo[66];
uniform float uGlow[66];
uniform int uEdges;
uniform vec4 uSphere;
${CLOUD_BALLS}
vec3 veil(vec3 paint, vec3 ray, float limit) {
	if (uSphere.w <= 0.0) return paint;
	vec3 from = uEye - uSphere.xyz;
	float toward = dot(from, ray);
	float inside = toward * toward - dot(from, from) + uSphere.w * uSphere.w;
	if (inside <= 0.0) return paint;
	float enter = -toward - sqrt(inside);
	float leave = -toward + sqrt(inside);
	if (enter > limit || leave < 0.0) return paint;
	float through = (min(leave, limit) - max(enter, 0.0)) / (2.0 * uSphere.w);
	float edge = pow(1.0 - sqrt(inside) / uSphere.w, 5.0);
	return mix(paint, uDot, clamp(0.2 * through + 0.55 * edge, 0.0, 0.8));
}

float thing(vec3 place) {
	room = 1e9;
	float reach = balls(place);
	nearest = 0.0;
	for (int edge = 0; edge < 66; edge++) {
		if (edge >= uEdges) break;
		vec3 from = place - uFrom[edge];
		vec3 along = uTo[edge] - uFrom[edge];
		float share = clamp(dot(from, along) / dot(along, along), 0.0, 1.0);
		float bar = length(from - along * share) - uRadius * (1.0 + 0.9 * uGlow[edge]);
		if (bar < reach) {
			reach = bar;
			nearest = 1.0 + 1.6 * length(along);
			lit = uGlow[edge] > 0.5;
		}
	}
	return reach;
}
${CLOUD_TAIL}`;
