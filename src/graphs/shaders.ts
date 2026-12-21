export const EDGE_SEGMENTS = 6;

// Nodes are points and edges are instanced strips. Both read the same
// (hue, level, event) triple written by the scenes, see store.ts.

const SHARED = `
uniform vec2 uWorldToClip;
uniform vec2 uShift;
uniform float uTime;
uniform float uIntensity;

const float TAU = 6.28318530718;
const float FLASH_SECONDS = 0.55;

// Six flat pigments. A hue picks one of them, so a set is one plain colour
// and never a gradient.
const vec3 PIGMENTS[6] = vec3[6](
  vec3(0.646, 0.017, 0.009),
  vec3(0.914, 0.563, 0.001),
  vec3(0.002, 0.258, 0.068),
  vec3(0.007, 0.066, 0.358),
  vec3(0.006, 0.006, 0.007),
  vec3(0.859, 0.145, 0.003)
);

// What a mark of this hue absorbs. At full strength the canvas shows the
// pigment itself; below that it is the same pigment laid on thinner.
vec3 tint(float hue) {
  vec3 pigment = hue < 0.0 ? vec3(0.05, 0.05, 0.055) : PIGMENTS[int(fract(hue) * 6.0)];
  return -log(max(pigment, 0.004)) / 4.0;
}

float hash1(float value) {
  return fract(sin(value * 127.1) * 43758.5453);
}

// 1 at the moment of the event, fading out after it.
float flash(float event) {
  float age = uTime - event;
  return age < 0.0 ? 0.0 : exp(-age / FLASH_SECONDS);
}
`;

export const NODE_VERTEX = `#version 300 es
precision highp float;
${SHARED}
uniform float uPixelScale;
uniform vec2 uPointRange;

layout(location = 0) in vec2 aPosition;
layout(location = 1) in float aSize;
layout(location = 2) in vec3 aStyle;

out vec3 vColor;
flat out float vSeed;

void main() {
  float glow = flash(aStyle.z);
  vSeed = float(gl_VertexID) * 2.399;
  gl_Position = vec4(aPosition * uWorldToClip + uShift, 0.0, 1.0);
  float size = aSize * uPixelScale * (1.0 + 0.9 * glow);
  gl_PointSize = clamp(size, uPointRange.x, uPointRange.y);
  // A point too small to draw still has to dim, or a hidden node would show.
  float visible = step(0.01, aSize) * min(size / max(uPointRange.x, 1.0), 1.0);
  float light = aStyle.y + (0.25 + aStyle.y) * 2.2 * glow;
  vColor = tint(aStyle.x) * light * visible * uIntensity;
}
`;

export const NODE_FRAGMENT = `#version 300 es
precision highp float;

in vec3 vColor;
flat in float vSeed;
out vec4 outColor;

void main() {
  // A dab, not a disc: hard at the edge and never quite round.
  vec2 offset = gl_PointCoord - 0.5;
  float angle = atan(offset.y, offset.x);
  float radius = 0.41 + 0.05 * sin(3.0 * angle + vSeed) + 0.03 * sin(7.0 * angle + vSeed * 1.7);
  float inside = smoothstep(radius, radius - 0.07, length(offset));
  outColor = vec4(vColor * inside, 1.0);
}
`;

export const EDGE_VERTEX = `#version 300 es
precision highp float;
${SHARED}
uniform vec2 uResolution;
uniform float uPixelScale;
uniform float uPass;

layout(location = 0) in vec4 aEnds;
layout(location = 1) in vec4 aStyle;

out vec3 vColor;
out float vAlong;
out float vSide;
out float vPulse;
out float vLength;

void main() {
  // A strip of ${EDGE_SEGMENTS} segments, so the line can waver like one drawn by hand.
  float segment = float(gl_VertexID >> 1);
  float along = segment / ${EDGE_SEGMENTS}.0;
  float side = float(gl_VertexID & 1) * 2.0 - 1.0;
  vec2 source = (aEnds.xy * uWorldToClip + uShift) * uResolution * 0.5;
  vec2 target = (aEnds.zw * uWorldToClip + uShift) * uResolution * 0.5;
  vec2 span = target - source;
  float pixels = max(length(span), 0.001);
  vec2 normal = vec2(-span.y, span.x) / pixels;
  float seed = float(gl_InstanceID) * 0.618 + uPass * 17.0;
  float waver = min(pixels * 0.05, 2.6 * uPixelScale);
  float wander = (hash1(seed + segment * 1.37) - 0.5) * 2.0 * waver + uPass * 0.9 * uPixelScale;
  // The hand overshoots both ends a little, and presses unevenly.
  float overshoot = min(2.5 * uPixelScale / pixels, 0.12) * hash1(seed + 5.0);
  float reach = mix(-overshoot, 1.0 + overshoot, along);
  float pressure = 0.7 + 0.6 * hash1(seed + segment * 2.11);
  float halfWidth = aStyle.w * uPixelScale * 0.5 * pressure + 1.0;
  vec2 position = mix(source, target, reach) + normal * (wander + side * halfWidth);
  gl_Position = vec4(position / (uResolution * 0.5), 0.0, 1.0);

  float glow = flash(aStyle.z);
  float light = aStyle.y + (0.12 + aStyle.y) * 1.6 * glow;
  vColor = tint(aStyle.x) * light * uIntensity * (1.0 - 0.45 * uPass);
  vAlong = along;
  vSide = side;
  vLength = pixels;
  // The pulse head runs source to target in a fixed time after the event.
  vPulse = (uTime - aStyle.z) / 0.3;
}
`;

export const EDGE_FRAGMENT = `#version 300 es
precision highp float;

in vec3 vColor;
in float vAlong;
in float vSide;
in float vPulse;
in float vLength;
out vec4 outColor;

void main() {
  float falloff = smoothstep(1.0, 0.55, abs(vSide));
  // A bright head about 14 pixels long travelling down the edge.
  float distanceToHead = abs(vAlong - vPulse) * vLength;
  float inFlight = step(0.0, vPulse) * step(vPulse, 1.3);
  float pulse = inFlight * smoothstep(14.0, 0.0, distanceToHead);
  outColor = vec4(vColor * falloff * (1.0 + 2.5 * pulse), 1.0);
}
`;
