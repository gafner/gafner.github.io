// The painting, as one growing list of triangles in the order they were laid
// down. Later marks cover earlier ones, as paint does. Nothing is ever redrawn
// or animated: a mark is made once, and the camera pulling back does the rest.

export const VERTEX_FLOATS = 6; // x, y, red, green, blue, cover

export type Colour = readonly [number, number, number];

export const GROUND: Colour = [0.914, 0.886, 0.816];
export const BLACK: Colour = [0.07, 0.07, 0.08];
export const GRAPHITE: Colour = [0.33, 0.32, 0.33];
export const RED: Colour = [0.82, 0.16, 0.12];
export const YELLOW: Colour = [0.96, 0.77, 0.05];
export const BLUE: Colour = [0.1, 0.29, 0.63];
export const GREEN: Colour = [0.06, 0.54, 0.29];
export const ORANGE: Colour = [0.93, 0.42, 0.07];
export const WHITE: Colour = [0.97, 0.96, 0.93];
export const VIOLET: Colour = [0.42, 0.22, 0.55];
export const OCHRE: Colour = [0.8, 0.58, 0.05];

// Cover above 1 is solid paint; below 1 the mark breaks up on the grain of
// the canvas, like crayon or a dry brush.
export const SOLID = 1.3;

export type Painting = {
	vertices: Float32Array;
	// Number of floats in use.
	used: number;
	// Floats already sent to the GPU; reset to 0 when everything must be resent.
	sent: number;
};

export const createPainting = (vertexCapacity: number): Painting => ({
	vertices: new Float32Array(vertexCapacity * VERTEX_FLOATS),
	used: 0,
	sent: 0,
});

const pushVertex = (
	painting: Painting,
	pointX: number,
	pointY: number,
	colour: Colour,
	cover: number,
): void => {
	if (painting.used + VERTEX_FLOATS > painting.vertices.length) return;
	painting.vertices.set(
		[pointX, pointY, colour[0], colour[1], colour[2], cover],
		painting.used,
	);
	painting.used += VERTEX_FLOATS;
};

// A flat, hard-edged shape. The corners must form a convex polygon.
export const fillShape = (
	painting: Painting,
	cornerXs: readonly number[],
	cornerYs: readonly number[],
	colour: Colour,
): void => {
	for (let corner = 1; corner < cornerXs.length - 1; corner += 1) {
		for (const index of [0, corner, corner + 1]) {
			pushVertex(
				painting,
				cornerXs[index] ?? 0,
				cornerYs[index] ?? 0,
				colour,
				SOLID,
			);
		}
	}
};

const pushQuad = (
	painting: Painting,
	fromX: number,
	fromY: number,
	toX: number,
	toY: number,
	halfWidth: number,
	colour: Colour,
	cover: number,
): void => {
	const spanX = toX - fromX;
	const spanY = toY - fromY;
	const length = Math.hypot(spanX, spanY);
	if (length === 0) return;
	const alongX = (spanX / length) * halfWidth * 0.6;
	const alongY = (spanY / length) * halfWidth * 0.6;
	const sideX = (-spanY / length) * halfWidth;
	const sideY = (spanX / length) * halfWidth;
	const startX = fromX - alongX;
	const startY = fromY - alongY;
	const endX = toX + alongX;
	const endY = toY + alongY;
	const corners: readonly (readonly [number, number])[] = [
		[startX - sideX, startY - sideY],
		[startX + sideX, startY + sideY],
		[endX + sideX, endY + sideY],
		[startX - sideX, startY - sideY],
		[endX + sideX, endY + sideY],
		[endX - sideX, endY - sideY],
	];
	for (const [cornerX, cornerY] of corners) {
		pushVertex(painting, cornerX, cornerY, colour, cover);
	}
};

