// All GLSL lives here. Every particle is only a vertex id. Its position is a
// closed-form function of (id, time), so nothing is simulated or stored:
// any moment can be drawn directly, and a transition is a mix of two patterns.

export const PARTICLE_ROWS = 512;
export const PARTICLE_COLUMNS = 512;
export const PARTICLE_COUNT = PARTICLE_ROWS * PARTICLE_COLUMNS;

export const PARTICLE_VERTEX = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;

uniform sampler2D uTrajectories;
uniform int uPatternA;
uniform int uPatternB;
uniform float uTimeA;
uniform float uTimeB;
uniform float uMix;
uniform vec3 uPaletteA;
uniform vec3 uPaletteB;
uniform float uGainA;
uniform float uGainB;
uniform vec2 uOrbit;
uniform float uDistance;
uniform float uAspect;
uniform float uPointSize;
uniform float uIntensity;

out vec3 vColor;

const float PI = 3.14159265359;
const float TAU = 6.28318530718;
const float ROWS = ${PARTICLE_ROWS}.0;
const float COLUMNS = ${PARTICLE_COLUMNS}.0;

uint pcg(uint value) {
  uint state = value * 747796405u + 2891336453u;
  uint word = ((state >> ((state >> 28u) + 4u)) ^ state) * 277803737u;
  return (word >> 22u) ^ word;
}

vec4 hash4(uint seed) {
  uint first = pcg(seed);
  uint second = pcg(first);
  uint third = pcg(second);
  uint fourth = pcg(third);
  return vec4(first, second, third, fourth) / 4294967295.0;
}

// Uniform point inside the unit ball.
vec3 ballPoint(vec3 rnd) {
  float height = rnd.x * 2.0 - 1.0;
  float angle = rnd.y * TAU;
  float ring = sqrt(1.0 - height * height);
  return vec3(ring * cos(angle), ring * sin(angle), height) * pow(rnd.z, 1.0 / 3.0);
}

float endFade(float progress) {
  return smoothstep(0.0, 0.04, progress) * smoothstep(1.0, 0.9, progress);
}

// A bundle of damped three-axis pendulum curves. Each fiber is slightly
// detuned, so the bundle fans out into a ribbon that slowly precesses.
vec4 harmonograph(float along, float across, vec4 rnd, float time) {
  float progress = fract(along + rnd.x / COLUMNS + time / 45.0);
  float clumped = progress + 0.003 * sin(TAU * (9.0 * along - 0.25 * time));
  float phase = clumped * TAU * 9.0;
  float detune = 1.0 + 0.012 * across + 0.003 * sin(0.07 * time);
  float damping = exp(-1.9 * clumped);
  vec3 position = vec3(
    sin(2.0 * detune * phase + 0.11 * time) + 0.35 * sin(3.0 * phase),
    sin(3.0 * phase / detune + 1.3 + 0.07 * time) + 0.35 * cos(2.0 * phase),
    sin(5.0 * detune * phase + 0.5) * 0.9
  ) * damping * 0.72;
  return vec4(position, endFade(progress));
}

vec4 attractor(int firstRow, float period, float along, float across, vec4 rnd, float time) {
  float progress = fract(along + rnd.x / COLUMNS + time / period);
  float column = progress * 1022.0;
  int row = firstRow + int(across * 255.99);
  vec3 before = texelFetch(uTrajectories, ivec2(int(column), row), 0).xyz;
  vec3 after = texelFetch(uTrajectories, ivec2(int(column) + 1, row), 0).xyz;
  vec3 position = mix(before, after, fract(column)) + ballPoint(rnd.yzw) * 0.004;
  return vec4(position, endFade(progress));
}

// Fibers of the Hopf map over three latitude circles of S2, projected
// stereographically from S3. The base circles tumble, so the nested tori
// of linked circles turn through each other.
vec4 hopf(float along, int row, vec4 rnd, float time) {
  int latitude = row % 3;
  float polar = latitude == 0 ? 0.6 : (latitude == 1 ? 1.3 : 2.2);
  float azimuth = TAU * float(row / 3) / 170.0;
  vec3 base = vec3(sin(polar) * cos(azimuth), sin(polar) * sin(azimuth), cos(polar));
  float tumble = 0.17 * time;
  base = vec3(
    base.x,
    base.y * cos(tumble) - base.z * sin(tumble),
    base.y * sin(tumble) + base.z * cos(tumble)
  );
  float basePolar = acos(clamp(base.z, -1.0, 1.0));
  float baseAzimuth = atan(base.y, base.x);
  float fiber = TAU * fract(along + rnd.x / COLUMNS + 0.03 * time);
  vec2 first = cos(basePolar * 0.5) * vec2(cos(fiber), sin(fiber));
  vec2 second = sin(basePolar * 0.5) * vec2(cos(fiber + baseAzimuth), sin(fiber + baseAzimuth));
  float pole = 1.0 - second.y;
  vec3 position = vec3(first.x, first.y, second.x) / max(pole, 0.05) * 0.42;
  return vec4(position, smoothstep(0.1, 0.3, pole));
}

