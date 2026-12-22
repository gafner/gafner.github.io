// Compiles Natural Earth roads into a compact routable network of one region:
// the contiguous United States by state, or Europe by country.
//   node build-roads.mjs <usa|europe> <roads basename> <areas basename> <out file> [tolerance km]
import { writeFileSync } from "node:fs";
import { forEachLine, readShapes, readTable } from "./shp.mjs";

const [regionName, roadsBase, statesBase, outFile, toleranceArg] =
	process.argv.slice(2);
const TOLERANCE_KM = Number(toleranceArg ?? 1.5);
const RADIANS = Math.PI / 180;
const EARTH_KM = 6371;

// Per region: the two standard parallels, central meridian and origin
// latitude of its Albers projection, and the box of longitudes and latitudes
// (west, south, east, north) everything must start in.
const REGIONS = {
	usa: {
		projection: [29.5, 45.5, -96, 37.5],
		box: [-125.5, 24, -66, 50],
		// State datasets were digitised separately and miss each other by
		// about ten metres at the borders; snapping to 30 m joins them.
		snap: 3e-4,
		fastSnap: 3e-4,
	},
	europe: {
		projection: [43, 62, 10, 52],
		box: [-11, 34.5, 41, 71.5],
		// About 400 m: folds divided roads and roundabouts into single lines,
		// which keeps a continent small enough to send to a browser.
		snap: 4e-3,
		// About a km: both carriageways of a motorway become one line.
		fastSnap: 1e-2,
	},
};
const region = REGIONS[regionName];
if (!region) throw new Error(`unknown region ${regionName}`);
const european = regionName === "europe";
const SNAP = region.snap;

// Albers equal-area conic.
const project = (lon, lat) => {
	const first = region.projection[0] * RADIANS,
		second = region.projection[1] * RADIANS,
		meridian = region.projection[2] * RADIANS,
		origin = region.projection[3] * RADIANS;
	const cone = (Math.sin(first) + Math.sin(second)) / 2;
	const constant = Math.cos(first) ** 2 + 2 * cone * Math.sin(first);
	const radius =
		(EARTH_KM * Math.sqrt(constant - 2 * cone * Math.sin(lat * RADIANS))) /
		cone;
	const originRadius =
		(EARTH_KM * Math.sqrt(constant - 2 * cone * Math.sin(origin))) / cone;
	const turn = cone * (lon * RADIANS - meridian);
	return [radius * Math.sin(turn), originRadius - radius * Math.cos(turn)];
};
const inLower48 = (lon, lat) =>
	lon > region.box[0] &&
	lon < region.box[2] &&
	lat > region.box[1] &&
	lat < region.box[3];

const nodeIds = new Map();
const xs = [],
	ys = [];
// Freeways are only ever drawn, never driven, so they get nodes of their
// own, apart from the ordinary roads, and may be snapped more coarsely.
const FAST_NODES = 2 ** 45;
const nodeOf = (lon, lat, fast) => {
	const snap = fast ? region.fastSnap : SNAP;
	const name =
		Math.round((lon + 130) / snap) * 1048576 +
		Math.round((lat - 20) / snap) +
		fast * FAST_NODES;
	const known = nodeIds.get(name);
	if (known !== undefined) return known;
	const [pointX, pointY] = project(lon, lat);
	nodeIds.set(name, xs.length);
	xs.push(pointX);
	ys.push(pointY);
	return xs.length - 1;
};

const linkFrom = [],
	linkTo = [],
	linkKind = [];
// The areas of the map, in the order of the outlines file: the states of
// the lower 48, or the countries of Europe. Russia is left out: its outline
// runs to the Pacific.
const stateRows = readTable(`${statesBase}.dbf`);
const stateShapes = readShapes(`${statesBase}.shp`);
const states = [];
const stateRings = [];
stateRows.forEach((row, index) => {
	const wanted = european
		? row.CONTINENT === "Europe" && row.NAME !== "Russia"
		: row.iso_a2 === "US";
	if (!wanted) return;
	const parts = stateShapes[index].filter((part) =>
		inLower48(part[0], part[1]),
	);
	if (parts.length === 0) return;
	stateRings.push(parts);
	states.push(
		european
			? { name: row.NAME, postal: row.ISO_A2_EH }
			: { name: row.name, postal: row.postal },
	);
});
const stateByName = new Map(states.map((state, index) => [state.name, index]));
const NO_STATE = states.length;