// A clean line of even width through the given points, as printed.
export const drawLine = (
	painting: Painting,
	pointXs: readonly number[],
	pointYs: readonly number[],
	width: number,
	colour: Colour,
): void => {
	for (let point = 1; point < pointXs.length; point += 1) {
		pushQuad(
			painting,
			pointXs[point - 1] ?? 0,
			pointYs[point - 1] ?? 0,
			pointXs[point] ?? 0,
			pointYs[point] ?? 0,
			width * 0.5,
			colour,
			SOLID,
		);
	}
};

// A line through the given points as a hand would draw it: it wanders off
// the true line, and the pressure changes along the way.
export const drawStroke = (
	painting: Painting,
	pointXs: readonly number[],
	pointYs: readonly number[],
	width: number,
	colour: Colour,
	cover: number,
	random: () => number,
): void => {
	// Where the hand actually is, reassigned after every short piece.
	let handX = pointXs[0] ?? 0;
	let handY = pointYs[0] ?? 0;
	for (let point = 1; point < pointXs.length; point += 1) {
		const fromX = pointXs[point - 1] ?? 0;
		const fromY = pointYs[point - 1] ?? 0;
		const toX = pointXs[point] ?? 0;
		const toY = pointYs[point] ?? 0;
		const length = Math.hypot(toX - fromX, toY - fromY);
		const pieces = Math.min(Math.max(Math.ceil(length / (width * 14)), 1), 6);
		for (let piece = 1; piece <= pieces; piece += 1) {
			const share = piece / pieces;
			const nextX =
				fromX + (toX - fromX) * share + (random() - 0.5) * width * 1.1;
			const nextY =
				fromY + (toY - fromY) * share + (random() - 0.5) * width * 1.1;
			pushQuad(
				painting,
				handX,
				handY,
				nextX,
				nextY,
				width * 0.5 * (0.7 + 0.6 * random()),
				colour,
				cover,
			);
			handX = nextX;
			handY = nextY;
		}
	}
};

// Several turns of a loop that never closes on itself.
export const drawLoops = (
	painting: Painting,
	centerX: number,
	centerY: number,
	radius: number,
	width: number,
	colour: Colour,
	random: () => number,
): void => {
	const turns = 2.7;
	const steps = 44;
	const start = random() * 2 * Math.PI;
	const squash = 0.7 + 0.3 * random();
	const pointXs: number[] = [];
	const pointYs: number[] = [];
	for (let step = 0; step <= steps; step += 1) {
		const angle = start + (step / steps) * turns * 2 * Math.PI;
		const reach = radius * (0.8 + 0.25 * (step / steps) + 0.12 * random());
		pointXs.push(centerX + reach * Math.cos(angle));
		pointYs.push(centerY + reach * squash * Math.sin(angle));
	}
	drawStroke(painting, pointXs, pointYs, width, colour, 0.85, random);
};

