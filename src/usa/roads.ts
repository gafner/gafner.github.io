// The road network of a region (the contiguous United States or Europe),
// compiled from Natural Earth by scripts/build-roads.mjs. A junction is anywhere a road ends, forks
// or changes between freeway and ordinary road; a road runs between two
// junctions. Coordinates are kilometres in an Albers projection, measured
// from the centre of the map.

export type Roads = {
	junctionCount: number;
	junctionXs: Float32Array;
	junctionYs: Float32Array;
	roadCount: number;
	roadFrom: Uint32Array;
	roadTo: Uint32Array;
	roadKm: Float32Array;
	// 1 for a freeway or tollway.
	roadFast: Uint8Array;
	// Index into states, or states.length where the state is not known.
	roadState: Uint8Array;
	// 0 other, 1 state or national route, 2 US route or E road, 3 interstate,
	// 4 ferry.
	roadClass: Uint8Array;
	// The route number, or "" for a road without one.
	roadNumber: string[];
	// The road's own name, or "" where the map has none.
	roadName: string[];
	states: State[];
	// The bends of road r, between its two ends, are points
	// bendStart[r] .. bendStart[r + 1] of bendXs and bendYs.
	bendStart: Uint32Array;
	bendXs: Float32Array;
	bendYs: Float32Array;
	// For junction j, (road, other junction) pairs
	// leaveStart[j] .. leaveStart[j + 1] of leaves, two entries each.
	leaveStart: Uint32Array;
	leaves: Uint32Array;
	// State outlines, each a closed ring of points.
	rings: { state: number; xs: number[]; ys: number[] }[];
	halfWidth: number;
	halfHeight: number;
	// Projects a longitude and latitude to map coordinates.
	place: (longitude: number, latitude: number) => readonly [number, number];
};

export type State = {
	name: string;
	postal: string;
	// One of six colour indices; states joined by a road never share one.
	colour: number;
	// Where to write its name.
	x: number;
	y: number;
	areaKm2: number;
};

type Notes = {
	states: State[];
	// Standard parallels, central meridian and origin latitude, in degrees.
	projection: [number, number, number, number];
	kinds: [number, number, string, number][];
	names: string[];
};

const RADIANS = Math.PI / 180;
const EARTH_KM = 6371;
const HEADER_FLOATS = 10;

// Albers equal-area conic with the parameters the build script used.
const albers = (
	projection: Notes["projection"],
	longitude: number,
	latitude: number,
): readonly [number, number] => {
	const first = projection[0] * RADIANS;
	const second = projection[1] * RADIANS;
	const cone = (Math.sin(first) + Math.sin(second)) / 2;
	const constant = Math.cos(first) ** 2 + 2 * cone * Math.sin(first);
	const radiusAt = (angle: number): number =>
		(EARTH_KM * Math.sqrt(constant - 2 * cone * Math.sin(angle))) / cone;
	const radius = radiusAt(latitude * RADIANS);
	const turn = cone * (longitude - projection[2]) * RADIANS;
	return [
		radius * Math.sin(turn),
		radiusAt(projection[3] * RADIANS) - radius * Math.cos(turn),
	];
};