// A kind is everything a stretch of road is known by: its area, its class,
// its route number and whether it is a freeway. Roads are cut where it changes.
const CLASSES = ["Other", "State", "Federal", "Interstate"];
const FERRY_CLASS = 4;
const kindIds = new Map();
const kinds = [];
const kindOf = (state, roadClass, number, fast) => {
	const name = `${state}|${roadClass}|${number}|${fast}`;
	const known = kindIds.get(name);
	if (known !== undefined) return known;
	kindIds.set(name, kinds.length);
	kinds.push([state, roadClass, number, fast]);
	return kinds.length - 1;
};

// What a row of the roads table says about its road, or null to leave the
// road out: class, route number and freeway flag, and the state where the
// table names one.
const describeAmerican = (row) => {
	if (row.country !== "United States") return null;
	if (["Ferry", "Winter", "Trail", "Unpaved"].includes(row.type)) return null;
	const fast =
		row.type === "Freeway" ||
		row.type === "Tollway" ||
		row.class === "Interstate"
			? 1
			: 0;
	return {
		state: stateByName.get(row.state) ?? NO_STATE,
		roadClass: Math.max(CLASSES.indexOf(row.class), 0),
		number: row.number,
		fast,
	};
};
// In Europe the roads come from OpenStreetMap, one GeoJSON line per way.
// Class 2 is an E road and class 1 a national road; car ferries are kept so
// that the islands and Scandinavia stay joined to the rest.
// Only true motorways are off limits: expressways (motorroad) often carry the
// one tunnel or dam into a region, as around Amsterdam.
const describeEuropean = (tags) => {
	if (tags.route === "ferry") {
		if (tags.motor_vehicle === "no" || tags.motorcar === "no") return null;
		return { roadClass: FERRY_CLASS, number: "", fast: 0, name: tags.name };
	}
	const first = (list) => (list ?? "").split(";")[0].replace(/\s+/g, "");
	const international = first(tags.int_ref);
	const national = first(tags.ref);
	const european = international.startsWith("E");
	return {
		roadClass: european ? 2 : national ? 1 : 0,
		number: european ? international : national,
		fast: tags.highway === "motorway" ? 1 : 0,
		name: tags.name,
	};
};

// The area a point lies in, for tables that do not name it.
const ringBoxes = stateRings.map((parts) =>
	parts.map((part) => {
		const box = [Infinity, Infinity, -Infinity, -Infinity];
		for (let point = 0; point < part.length; point += 2) {
			box[0] = Math.min(box[0], part[point]);
			box[1] = Math.min(box[1], part[point + 1]);
			box[2] = Math.max(box[2], part[point]);
			box[3] = Math.max(box[3], part[point + 1]);
		}
		return box;
	}),
);
const insideRing = (part, lon, lat) => {
	let inside = false;
	for (let point = 0; point < part.length - 2; point += 2) {
		const crosses =
			part[point + 1] > lat !== part[point + 3] > lat &&
			lon <
				part[point] +
					((lat - part[point + 1]) * (part[point + 2] - part[point])) /
						(part[point + 3] - part[point + 1]);
		if (crosses) inside = !inside;
	}
	return inside;
};
const areaAt = (lon, lat) =>
	stateRings.findIndex((parts, state) =>
		parts.some((part, ring) => {
			const box = ringBoxes[state][ring];
			return (
				lon >= box[0] &&
				lon <= box[2] &&
				lat >= box[1] &&
				lat <= box[3] &&
				insideRing(part, lon, lat)
			);
		}),
	);

// The name of each link, as an index into the list of names; 0 is none.
const linkName = [];
const nameIds = new Map([["", 0]]);
const nameOf = (name = "") => {
	const known = nameIds.get(name);
	if (known !== undefined) return known;
	nameIds.set(name, nameIds.size);
	return nameIds.size - 1;
};
// Both carriageways of a divided road snap to the same nodes; one is enough.
const linked = new Set();