// Capitals and digits as a few straight strokes each, on a box 1 wide and
// 2 tall. Each stroke is a flat list of x, y pairs.
const GLYPHS: Readonly<Record<string, readonly (readonly number[])[]>> = {
	"0": [[0, 0, 1, 0, 1, 2, 0, 2, 0, 0]],
	"1": [[0.2, 1.5, 0.55, 2, 0.55, 0]],
	"2": [[0, 2, 1, 2, 1, 1, 0, 1, 0, 0, 1, 0]],
	"3": [
		[0, 2, 1, 2, 1, 0, 0, 0],
		[0.3, 1, 1, 1],
	],
	"4": [
		[0, 2, 0, 1, 1, 1],
		[1, 2, 1, 0],
	],
	"5": [[1, 2, 0, 2, 0, 1, 1, 1, 1, 0, 0, 0]],
	"6": [[1, 2, 0, 2, 0, 0, 1, 0, 1, 1, 0, 1]],
	"7": [[0, 2, 1, 2, 0.4, 0]],
	"8": [
		[0, 0, 1, 0, 1, 2, 0, 2, 0, 0],
		[0, 1, 1, 1],
	],
	"9": [[1, 0, 1, 2, 0, 2, 0, 1, 1, 1]],
	A: [
		[0, 0, 0.5, 2, 1, 0],
		[0.2, 0.8, 0.8, 0.8],
	],
	B: [[0, 0, 0, 2, 0.8, 2, 0.8, 1, 0, 1, 1, 1, 1, 0, 0, 0]],
	C: [[1, 2, 0, 2, 0, 0, 1, 0]],
	D: [[0, 0, 0, 2, 0.7, 2, 1, 1.5, 1, 0.5, 0.7, 0, 0, 0]],
	E: [
		[1, 2, 0, 2, 0, 0, 1, 0],
		[0, 1, 0.7, 1],
	],
	F: [
		[1, 2, 0, 2, 0, 0],
		[0, 1, 0.7, 1],
	],
	G: [[1, 2, 0, 2, 0, 0, 1, 0, 1, 1, 0.5, 1]],
	H: [
		[0, 0, 0, 2],
		[1, 0, 1, 2],
		[0, 1, 1, 1],
	],
	I: [[0.5, 0, 0.5, 2]],
	J: [[1, 2, 1, 0, 0, 0, 0, 0.6]],
	K: [
		[0, 0, 0, 2],
		[1, 2, 0, 1, 1, 0],
	],
	L: [[0, 2, 0, 0, 1, 0]],
	M: [[0, 0, 0, 2, 0.5, 1, 1, 2, 1, 0]],
	N: [[0, 0, 0, 2, 1, 0, 1, 2]],
	O: [[0, 0, 1, 0, 1, 2, 0, 2, 0, 0]],
	P: [[0, 0, 0, 2, 1, 2, 1, 1, 0, 1]],
	Q: [
		[0, 0, 1, 0, 1, 2, 0, 2, 0, 0],
		[0.6, 0.5, 1.1, -0.1],
	],
	R: [
		[0, 0, 0, 2, 1, 2, 1, 1, 0, 1],
		[0.4, 1, 1, 0],
	],
	S: [[1, 2, 0, 2, 0, 1, 1, 1, 1, 0, 0, 0]],
	T: [
		[0, 2, 1, 2],
		[0.5, 2, 0.5, 0],
	],
	U: [[0, 2, 0, 0, 1, 0, 1, 2]],
	V: [[0, 2, 0.5, 0, 1, 2]],
	W: [[0, 2, 0.25, 0, 0.5, 1, 0.75, 0, 1, 2]],
	X: [
		[0, 0, 1, 2],
		[0, 2, 1, 0],
	],
	Y: [
		[0, 2, 0.5, 1, 1, 2],
		[0.5, 1, 0.5, 0],
	],
	Z: [[0, 2, 1, 2, 0, 0, 1, 0]],
};

// Scrawls capitals, digits and spaces with the lower left corner at the
// given point, and returns the width taken.
export const drawText = (
	painting: Painting,
	text: string,
	left: number,
	bottom: number,
	height: number,
	colour: Colour,
	random: () => number,
): number => {
	const unit = height / 2;
	const characters = [...text];
	characters.forEach((character, place) => {
		const strokes = GLYPHS[character] ?? [];
		const glyphLeft = left + place * unit * 1.5;
		// Each character leans and sits a little differently.
		const lean = (random() - 0.5) * 0.3;
		const lift = (random() - 0.5) * unit * 0.3;
		for (const stroke of strokes) {
			const pointXs: number[] = [];
			const pointYs: number[] = [];
			for (let index = 0; index < stroke.length; index += 2) {
				const across = stroke[index] ?? 0;
				const up = stroke[index + 1] ?? 0;
				pointXs.push(glyphLeft + (across + lean * up) * unit);
				pointYs.push(bottom + lift + up * unit);
			}
			drawStroke(painting, pointXs, pointYs, unit * 0.2, colour, 0.9, random);
		}
	});
	return characters.length * unit * 1.5;
};