// Golden-angle lattice on a shallow dome, the packing of a sunflower head.
// The divergence angle drifts a hair off the golden ratio, which is enough
// to make the visible spirals unwind and rewind.
vec4 phyllotaxis(int particle, vec4 rnd, float time) {
  const float SITES = 2048.0;
  float site = float(particle % 2048);
  float radius = sqrt((site + 0.5) / SITES);
  float turns = fract(site * 0.381966) + site * 0.0006 * sin(0.2 * time);
  float angle = TAU * turns + 0.05 * time;
  float ripple = 0.03 * sin(TAU * (2.5 * radius - 0.25 * time));
  float height = 0.4 * (1.0 - radius * radius) - 0.2 + ripple;
  vec3 position = vec3(radius * cos(angle), height, radius * sin(angle)) * 1.05;
  float grain = 0.004 + 0.011 * radius;
  return vec4(position + ballPoint(rnd.xyz) * grain, 1.0);
}

// 32 pendulums whose frequencies form an arithmetic progression. They drift
// out of phase into travelling waves and realign after one full cycle.
vec4 pendulumWave(int row, vec4 rnd, float time) {
  float index = float(row % 32);
  float swings = 40.0 + index;
  float theta = 0.5 * cos(TAU * swings * time / 60.0);
  float cord = 1.45 * (40.0 / swings) * (40.0 / swings);
  vec3 pivot = vec3((index / 31.0 - 0.5) * 2.2, 0.75, 0.0);
  bool onCord = rnd.x < 0.2;
  float reach = onCord ? rnd.y : 1.0;
  vec3 scatter = onCord ? vec3(0.0) : ballPoint(rnd.yzw) * 0.022;
  vec3 position = pivot + cord * reach * vec3(0.0, -cos(theta), sin(theta)) + scatter;
  return vec4(position, onCord ? 0.25 : 1.0);
}

const vec2 PLATE_MODES[6] = vec2[6](
  vec2(1.0, 2.0), vec2(2.0, 3.0), vec2(1.0, 4.0),
  vec2(3.0, 4.0), vec2(2.0, 5.0), vec2(3.0, 5.0)
);

// Returns (value, d/dx, d/dy) of one plate mode.
vec3 plateMode(vec2 mode, vec2 point) {
  float cosNx = cos(mode.x * PI * point.x);
  float cosMx = cos(mode.y * PI * point.x);
  float cosNy = cos(mode.x * PI * point.y);
  float cosMy = cos(mode.y * PI * point.y);
  float sinNx = sin(mode.x * PI * point.x);
  float sinMx = sin(mode.y * PI * point.x);
  float sinNy = sin(mode.x * PI * point.y);
  float sinMy = sin(mode.y * PI * point.y);
  return vec3(
    cosNx * cosMy - cosMx * cosNy,
    PI * (-mode.x * sinNx * cosMy + mode.y * sinMx * cosNy),
    PI * (-mode.y * cosNx * sinMy + mode.x * cosMx * sinNy)
  );
}

// Sand on a vibrating plate: each grain takes one Newton step toward the
// nearest nodal line of the current mode, and shakes where the plate moves.
vec4 chladni(vec4 rnd, float time) {
  const float HOLD = 5.0;
  vec2 grid = rnd.xy * 2.0 - 1.0;
  int current = int(floor(time / HOLD)) % 6;
  float blend = smoothstep(0.55, 1.0, fract(time / HOLD));
  vec3 field = mix(
    plateMode(PLATE_MODES[current], grid),
    plateMode(PLATE_MODES[(current + 1) % 6], grid),
    blend
  );
  vec2 settled = grid - 0.9 * field.x * field.yz / (dot(field.yz, field.yz) + 2.0);
  float shake = abs(field.x) * 0.02;
  vec4 jitter = hash4(uint(gl_VertexID) + 7919u * uint(floor(time * 30.0)));
  settled += (jitter.xy - 0.5) * shake;
  return vec4(settled.x * 0.95, (jitter.z - 0.5) * shake, settled.y * 0.95, 1.0);
}