const addPart = (described, part) => {
	if (!inLower48(part[0], part[1])) return;
	const { roadClass, number, fast } = described;
	const name = nameOf(described.name);
	for (let point = 2; point < part.length; point += 2) {
		const from = nodeOf(part[point - 2], part[point - 1], fast);
		const to = nodeOf(part[point], part[point + 1], fast);
		if (from === to) continue;
		const pair = Math.min(from, to) * 67108864 + Math.max(from, to);
		if (linked.has(pair)) continue;
		// A European road is in whatever country its middle is in, and is
		// dropped outside all of them unless it is a ferry.
		const found =
			described.state ??
			areaAt(
				(part[point - 2] + part[point]) / 2,
				(part[point - 1] + part[point + 1]) / 2,
			);
		if (found < 0 && roadClass !== FERRY_CLASS) continue;
		linked.add(pair);
		linkFrom.push(from);
		linkTo.push(to);
		linkKind.push(
			kindOf(found < 0 ? NO_STATE : found, roadClass, number, fast),
		);
		linkName.push(name);
	}
};

const readAmerican = () => {
	const rows = readTable(`${roadsBase}.dbf`);
	const shapes = readShapes(`${roadsBase}.shp`);
	rows.forEach((row, index) => {
		const described = describeAmerican(row);
		if (!described) return;
		for (const part of shapes[index]) addPart(described, part);
	});
};
// Ferries end on a quay, not on a main road: the ends of each are noted so
// they can be tied to the nearest road afterwards.
const ferryEnds = [];
const readEuropean = () => {
	forEachLine(roadsBase, (line) => {
		const way = JSON.parse(line.charCodeAt(0) === 30 ? line.slice(1) : line);
		if (way.geometry.type !== "LineString") return;
		const described = describeEuropean(way.properties);
		if (!described) return;
		const part = way.geometry.coordinates.flat();
		const before = linkFrom.length;
		addPart(described, part);
		if (described.roadClass !== FERRY_CLASS || linkFrom.length === before)
			return;
		ferryEnds.push(linkFrom[before], linkTo[linkTo.length - 1]);
	});
};
if (european) readEuropean();
if (!european) readAmerican();

// Tie each ferry end to the nearest road within reach.
const FERRY_REACH_KM = 12;
const tieFerries = () => {
	const cells = new Map();
	const cellOf = (pointX, pointY) =>
		Math.floor(pointX / FERRY_REACH_KM) * 100003 +
		Math.floor(pointY / FERRY_REACH_KM);
	const onRoad = new Uint8Array(xs.length);
	linkFrom.forEach((from, link) => {
		if (kinds[linkKind[link]][1] === FERRY_CLASS) return;
		onRoad[from] = 1;
		onRoad[linkTo[link]] = 1;
	});
	onRoad.forEach((flag, node) => {
		if (!flag) return;
		const cell = cellOf(xs[node], ys[node]);
		cells.set(cell, [...(cells.get(cell) ?? []), node]);
	});
	const ferryKind = kindOf(NO_STATE, FERRY_CLASS, "", 0);
	for (const end of new Set(ferryEnds)) {
		if (onRoad[end]) continue;
		let nearest = -1,
			nearestGap = FERRY_REACH_KM;
		for (const offX of [-FERRY_REACH_KM, 0, FERRY_REACH_KM])
			for (const offY of [-FERRY_REACH_KM, 0, FERRY_REACH_KM])
				for (const node of cells.get(cellOf(xs[end] + offX, ys[end] + offY)) ??
					[]) {
					const gap = Math.hypot(xs[node] - xs[end], ys[node] - ys[end]);
					if (gap >= nearestGap) continue;
					nearest = node;
					nearestGap = gap;
				}
		if (nearest < 0) continue;
		linkFrom.push(end);
		linkTo.push(nearest);
		linkKind.push(ferryKind);
		linkName.push(0);
	}
};
tieFerries();
const nodeCount = xs.length;