export const drawNumber = (
	painting: Painting,
	value: number,
	left: number,
	bottom: number,
	height: number,
	colour: Colour,
	random: () => number,
): number =>
	drawText(
		painting,
		String(Math.floor(value)),
		left,
		bottom,
		height,
		colour,
		random,
	);

// A flat shape with any simple outline, cut into triangles by ear clipping.
export const fillOutline = (
	painting: Painting,
	outlineXs: readonly number[],
	outlineYs: readonly number[],
	colour: Colour,
): void => {
	const area = outlineXs.reduce((sum, pointX, index) => {
		const next = (index + 1) % outlineXs.length;
		return (
			sum +
			pointX * (outlineYs[next] ?? 0) -
			(outlineXs[next] ?? 0) * (outlineYs[index] ?? 0)
		);
	}, 0);
	// Corner indices still to be cut off, kept counter-clockwise.
	const left = outlineXs.map((_unused, index) => index);
	if (area < 0) left.reverse();
	const cross = (first: number, second: number, third: number): number =>
		((outlineXs[second] ?? 0) - (outlineXs[first] ?? 0)) *
			((outlineYs[third] ?? 0) - (outlineYs[first] ?? 0)) -
		((outlineYs[second] ?? 0) - (outlineYs[first] ?? 0)) *
			((outlineXs[third] ?? 0) - (outlineXs[first] ?? 0));
	const isEar = (place: number): boolean => {
		const before = left[(place + left.length - 1) % left.length] ?? 0;
		const here = left[place] ?? 0;
		const after = left[(place + 1) % left.length] ?? 0;
		if (cross(before, here, after) <= 0) return false;
		return left.every(
			(other) =>
				other === before ||
				other === here ||
				other === after ||
				cross(before, here, other) < 0 ||
				cross(here, after, other) < 0 ||
				cross(after, before, other) < 0,
		);
	};
	while (left.length > 3) {
		const found = left.findIndex((_unused, place) => isEar(place));
		// A degenerate outline: cut any corner so the loop still ends.
		const place = Math.max(found, 0);
		const corners = [
			left[(place + left.length - 1) % left.length] ?? 0,
			left[place] ?? 0,
			left[(place + 1) % left.length] ?? 0,
		];
		fillShape(
			painting,
			corners.map((corner) => outlineXs[corner] ?? 0),
			corners.map((corner) => outlineYs[corner] ?? 0),
			colour,
		);
		left.splice(place, 1);
	}
	fillShape(
		painting,
		left.map((corner) => outlineXs[corner] ?? 0),
		left.map((corner) => outlineYs[corner] ?? 0),
		colour,
	);
};

// Shrinks every coordinate by a factor and drops the triangles that have
// become too small and too close to the origin to see.
export const shrinkAndPrune = (
	painting: Painting,
	factor: number,
	keepBeyond: number,
): void => {
	const triangle = VERTEX_FLOATS * 3;
	const { vertices } = painting;
	// Write position, advanced only for triangles that are kept.
	let kept = 0;
	for (let read = 0; read < painting.used; read += triangle) {
		const reach = Math.max(
			Math.hypot(vertices[read] ?? 0, vertices[read + 1] ?? 0),
			Math.hypot(
				vertices[read + VERTEX_FLOATS] ?? 0,
				vertices[read + VERTEX_FLOATS + 1] ?? 0,
			),
			Math.hypot(
				vertices[read + 2 * VERTEX_FLOATS] ?? 0,
				vertices[read + 2 * VERTEX_FLOATS + 1] ?? 0,
			),
		);
		if (reach * factor < keepBeyond) continue;
		vertices.copyWithin(kept, read, read + triangle);
		for (let corner = 0; corner < 3; corner += 1) {
			const offset = kept + corner * VERTEX_FLOATS;
			vertices[offset] = (vertices[offset] ?? 0) * factor;
			vertices[offset + 1] = (vertices[offset + 1] ?? 0) * factor;
		}
		kept += triangle;
	}
	painting.used = kept;
	painting.sent = 0;
};
