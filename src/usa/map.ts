import "../site";
import { requireElement, showFailure } from "../dom";
import {
	type Colour,
	createPainting,
	drawLine,
	fillOutline,
} from "../endless/paint";
import { createRenderer } from "../endless/renderer";
import { createHeap, type Heap } from "../graphs/heap";
import { loadRoads, type Roads } from "./roads";

// A* on the real road map of a region, with freeways and tollways off
// limits, drawn as a printed map: each state a pale tint of its colour with
// its roads in a stronger one. Roads turn to the full colour as the search
// reaches them, and the route found is a dark line cased in white.

// What a page gives the map: where its roads are, the cities to choose
// from, and how its road classes read.
export type City = readonly [name: string, longitude: number, latitude: number];
export type MapConfig = {
	// The region's id in the map API.
	region: string;
	cities: readonly City[];
	// The unit distances are shown in, and how many km it is.
	unit: { name: string; short: string; km: number };
	// The marker of a class 2 road: a US shield or a European E sign.
	shield: "us" | "e";
	// The name of a numbered road of class 1 (state or national) or 2 (US
	// route or E road), as the route list shows it.
	nameRoad: (roadClass: number, number: string) => string;
};

// Muted atlas tones, so a searched road is a deeper shade of the state it
// crosses and not a different colour laid on top.
const STATE_COLOURS: readonly Colour[] = [
	[0.76, 0.37, 0.4],
	[0.3, 0.47, 0.7],
	[0.31, 0.6, 0.44],
	[0.85, 0.56, 0.3],
	[0.54, 0.43, 0.69],
	[0.72, 0.62, 0.27],
];
const OUTSIDE: Colour = [0.86, 0.88, 0.9];
const PAPER: Colour = [0.99, 0.99, 0.98];
const BORDER: Colour = [0.52, 0.53, 0.56];
const FREEWAY: Colour = [0.66, 0.67, 0.7];
const ROUTE: Colour = [0.09, 0.1, 0.15];
// Line widths in km for a road of class other, state, US, interstate, ferry.
const CLASS_WIDTHS = [1.1, 1.5, 2.1, 2.4, 1.1];
const FERRY_CLASS = 4;
const FERRY: Colour = [0.42, 0.6, 0.78];
// A state code shows once the state is at least this many pixels across.
const STATE_LABEL_PIXELS = 34;
// The map API; see worker/. In development it is `wrangler dev`.
const API = import.meta.env.DEV
	? "http://localhost:8787"
	: "https://maps.gafner.dev";
const SKETCH_ROADS_PER_SECOND = 70_000;
// Junctions settled per second, for every junction on the map: a search
// across the whole of it takes about the same time on any map.
const SEARCH_SHARE = 1 / 40;
const TRACE_RATE = 260;
const HOLD_SECONDS = 9;
// How near a click must be to a city to pick it, as a share of the view.
const CLICK_REACH = 0.12;

type Leg = {
	from: number;
	to: number;
	start: number;
	goal: number;
	open: Heap;
	cost: Float32Array;
	// The road each junction was reached by, or -1.
	arrivedBy: Int32Array;
	closed: Uint8Array;
	settled: number;
	// Junction box of everything settled so far: west, south, east, north.
	box: [number, number, number, number];
	// Empty while searching; the roads of the route, start to goal, after.
	route: number[];
	traced: number;
	// Size of the hand-drawn marks, in km, in proportion to the trip.
	mark: number;
	km: number;
	heldSeconds: number;
};