// Groups the nodes joined by the links that pass the test, and returns a
// lookup from node to group along with the largest group.
const groupNodes = (counts) => {
	const root = Int32Array.from({ length: nodeCount }, (_unused, node) => node);
	const find = (node) => {
		let top = node;
		while (root[top] !== top) top = root[top];
		while (root[node] !== top) {
			const next = root[node];
			root[node] = top;
			node = next;
		}
		return top;
	};
	const sizes = new Map();
	linkFrom.forEach((from, link) => {
		if (!counts(link)) return;
		root[find(from)] = find(linkTo[link]);
	});
	linkFrom.forEach((from, link) => {
		if (!counts(link)) return;
		sizes.set(find(from), (sizes.get(find(from)) ?? 0) + 1);
	});
	const largest = [...sizes].sort(
		(first, second) => second[1] - first[1],
	)[0][0];
	return { find, largest };
};

// Routes may not use freeways, so ordinary road that only a freeway joins
// to the rest can never be reached. Keep the largest piece of ordinary road.
const isSlow = (link) => kinds[linkKind[link]][3] === 0;
const slow = groupNodes(isSlow);
const reachable = linkFrom.map(
	(from, link) => !isSlow(link) || slow.find(from) === slow.largest,
);
for (const list of [linkFrom, linkTo, linkKind, linkName]) {
	const kept = list.filter((_unused, link) => reachable[link]);
	list.length = 0;
	for (const value of kept) list.push(value);
}

// Which leaves one piece of ordinary road, plus every freeway.
const { find, largest: mainRoot } = groupNodes(isSlow);

// Adjacency as (neighbour, link) pairs.
const adjacent = Array.from({ length: nodeCount }, () => []);
linkFrom.forEach((from, link) => {
	if (isSlow(link) && find(from) !== mainRoot) return;
	adjacent[from].push(linkTo[link], link);
	adjacent[linkTo[link]].push(from, link);
});

// A junction is anywhere a road ends, forks, or changes kind.
const isJunction = (node) => {
	const list = adjacent[node];
	if (list.length !== 4) return list.length > 0;
	return linkKind[list[1]] !== linkKind[list[3]] || list[0] === list[2];
};

const simplify = (points) => {
	const keep = new Uint8Array(points.length / 2);
	keep[0] = 1;
	keep[keep.length - 1] = 1;
	const stack = [[0, keep.length - 1]];
	while (stack.length > 0) {
		const [first, last] = stack.pop();
		const spanX = points[last * 2] - points[first * 2],
			spanY = points[last * 2 + 1] - points[first * 2 + 1];
		const span = Math.hypot(spanX, spanY) || 1;
		let worst = -1,
			worstGap = TOLERANCE_KM;
		for (let point = first + 1; point < last; point += 1) {
			const offX = points[point * 2] - points[first * 2],
				offY = points[point * 2 + 1] - points[first * 2 + 1];
			const gap =
				span === 1 && spanX === 0 && spanY === 0
					? Math.hypot(offX, offY)
					: Math.abs(offX * spanY - offY * spanX) / span;
			if (gap > worstGap) {
				worstGap = gap;
				worst = point;
			}
		}
		if (worst < 0) continue;
		keep[worst] = 1;
		stack.push([first, worst], [worst, last]);
	}
	const kept = [];
	keep.forEach((flag, point) => {
		if (flag) kept.push(points[point * 2], points[point * 2 + 1]);
	});
	return kept;
};

const junctionId = new Int32Array(nodeCount).fill(-1);
const junctions = [];
for (let node = 0; node < nodeCount; node += 1) {
	if (!isJunction(node)) continue;
	junctionId[node] = junctions.length;
	junctions.push(node);
}
const usedLink = new Uint8Array(linkFrom.length);
const allRoads = [];
for (const start of junctions) {
	const list = adjacent[start];
	for (let index = 0; index < list.length; index += 2) {
		if (usedLink[list[index + 1]]) continue;
		const points = [xs[start], ys[start]];
		let previous = start,
			current = list[index],
			link = list[index + 1],
			km = 0;
		const kind = linkKind[link];
		const nameKm = new Map();
		while (true) {
			usedLink[link] = 1;
			const stepKm = Math.hypot(
				xs[current] - xs[previous],
				ys[current] - ys[previous],
			);
			km += stepKm;
			nameKm.set(linkName[link], (nameKm.get(linkName[link]) ?? 0) + stepKm);
			points.push(xs[current], ys[current]);
			if (junctionId[current] >= 0) break;
			const around = adjacent[current];
			const onward = around[1] === link ? 2 : 0;
			previous = current;
			link = around[onward + 1];
			current = around[onward];
		}
		if (junctionId[current] === junctionId[start] && km < 2) continue;
		allRoads.push({
			from: junctionId[start],
			to: junctionId[current],
			kind,
			km,
			// The name most of its length goes by.
			name: [...nameKm].sort((first, second) => second[1] - first[1])[0][0],
			points: simplify(points),
		});
	}
}