// Differential rotation: inner orbits are faster (Kepler's third law), so a
// straight bar of particles shears into ever tighter spiral arms.
vec4 kepler(vec4 rnd, float time) {
  float radius = 0.16 + 0.84 * sqrt(rnd.x);
  float arm = floor(rnd.y * 3.0) * TAU / 3.0;
  float spread = (rnd.z - 0.5) * (rnd.z - 0.5) * sign(rnd.z - 0.5) * 2.4;
  float angle = arm + spread + (time + 2.0) * 0.1 * pow(radius, -1.5);
  return vec4(radius * cos(angle), (rnd.w - 0.5) * 0.03, radius * sin(angle), 1.0);
}

vec4 evaluate(int pattern, float time, float along, float across, int row, vec4 rnd) {
  switch (pattern) {
    case 0: return harmonograph(along, across, rnd, time);
    case 1: return attractor(0, 22.0, along, across, rnd, time);
    case 2: return hopf(along, row, rnd, time);
    case 3: return phyllotaxis(gl_VertexID, rnd, time);
    case 4: return pendulumWave(row, rnd, time);
    case 5: return chladni(rnd, time);
    case 6: return attractor(256, 30.0, along, across, rnd, time);
    default: return kepler(rnd, time);
  }
}

vec3 palette(float shade, vec3 phase) {
  return 0.52 + 0.48 * cos(TAU * (shade + phase));
}

void main() {
  int row = gl_VertexID / ${PARTICLE_COLUMNS};
  int column = gl_VertexID % ${PARTICLE_COLUMNS};
  float across = float(row) / ROWS;
  float along = float(column) / COLUMNS;
  vec4 rnd = hash4(uint(gl_VertexID));

  vec4 placed = evaluate(uPatternA, uTimeA, along, across, row, rnd);
  float shade = across * 0.3 + along * 0.22;
  vec3 color = palette(shade, uPaletteA) * uGainA;

  if (uMix > 0.0) {
    // The transition sweeps along each fiber as a wave, and bulges outward
    // midway so straight-line paths do not all collapse through the centre.
    float ease = smoothstep(0.0, 1.0, clamp(uMix * 1.7 - along * 0.7, 0.0, 1.0));
    vec4 next = evaluate(uPatternB, uTimeB, along, across, row, rnd);
    placed = mix(placed, next, ease);
    placed.xyz += sin(PI * ease) * ballPoint(rnd.wzy) * 0.18;
    color = mix(color, palette(shade, uPaletteB) * uGainB, ease);
  }

  vec3 position = placed.xyz;
  float cosYaw = cos(uOrbit.x);
  float sinYaw = sin(uOrbit.x);
  position = vec3(
    position.x * cosYaw + position.z * sinYaw,
    position.y,
    position.z * cosYaw - position.x * sinYaw
  );
  float cosPitch = cos(uOrbit.y);
  float sinPitch = sin(uOrbit.y);
  position = vec3(
    position.x,
    position.y * cosPitch - position.z * sinPitch,
    position.y * sinPitch + position.z * cosPitch
  );
  float depth = uDistance - position.z;
  const float FOCAL = 2.6;
  gl_Position = vec4(position.x * FOCAL / uAspect, position.y * FOCAL, 0.0, depth);
  gl_PointSize = uPointSize;
  // Nearer particles are brighter, which reads as depth without resizing.
  float nearness = clamp(uDistance / depth, 0.6, 1.6);
  vColor = color * placed.w * uIntensity * nearness * nearness;
}
`;

export const PARTICLE_FRAGMENT = `#version 300 es
precision highp float;

in vec3 vColor;
out vec4 outColor;

void main() {
  float falloff = smoothstep(0.5, 0.1, length(gl_PointCoord - 0.5));
  outColor = vec4(vColor * falloff, 1.0);
}
`;

export const SCREEN_VERTEX = `#version 300 es
precision highp float;

out vec2 vUv;

void main() {
  vec2 corner = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  vUv = corner;
  gl_Position = vec4(corner * 2.0 - 1.0, 0.0, 1.0);
}
`;

// Copies the previous frame, dimmed, so particles leave fading trails.
export const FADE_FRAGMENT = `#version 300 es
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

export const COMPOSITE_FRAGMENT = `#version 300 es
precision highp float;
precision highp sampler2D;

uniform sampler2D uSource;
in vec2 vUv;
out vec4 outColor;

void main() {
  vec3 light = texture(uSource, vUv).rgb;
  vec3 mapped = 1.0 - exp(-light);
  float vignette = smoothstep(1.25, 0.35, length(vUv - 0.5) * 1.6);
  vec3 background = vec3(0.0012, 0.0014, 0.0026);
  outColor = vec4(pow(background + mapped * vignette, vec3(1.0 / 2.2)), 1.0);
}
`;