const run = (
	canvas: HTMLCanvasElement,
	gl: WebGL2RenderingContext,
	roads: Roads,
	config: MapConfig,
): void => {
	const cities = config.cities;
	const panel = requireElement("panel");
	const nameLabel = requireElement("name");
	const liveLabel = requireElement("live");
	const roadList = requireElement("roads");
	const fromPicker = requireElement<HTMLSelectElement>("from");
	const toPicker = requireElement<HTMLSelectElement>("to");
	const stateLabels = requireElement("states");
	const cityLabels = requireElement("cities");
	// Room for every road drawn twice (printed, then searched), the route
	// and the outlines; a road is one quad of six corners per stretch.
	const stretches = roads.roadCount + roads.bendXs.length;
	const outlinePoints = roads.rings.reduce(
		(sum, ring) => sum + ring.xs.length,
		0,
	);
	const painting = createPainting(stretches * 15 + outlinePoints * 12);
	const searchRate = Math.max(roads.junctionCount * SEARCH_SHARE, 1000);
	const renderer = createRenderer(gl, canvas, painting, OUTSIDE, 0);
	const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

	const blend = (colour: Colour, share: number): Colour => [
		PAPER[0] + (colour[0] - PAPER[0]) * share,
		PAPER[1] + (colour[1] - PAPER[1]) * share,
		PAPER[2] + (colour[2] - PAPER[2]) * share,
	];
	const colourOfState = (state: number): Colour =>
		STATE_COLOURS[roads.states[state]?.colour ?? -1] ?? BORDER;
	const colourOfRoad = (road: number): Colour =>
		roads.roadClass[road] === FERRY_CLASS
			? FERRY
			: colourOfState(roads.roadState[road] ?? -1);

	// The points of a road, from one given end to the other.
	const roadLine = (
		road: number,
		startAt: number,
	): { xs: number[]; ys: number[] } => {
		const from = roads.roadFrom[road] ?? 0;
		const to = roads.roadTo[road] ?? 0;
		const xs = [roads.junctionXs[from] ?? 0];
		const ys = [roads.junctionYs[from] ?? 0];
		const first = roads.bendStart[road] ?? 0;
		const last = roads.bendStart[road + 1] ?? 0;
		for (let bend = first; bend < last; bend += 1) {
			xs.push(roads.bendXs[bend] ?? 0);
			ys.push(roads.bendYs[bend] ?? 0);
		}
		xs.push(roads.junctionXs[to] ?? 0);
		ys.push(roads.junctionYs[to] ?? 0);
		return startAt === from
			? { xs, ys }
			: { xs: xs.reverse(), ys: ys.reverse() };
	};

	const strokeRoad = (
		road: number,
		startAt: number,
		width: number,
		colour: Colour,
	): void => {
		const line = roadLine(road, startAt);
		drawLine(painting, line.xs, line.ys, width, colour);
	};

	// The nearest junction that an ordinary road leaves from.
	const junctionNear = (pointX: number, pointY: number): number => {
		// Reassigned as closer junctions are found.
		let best = 0;
		let bestGap = Number.POSITIVE_INFINITY;
		for (let road = 0; road < roads.roadCount; road += 1) {
			if (roads.roadFast[road] === 1) continue;
			for (const junction of [roads.roadFrom[road], roads.roadTo[road]]) {
				const gap = Math.hypot(
					(roads.junctionXs[junction ?? 0] ?? 0) - pointX,
					(roads.junctionYs[junction ?? 0] ?? 0) - pointY,
				);
				if (gap >= bestGap) continue;
				best = junction ?? 0;
				bestGap = gap;
			}
		}
		return best;
	};
	const cityJunctions = cities.map(([, longitude, latitude]) =>
		junctionNear(...roads.place(longitude, latitude)),
	);

	for (const picker of [fromPicker, toPicker]) {
		cities.forEach(([name], city) => {
			picker.append(new Option(name, String(city)));
		});
	}

	// Animation state: advanced every frame or replaced at each new leg.
	let sketched = 0;
	let baseUsed = 0;
	let leg: Leg | null = null;
	let wanted: readonly [number, number] = [0, 1];
	// False until the visitor picks a city; until then the legs chain on.
	let chosen = false;
	let pendingSteps = 0;
	let centerX = 0;
	let centerY = 0;
	let reach = roads.halfWidth;
	let previousStamp = 0;
	let shownCounters = "";

	for (const ring of roads.rings) {
		fillOutline(
			painting,
			ring.xs,
			ring.ys,
			blend(colourOfState(ring.state), 0.2),
		);
	}
	for (const ring of roads.rings) {
		drawLine(
			painting,
			[...ring.xs, ring.xs[0] ?? 0],
			[...ring.ys, ring.ys[0] ?? 0],
			1.6,
			BORDER,
		);
	}

	// State codes and city names are page text laid over the map, so they
	// stay the same size and sharp at any zoom.
	const stateMarks = roads.states.map((state) => {
		const mark = document.createElement("span");
		mark.textContent = state.postal;
		const [red, green, blue] = STATE_COLOURS[state.colour] ?? BORDER;
		mark.style.color = `rgb(${red * 140} ${green * 140} ${blue * 140})`;
		stateLabels.append(mark);
		return mark;
	});
	const cityMarks = cities.map(([name]) => {
		const mark = document.createElement("span");
		mark.textContent = name;
		cityLabels.append(mark);
		return mark;
	});

	// Prints the next roads of the map: ordinary roads in a soft tone of
	// their state's colour, wider for bigger roads, and freeways in grey.
	const sketch = (count: number): void => {
		const last = Math.min(sketched + count, roads.roadCount);
		for (let road = sketched; road < last; road += 1) {
			const fast = roads.roadFast[road] === 1;
			strokeRoad(
				road,
				roads.roadFrom[road] ?? 0,
				CLASS_WIDTHS[roads.roadClass[road] ?? 0] ?? 1.1,
				fast ? FREEWAY : blend(colourOfRoad(road), 0.5),
			);
		}
		sketched = last;
		if (sketched < roads.roadCount) return;
		baseUsed = painting.used;
	};

	const straight = (from: number, to: number): number =>
		Math.hypot(
			(roads.junctionXs[from] ?? 0) - (roads.junctionXs[to] ?? 0),
			(roads.junctionYs[from] ?? 0) - (roads.junctionYs[to] ?? 0),
		);

	const beginLeg = (from: number, to: number): void => {
		// A fresh canvas: back to the bare map.
		painting.used = baseUsed;
		painting.sent = Math.min(painting.sent, baseUsed);
		const start = cityJunctions[from] ?? 0;
		const goal = cityJunctions[to] ?? 0;
		const open = createHeap();
		open.push(straight(start, goal), start);
		const cost = new Float32Array(roads.junctionCount).fill(
			Number.POSITIVE_INFINITY,
		);
		cost[start] = 0;
		const mark = Math.min(Math.max(straight(start, goal) * 0.016, 7), 60);
		const startX = roads.junctionXs[start] ?? 0;
		const startY = roads.junctionYs[start] ?? 0;
		leg = {
			from,
			to,
			start,
			goal,
			open,
			cost,
			arrivedBy: new Int32Array(roads.junctionCount).fill(-1),
			closed: new Uint8Array(roads.junctionCount),
			settled: 0,
			box: [startX, startY, startX, startY],
			route: [],
			traced: 0,
			mark,
			km: 0,
			heldSeconds: 0,
		};
		cityMarks.forEach((cityMark, city) => {
			cityMark.classList.toggle("end", city === from || city === to);
		});
		nameLabel.textContent = `${cities[from]?.[0]} to ${cities[to]?.[0]}`;
		fromPicker.value = String(from);
		toPicker.value = String(to);
		roadList.replaceChildren();
	};

	const otherEnd = (road: number, junction: number): number =>
		roads.roadFrom[road] === junction
			? (roads.roadTo[road] ?? 0)
			: (roads.roadFrom[road] ?? 0);

	// The route as a driver would read it: one line per stretch on the same
	// numbered road in the same state, with its marker and its length.
	const listRoute = (route: readonly number[]): void => {
		const stretches: { road: number; km: number }[] = [];
		for (const road of route) {
			const last = stretches[stretches.length - 1];
			const same =
				last !== undefined &&
				roads.roadNumber[last.road] === roads.roadNumber[road] &&
				roads.roadName[last.road] === roads.roadName[road] &&
				roads.roadClass[last.road] === roads.roadClass[road] &&
				roads.roadState[last.road] === roads.roadState[road];
			if (last && same) {
				last.km += roads.roadKm[road] ?? 0;
				continue;
			}
			stretches.push({ road, km: roads.roadKm[road] ?? 0 });
		}
		const items = stretches.map(({ road, km }) => {
			const state = roads.states[roads.roadState[road] ?? -1];
			const number = roads.roadNumber[road] ?? "";
			const federal = roads.roadClass[road] === 2;
			const item = document.createElement("li");
			const marker = document.createElement("span");
			marker.className = `marker ${number === "" ? "plain" : federal ? config.shield : "state"}`;
			marker.textContent = number === "" ? "-" : number;
			const title = document.createElement("span");
			const swatch = document.createElement("span");
			swatch.className = "swatch";
			const [red, green, blue] = colourOfRoad(road);
			swatch.style.background = `rgb(${red * 255} ${green * 255} ${blue * 255})`;
			const ferry = roads.roadClass[road] === FERRY_CLASS;
			const name = roads.roadName[road] ?? "";
			const kind = ferry
				? "ferry"
				: number === ""
					? "local road"
					: config.nameRoad(roads.roadClass[road] ?? 0, number);
			const place = state ? `${state.postal} ` : "";
			const named =
				name === "" ? kind : number === "" ? name : `${kind}, ${name}`;
			title.append(swatch, `${place}${named}`);
			title.title = `${place}${named}`;
			const miles = document.createElement("span");
			miles.className = "miles";
			miles.textContent = `${Math.max(Math.round(km / config.unit.km), 1)} ${config.unit.short}`;
			item.append(marker, title, miles);
			return item;
		});
		roadList.replaceChildren(...items);
	};

	const beginTrace = (current: Leg): void => {
		// Walk back from the goal along the roads each junction was reached by.
		const route: number[] = [];
		for (
			let junction = current.goal;
			junction !== current.start;
			junction = otherEnd(route[0] ?? 0, junction)
		) {
			const road = current.arrivedBy[junction] ?? -1;
			if (road < 0) break;
			route.unshift(road);
		}
		current.route = route;
		current.km = current.cost[current.goal] ?? 0;
		listRoute(route);
	};

	const searchStep = (current: Leg): void => {
		if (current.open.size() === 0) {
			throw new Error("no route without freeways between these cities");
		}
		const junction = current.open.pop();
		if (current.closed[junction] === 1) return;
		current.closed[junction] = 1;
		current.settled += 1;
		const costHere = current.cost[junction] ?? 0;
		const junctionX = roads.junctionXs[junction] ?? 0;
		const junctionY = roads.junctionYs[junction] ?? 0;
		current.box = [
			Math.min(current.box[0], junctionX),
			Math.min(current.box[1], junctionY),
			Math.max(current.box[2], junctionX),
			Math.max(current.box[3], junctionY),
		];
		const arrivedBy = current.arrivedBy[junction] ?? -1;
		if (arrivedBy >= 0) {
			strokeRoad(
				arrivedBy,
				otherEnd(arrivedBy, junction),
				(CLASS_WIDTHS[roads.roadClass[arrivedBy] ?? 0] ?? 1.1) * 1.2,
				blend(colourOfRoad(arrivedBy), 1.15),
			);
		}
		if (junction === current.goal) {
			beginTrace(current);
			return;
		}
		const first = roads.leaveStart[junction] ?? 0;
		const last = roads.leaveStart[junction + 1] ?? 0;
		for (let leave = first; leave < last; leave += 1) {
			const road = roads.leaves[leave * 2] ?? 0;
			const other = roads.leaves[leave * 2 + 1] ?? 0;
			if (roads.roadFast[road] === 1 || current.closed[other] === 1) continue;
			const cost = costHere + (roads.roadKm[road] ?? 0);
			if (cost >= (current.cost[other] ?? 0)) continue;
			current.cost[other] = cost;
			current.arrivedBy[other] = road;
			current.open.push(cost + straight(other, current.goal), other);
		}
	};

	const traceStep = (current: Leg): void => {
		const road = current.route[current.traced];
		if (road === undefined) return;
		// The end of this road nearer the start is where the last one stopped.
		const before = current.route[current.traced - 1];
		const from =
			before === undefined
				? current.start
				: [roads.roadFrom[road], roads.roadTo[road]].find(
						(end) =>
							end === roads.roadFrom[before] || end === roads.roadTo[before],
					);
		const line = roadLine(road, from ?? current.start);
		drawLine(painting, line.xs, line.ys, current.mark * 0.42, PAPER);
		// The casing just laid covers the tip of the stretch before, so that
		// one is inked again along with this one.
		const lineBefore =
			before === undefined
				? line
				: roadLine(before, otherEnd(before, from ?? current.start));
		drawLine(painting, lineBefore.xs, lineBefore.ys, current.mark * 0.2, ROUTE);
		drawLine(painting, line.xs, line.ys, current.mark * 0.2, ROUTE);
		current.traced += 1;
	};

	const frame = (stamp: number): void => {
		window.requestAnimationFrame(frame);
		// Clamp so a background tab does not come back with one huge step.
		const elapsed = Math.min((stamp - previousStamp) / 1000, 0.1);
		previousStamp = stamp;
		const delta = elapsed * (reducedMotion.matches ? 0.3 : 1);

		if (sketched < roads.roadCount) {
			sketch(Math.ceil(SKETCH_ROADS_PER_SECOND * delta));
		}
		const ready = sketched === roads.roadCount;
		const differs = leg?.from !== wanted[0] || leg?.to !== wanted[1];
		if (ready && differs && wanted[0] !== wanted[1]) {
			beginLeg(wanted[0], wanted[1]);
		}
		const current = leg;

		// The picture has the screen to the left of the panel. It frames the
		// whole country until the search starts, then whatever the search has
		// reached, so the view pulls back as it spreads.
		const free =
			1 -
			(panel.offsetWidth < canvas.clientWidth ? panel.offsetWidth : 0) /
				Math.max(canvas.clientWidth, 1);
		const aspect = canvas.width / Math.max(canvas.height, 1);
		const box = current?.box ?? [
			-roads.halfWidth,
			-roads.halfHeight,
			roads.halfWidth,
			roads.halfHeight,
		];
		const wantedReach =
			Math.max(
				(box[3] - box[1]) / 2,
				(box[2] - box[0]) / 2 / (aspect * free),
				260,
			) * (current ? 1.45 : 1.06);
		const follow = 1 - Math.exp(-delta / 1.1);
		reach *= (wantedReach / reach) ** follow;
		const wantedX = (box[0] + box[2]) / 2 + reach * aspect * (1 - free);
		centerX += (wantedX - centerX) * follow;
		centerY += ((box[1] + box[3]) / 2 - centerY) * follow;

		if (current) {
			const done = current.route.length > 0;
			const arrived = done && current.traced === current.route.length;
			if (arrived) current.heldSeconds += delta;
			pendingSteps += arrived ? 0 : delta * (done ? TRACE_RATE : searchRate);
			const steps = Math.min(Math.floor(pendingSteps), searchRate / 6);
			pendingSteps -= steps;
			for (let step = 0; step < steps; step += 1) {
				if (current.route.length > 0) traceStep(current);
				if (current.route.length === 0) searchStep(current);
			}
			const miles = Math.round(current.km / config.unit.km);
			const counters = done
				? `${miles} ${config.unit.name} on ${roadList.childElementCount} roads\n${current.settled} of ${roads.junctionCount} junctions searched`
				: `searching...\n${current.settled} of ${roads.junctionCount} junctions`;
			if (counters !== shownCounters) {
				shownCounters = counters;
				liveLabel.textContent = counters;
			}
			// Until a city is picked, each arrival sets off for another.
			if (!chosen && current.heldSeconds > HOLD_SECONDS) {
				wanted = [current.to, (current.to * 5 + 1) % cities.length];
			}
		}

		renderer.resize();
		renderer.draw(painting, centerX, centerY, reach);

		const pixelsPerKm = canvas.clientHeight / 2 / reach;
		const moveTo = (mark: HTMLElement, pointX: number, pointY: number) => {
			const left = canvas.clientWidth / 2 + (pointX - centerX) * pixelsPerKm;
			const top = canvas.clientHeight / 2 - (pointY - centerY) * pixelsPerKm;
			mark.style.transform = `translate(${left}px, ${top}px)`;
		};
		stateMarks.forEach((mark, index) => {
			const state = roads.states[index];
			if (!state) return;
			mark.hidden = Math.sqrt(state.areaKm2) * pixelsPerKm < STATE_LABEL_PIXELS;
			moveTo(mark, state.x, state.y);
		});
		cityMarks.forEach((mark, city) => {
			const junction = cityJunctions[city] ?? 0;
			moveTo(
				mark,
				roads.junctionXs[junction] ?? 0,
				roads.junctionYs[junction] ?? 0,
			);
		});
	};

	const choose = (from: number, to: number): void => {
		chosen = true;
		wanted = [from, to];
	};
	fromPicker.addEventListener("change", () => {
		choose(Number(fromPicker.value), Number(toPicker.value));
	});
	toPicker.addEventListener("change", () => {
		choose(Number(fromPicker.value), Number(toPicker.value));
	});
	// A click near a city on the map makes it the destination.
	canvas.addEventListener("click", (event) => {
		const aspect = canvas.clientWidth / Math.max(canvas.clientHeight, 1);
		const clickX =
			centerX + ((event.clientX / canvas.clientWidth) * 2 - 1) * reach * aspect;
		const clickY =
			centerY - ((event.clientY / canvas.clientHeight) * 2 - 1) * reach;
		const gaps = cityJunctions.map((junction) =>
			Math.hypot(
				(roads.junctionXs[junction] ?? 0) - clickX,
				(roads.junctionYs[junction] ?? 0) - clickY,
			),
		);
		const nearest = gaps.indexOf(Math.min(...gaps));
		if ((gaps[nearest] ?? 0) > reach * CLICK_REACH) return;
		if (nearest === wanted[0]) return;
		choose(wanted[0], nearest);
	});

	window.requestAnimationFrame((stamp) => {
		previousStamp = stamp;
		frame(stamp);
	});
};

export const startMap = async (config: MapConfig): Promise<void> => {
	const canvas = requireElement<HTMLCanvasElement>("stage");
	const gl = canvas.getContext("webgl2", { antialias: true, alpha: false });
	if (!gl) {
		showFailure(
			"This piece needs WebGL2, which this browser does not provide.",
		);
		return;
	}
	run(
		canvas,
		gl,
		await loadRoads(`${API}/v1/regions/${config.region}/roads`),
		config,
	);
};

export const reportFailure = (error: unknown): never => {
	showFailure(error instanceof Error ? error.message : String(error));
	throw error;
};