// Where snapping left two roads of a kind between the same junctions (the
// two sides of a divided road, mostly), the shorter stands for both.
const shortest = new Map();
for (const road of allRoads) {
	const pair = `${Math.min(road.from, road.to)}|${Math.max(road.from, road.to)}|${road.kind}`;
	const known = shortest.get(pair);
	if (!known || road.km < known.km) shortest.set(pair, road);
}
const roads = [...shortest.values()];

// State outlines, each ring tagged with its state.
const rings = [];
const ringStates = [];
stateRings.forEach((parts, state) => {
	for (const part of parts) {
		const ring = [];
		for (let point = 0; point < part.length; point += 2)
			ring.push(...project(part[point], part[point + 1]));
		rings.push(ring);
		ringStates.push(state);
	}
});

// Where to write a state's name: the centroid of its largest ring.
const ringArea = (ring) => {
	let twice = 0;
	for (let point = 0; point < ring.length - 2; point += 2)
		twice += ring[point] * ring[point + 3] - ring[point + 2] * ring[point + 1];
	return twice / 2;
};
const ringCentroid = (ring) => {
	let sumX = 0,
		sumY = 0;
	for (let point = 0; point < ring.length - 2; point += 2) {
		const weight =
			ring[point] * ring[point + 3] - ring[point + 2] * ring[point + 1];
		sumX += (ring[point] + ring[point + 2]) * weight;
		sumY += (ring[point + 1] + ring[point + 3]) * weight;
	}
	const area = ringArea(ring);
	return [sumX / (6 * area), sumY / (6 * area)];
};
states.forEach((state, index) => {
	const own = rings.filter((_unused, ring) => ringStates[ring] === index);
	const largest = own.reduce((best, ring) =>
		Math.abs(ringArea(ring)) > Math.abs(ringArea(best)) ? ring : best,
	);
	state.center = ringCentroid(largest);
	state.areaKm2 = Math.round(Math.abs(ringArea(largest)));
});

// Colour the states so that no two joined by a road share a colour.
const borders = states.map(() => new Set());
const statesAt = junctions.map(() => new Set());
for (const road of roads) {
	const state = kinds[road.kind][0];
	if (state === NO_STATE) continue;
	statesAt[road.from].add(state);
	statesAt[road.to].add(state);
}
for (const meeting of statesAt)
	for (const first of meeting)
		for (const second of meeting)
			if (first !== second) borders[first].add(second);
const COLOURS = 6;
[...states.keys()]
	.sort((first, second) => borders[second].size - borders[first].size)
	.forEach((index) => {
		const taken = new Set(
			[...borders[index]].map((other) => states[other].colour),
		);
		const free = [...Array(COLOURS).keys()].filter(
			(colour) => !taken.has(colour),
		);
		// Among the free colours, take the one used least so far.
		const uses = (colour) =>
			states.filter((state) => state.colour === colour).length;
		states[index].colour =
			free.sort((first, second) => uses(first) - uses(second))[0] ?? 0;
	});

// Everything is stored as 16 bit steps across one bounding box.
const allX = [
	...junctions.map((node) => xs[node]),
	...rings.flatMap((ring) => ring.filter((_unused, index) => index % 2 === 0)),
];
const allY = [
	...junctions.map((node) => ys[node]),
	...rings.flatMap((ring) => ring.filter((_unused, index) => index % 2 === 1)),
];
const west = allX.reduce((low, value) => Math.min(low, value), Infinity),
	east = allX.reduce((high, value) => Math.max(high, value), -Infinity);
