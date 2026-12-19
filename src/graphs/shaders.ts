// Nodes are points and edges are instanced quads. Both read the same
// (hue, level, event) triple written by the scenes, see store.ts.

const SHARED = `
uniform vec2 uWorldToClip;
uniform vec2 uShift;
uniform float uTime;
uniform float uIntensity;

const float TAU = 6.28318530718;
const float FLASH_SECONDS = 0.55;

vec3 tint(float hue) {
  if (hue < 0.0) return vec3(0.62, 0.68, 0.8);
  return 0.55 + 0.45 * cos(TAU * (hue + vec3(0.0, 0.33, 0.67)));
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

void main() {
  float glow = flash(aStyle.z);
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
out vec4 outColor;

void main() {
  float falloff = smoothstep(0.5, 0.15, length(gl_PointCoord - 0.5));
  outColor = vec4(vColor * falloff, 1.0);
}
`;

export const EDGE_VERTEX = `#version 300 es
precision highp float;
${SHARED}
uniform vec2 uResolution;
uniform float uPixelScale;

layout(location = 0) in vec4 aEnds;
layout(location = 1) in vec4 aStyle;

out vec3 vColor;
out float vAlong;
out float vSide;
out float vPulse;
out float vLength;

void main() {
  float along = float(gl_VertexID & 1);
  float side = float(gl_VertexID >> 1) * 2.0 - 1.0;
  vec2 source = (aEnds.xy * uWorldToClip + uShift) * uResolution * 0.5;
  vec2 target = (aEnds.zw * uWorldToClip + uShift) * uResolution * 0.5;
  vec2 span = target - source;
  float pixels = max(length(span), 0.001);
  vec2 normal = vec2(-span.y, span.x) / pixels;
  // One extra pixel each side leaves room for a soft edge.
  float halfWidth = aStyle.w * uPixelScale * 0.5 + 1.0;
  vec2 position = mix(source, target, along) + normal * side * halfWidth;
  gl_Position = vec4(position / (uResolution * 0.5), 0.0, 1.0);

  float glow = flash(aStyle.z);
  float light = aStyle.y + (0.12 + aStyle.y) * 1.6 * glow;
  vColor = tint(aStyle.x) * light * uIntensity;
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
  float falloff = smoothstep(1.0, 0.25, abs(vSide));
  // A bright head about 14 pixels long travelling down the edge.
  float distanceToHead = abs(vAlong - vPulse) * vLength;
  float inFlight = step(0.0, vPulse) * step(vPulse, 1.3);
  float pulse = inFlight * smoothstep(14.0, 0.0, distanceToHead);
  outColor = vec4(vColor * falloff * (1.0 + 2.5 * pulse), 1.0);
}
`;