export const loadRoads = async (address: string): Promise<Roads> => {
	const response = await fetch(address);
	if (!response.ok) throw new Error(`could not load the road map`);
	const buffer = await response.arrayBuffer();
	const header = new Float32Array(buffer, 0, HEADER_FLOATS);
	const [west = 0, south = 0, step = 1] = header;
	const junctionCount = header[3] ?? 0;
	const roadCount = header[4] ?? 0;
	const bendCount = header[5] ?? 0;
	const ringCount = header[6] ?? 0;
	const ringPointCount = header[7] ?? 0;
	const noteBytes = header[8] ?? 0;

	// The parts follow the header in this order; see the build script.
	const endsAt = HEADER_FLOATS * 4;
	const lengthsAt = endsAt + roadCount * 8;
	const kindsAt = lengthsAt + roadCount * 4;
	const namesAt = kindsAt + roadCount * 4;
	const junctionsAt = namesAt + roadCount * 4;
	const innerAt = junctionsAt + junctionCount * 4;
	const bendsAt = innerAt + roadCount * 2;
	const ringSizesAt = bendsAt + bendCount * 4;
	const ringStatesAt = ringSizesAt + ringCount * 2;
	const ringPointsAt = ringStatesAt + ringCount * 2;
	const notesAt = ringPointsAt + ringPointCount * 4;
	const ends = new Uint32Array(buffer, endsAt, roadCount * 2);
	const roadKm = new Float32Array(buffer, lengthsAt, roadCount);
	const junctionSteps = new Uint16Array(buffer, junctionsAt, junctionCount * 2);
	const kindIds = new Uint32Array(buffer, kindsAt, roadCount);
	const nameIds = new Uint32Array(buffer, namesAt, roadCount);
	const inner = new Uint16Array(buffer, innerAt, roadCount);
	const bendSteps = new Uint16Array(buffer, bendsAt, bendCount * 2);
	const ringSizes = new Uint16Array(buffer, ringSizesAt, ringCount);
	const ringStates = new Uint16Array(buffer, ringStatesAt, ringCount);
	const ringSteps = new Uint16Array(buffer, ringPointsAt, ringPointCount * 2);
	const notes: Notes = JSON.parse(
		new TextDecoder().decode(new Uint8Array(buffer, notesAt, noteBytes)),
	);

	// The map is as wide as the full 16 bit range and less tall; both axes
	// are measured from the middle.
	const halfWidth = (65535 * step) / 2;
	const tallest = junctionSteps.reduce(
		(most, value, index) => (index % 2 === 1 ? Math.max(most, value) : most),
		0,
	);
	const halfHeight = (tallest * step) / 2;
	const unpack = (steps: Uint16Array, count: number, axis: number) =>
		Float32Array.from(
			{ length: count },
			(_unused, index) =>
				(steps[index * 2 + axis] ?? 0) * step -
				(axis === 0 ? halfWidth : halfHeight),
		);
	const junctionXs = unpack(junctionSteps, junctionCount, 0);
	const junctionYs = unpack(junctionSteps, junctionCount, 1);

	const roadFrom = Uint32Array.from(
		{ length: roadCount },
		(_unused, road) => ends[road * 2] ?? 0,
	);
	const roadTo = Uint32Array.from(
		{ length: roadCount },
		(_unused, road) => ends[road * 2 + 1] ?? 0,
	);
	const kindOf = (road: number) => notes.kinds[kindIds[road] ?? 0];
	const roadFast = Uint8Array.from(
		{ length: roadCount },
		(_unused, road) => kindOf(road)?.[3] ?? 0,
	);
	const roadState = Uint8Array.from(
		{ length: roadCount },
		(_unused, road) => kindOf(road)?.[0] ?? 0,
	);
	const roadClass = Uint8Array.from(
		{ length: roadCount },
		(_unused, road) => kindOf(road)?.[1] ?? 0,
	);
	const roadNumber = Array.from(
		{ length: roadCount },
		(_unused, road) => kindOf(road)?.[2] ?? "",
	);
	const bendStart = new Uint32Array(roadCount + 1);
	for (let road = 0; road < roadCount; road += 1) {
		bendStart[road + 1] = (bendStart[road] ?? 0) + (inner[road] ?? 0);
	}

	const leaveStart = new Uint32Array(junctionCount + 1);
	for (const junction of [...roadFrom, ...roadTo]) {
		leaveStart[junction + 1] = (leaveStart[junction + 1] ?? 0) + 1;
	}
	for (let junction = 0; junction < junctionCount; junction += 1) {
		leaveStart[junction + 1] =
			(leaveStart[junction + 1] ?? 0) + (leaveStart[junction] ?? 0);
	}
	const filled = new Uint32Array(junctionCount);
	const leaves = new Uint32Array(roadCount * 4);
	const addLeave = (junction: number, road: number, other: number): void => {
		const slot = ((leaveStart[junction] ?? 0) + (filled[junction] ?? 0)) * 2;
		leaves[slot] = road;
		leaves[slot + 1] = other;
		filled[junction] = (filled[junction] ?? 0) + 1;
	};
	for (let road = 0; road < roadCount; road += 1) {
		addLeave(roadFrom[road] ?? 0, road, roadTo[road] ?? 0);
		addLeave(roadTo[road] ?? 0, road, roadFrom[road] ?? 0);
	}

	const rings: { state: number; xs: number[]; ys: number[] }[] = [];
	// Index of the next unread ring point.
	let cursor = 0;
	for (const [ring, size] of ringSizes.entries()) {
		const xs: number[] = [];
		const ys: number[] = [];
		// The last point of a ring repeats the first.
		for (let point = 0; point < size - 1; point += 1) {
			xs.push((ringSteps[(cursor + point) * 2] ?? 0) * step - halfWidth);
			ys.push((ringSteps[(cursor + point) * 2 + 1] ?? 0) * step - halfHeight);
		}
		cursor += size;
		rings.push({ state: ringStates[ring] ?? 0, xs, ys });
	}

	return {
		junctionCount,
		junctionXs,
		junctionYs,
		roadCount,
		roadFrom,
		roadTo,
		roadKm,
		roadFast,
		roadState,
		roadClass,
		roadNumber,
		roadName: Array.from(
			{ length: roadCount },
			(_unused, road) => notes.names[nameIds[road] ?? 0] ?? "",
		),
		states: notes.states.map((state) => ({
			...state,
			x: state.x * step - halfWidth,
			y: state.y * step - halfHeight,
		})),
		bendStart,
		bendXs: unpack(bendSteps, bendCount, 0),
		bendYs: unpack(bendSteps, bendCount, 1),
		leaveStart,
		leaves,
		rings,
		halfWidth,
		halfHeight,
		place: (longitude, latitude) => {
			const [east, north] = albers(notes.projection, longitude, latitude);
			return [east - west - halfWidth, north - south - halfHeight];
		},
	};
};