const south = allY.reduce((low, value) => Math.min(low, value), Infinity),
	north = allY.reduce((high, value) => Math.max(high, value), -Infinity);
const step = Math.max(east - west, north - south) / 65535;
const packX = (value) => Math.round((value - west) / step);
const packY = (value) => Math.round((value - south) / step);

const innerPoints = roads.reduce(
	(sum, road) => sum + road.points.length / 2 - 2,
	0,
);
const ringPoints = rings.reduce((sum, ring) => sum + ring.length / 2, 0);
// Only the names some road ended up with are sent, renumbered from 0 (none).
const allNames = [...nameIds.keys()];
const sentNames = [""];
const sentIds = new Map([[0, 0]]);
for (const road of roads) {
	if (sentIds.has(road.name)) continue;
	sentIds.set(road.name, sentNames.length);
	sentNames.push(allNames[road.name]);
}
const notes = Buffer.from(
	JSON.stringify({
		states: states.map((state) => ({
			name: state.name,
			postal: state.postal,
			colour: state.colour,
			x: packX(state.center[0]),
			y: packY(state.center[1]),
			areaKm2: state.areaKm2,
		})),
		projection: region.projection,
		// area index, class (0 other, 1 state or national, 2 US or E road,
		// 3 interstate, 4 ferry), route number, freeway flag
		kinds,
		names: sentNames,
	}),
);
const header = new Float32Array([
	west,
	south,
	step,
	junctions.length,
	roads.length,
	innerPoints,
	rings.length,
	ringPoints,
	notes.byteLength,
	0,
]);
const junctionXY = new Uint16Array(junctions.length * 2);
junctions.forEach((node, index) => {
	junctionXY[index * 2] = packX(xs[node]);
	junctionXY[index * 2 + 1] = packY(ys[node]);
});
const roadEnds = new Uint32Array(roads.length * 2);
const roadKm = new Float32Array(roads.length);
const roadKind = new Uint32Array(roads.length);
const roadName = new Uint32Array(roads.length);
// Points between the two ends.
const roadInner = new Uint16Array(roads.length);
const innerXY = new Uint16Array(innerPoints * 2);
let cursor = 0;
roads.forEach((road, index) => {
	roadEnds[index * 2] = road.from;
	roadEnds[index * 2 + 1] = road.to;
	roadKm[index] = road.km;
	roadKind[index] = road.kind;
	roadName[index] = sentIds.get(road.name);
	roadInner[index] = road.points.length / 2 - 2;
	for (let point = 2; point < road.points.length - 2; point += 2) {
		innerXY[cursor] = packX(road.points[point]);
		innerXY[cursor + 1] = packY(road.points[point + 1]);
		cursor += 2;
	}
});
const ringSizes = new Uint16Array(rings.map((ring) => ring.length / 2));
const ringXY = new Uint16Array(ringPoints * 2);
cursor = 0;
for (const ring of rings)
	for (let point = 0; point < ring.length; point += 2) {
		ringXY[cursor] = packX(ring[point]);
		ringXY[cursor + 1] = packY(ring[point + 1]);
		cursor += 2;
	}
// 4 byte parts first so every part stays aligned.
const parts = [
	header,
	roadEnds,
	roadKm,
	roadKind,
	roadName,
	junctionXY,
	roadInner,
	innerXY,
	ringSizes,
	new Uint16Array(ringStates),
	ringXY,
	notes,
];
writeFileSync(
	outFile,
	Buffer.concat(
		parts.map((part) =>
			Buffer.from(part.buffer, part.byteOffset, part.byteLength),
		),
	),
);
console.log({
	vertices: nodeCount,
	junctions: junctions.length,
	roads: roads.length,
	fastRoads: roads.filter((road) => kinds[road.kind][3]).length,
	kinds: kinds.length,
	names: sentNames.length,
	noteBytes: notes.byteLength,
	states: states.map((state) => `${state.postal}${state.colour}`).join(" "),
	innerPoints,
	rings: rings.length,
	ringPoints,
	widthKm: Math.round(east - west),
	stepKm: step.toFixed(3),
	bytes: parts.reduce((sum, part) => sum + part.byteLength, 0),
});
