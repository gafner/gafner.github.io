import type { Link } from "../geometry";
import { createLayout } from "../layout";
import { pad, type SceneDefinition } from "../scene";
import {
	addEdge,
	addNode,
	createStore,
	moveNode,
	nodeX,
	nodeY,
	paintNode,
	placeEdge,
	sizeNode,
	touchNode,
} from "../store";

// The web gains pages while the surfers walk it. The layout repels every
// pair of pages, so its cost is the square of their number: growth stops at
// MOST_PAGES, and the scene ends a few steps later.
const FIRST_PAGES = 12;
const MOST_PAGES = 420;
const PAGES_PER_STEP = 6;
const STEPS_AFTER = 8;
const WALKERS = 1500;
const FOLLOW = 0.85;
// Layout iterations between one step of the surfers and the next.
const TICKS = 12;
const REST_LENGTH = 0.11;
// Seconds the view takes to catch up with the layout.
const VIEW_LAG = 2;
// The view never comes closer than this share of the world box.
const NEAREST_VIEW = 0.3;
const PAGE_HUE = 0.52;
const WALKER_HUE = 0.09;

export const surfer: SceneDefinition = {
	slug: "pagerank",
	name: "PageRank, by random surfers",
	rule: "rank = share of time a random surfer spends here, d = 0.85",
	trailSeconds: 0.3,
	create: (random, clock) => {
		const links: Link[] = [];
		const endpoints: number[] = [];
		const outgoing: number[][] = [];
		const layout = createLayout(MOST_PAGES, links, REST_LENGTH);
		// Surfers take the first slots, pages the rest, as they are made.
		const store = createStore(WALKERS + MOST_PAGES, MOST_PAGES * 3);
		for (let walker = 0; walker < WALKERS; walker += 1) {
			addNode(store, 0, 0, 2.6, WALKER_HUE, 0.9);
		}
		const nodeOf = (page: number): number => WALKERS + page;
		// How much of the world the view takes in; trails the layout a little.
		let view = NEAREST_VIEW;
		let previousNow = clock.now;

		const cite = (from: number, to: number): void => {
			links.push([from, to]);
			endpoints.push(from, to);
			outgoing[from]?.push(to);
			addEdge(store, nodeOf(from), nodeOf(to), PAGE_HUE, 0.022, 1);
		};

		// Preferential attachment: each new page links to two existing ones,
		// chosen in proportion to the links they already have. It appears
		// beside the first page it cites.
		const publish = (): void => {
			const page = layout.count();
			const cited = Array.from({ length: Math.min(page, 2) }, () =>
				page < 2
					? 0
					: (endpoints[Math.floor(random() * endpoints.length)] ?? 0),
			);
			const beside = cited[0] ?? 0;
			layout.add(
				(layout.xs[beside] ?? 0) + (random() - 0.5) * REST_LENGTH,
				(layout.ys[beside] ?? 0) + (random() - 0.5) * REST_LENGTH,
			);
			outgoing.push([]);
			addNode(store, 0, 0, 2, PAGE_HUE, 0.35);
			for (const other of cited) cite(page, other);
			if (page > 1 && random() < 0.35) cite(Math.floor(random() * page), page);
		};
		for (let page = 0; page < FIRST_PAGES; page += 1) publish();

		const from = Int32Array.from({ length: WALKERS }, () =>
			Math.floor(random() * FIRST_PAGES),
		);
		const to = Int32Array.from(from);
		const jumped = new Uint8Array(WALKERS);
		const visits = new Float64Array(MOST_PAGES);
		const progress = { steps: 0, teleports: 0, total: 0, stepStarted: 0 };
		const stepSeconds = 0.55;

		const step = (): void => {
			const pages = layout.count();
			for (let walker = 0; walker < WALKERS; walker += 1) {
				const page = to[walker] ?? 0;
				from[walker] = page;
				visits[page] = (visits[page] ?? 0) + 1;
				const choices = outgoing[page] ?? [];
				// A surfer follows a link with probability d, and otherwise
				// (or at a dead end) jumps to a page chosen at random.
				const follows = choices.length > 0 && random() < FOLLOW;
				jumped[walker] = follows ? 0 : 1;
				to[walker] = follows
					? (choices[Math.floor(random() * choices.length)] ?? 0)
					: Math.floor(random() * pages);
				if (!follows) progress.teleports += 1;
			}
			progress.steps += WALKERS;
			progress.total += WALKERS;
			progress.stepStarted = clock.now;
			for (let page = 0; page < pages; page += 1) {
				const share = (visits[page] ?? 0) / progress.total;
				sizeNode(store, nodeOf(page), 2.5 + 330 * share ** 0.75);
			}
		};

		function* run(): Generator<void, void, void> {
			// Reassigned once the web is full: steps left before the end.
			let after = STEPS_AFTER;
			while (after > 0) {
				const growing = layout.count() < MOST_PAGES;
				if (!growing) after -= 1;
				for (let page = 0; growing && page < PAGES_PER_STEP; page += 1) {
					publish();
				}
				step();
				// Between steps the layout makes room for the new pages.
				for (let tick = 0; tick < TICKS; tick += 1) {
					layout.relax(growing ? 0.012 : 0.004);
					yield;
				}
			}
		}

		// Puts every page and link where the view shows it now.
		const frame = (): void => {
			const delta = clock.now - previousNow;
			previousNow = clock.now;
			const wanted = Math.max(layout.reach(), NEAREST_VIEW);
			view *= (wanted / view) ** (1 - Math.exp(-delta / VIEW_LAG));
			for (let page = 0; page < layout.count(); page += 1) {
				moveNode(
					store,
					nodeOf(page),
					(layout.xs[page] ?? 0) / view,
					(layout.ys[page] ?? 0) / view,
				);
			}
			links.forEach(([source, target], edge) => {
				placeEdge(store, edge, nodeOf(source), nodeOf(target));
			});
		};

		const animate = (): void => {
			frame();
			const linear = Math.min(
				(clock.now - progress.stepStarted) / stepSeconds,
				1,
			);
			const eased = linear * linear * (3 - 2 * linear);
			for (let walker = 0; walker < WALKERS; walker += 1) {
				const node = walker;
				const start = nodeOf(from[walker] ?? 0);
				const end = nodeOf(to[walker] ?? 0);
				if (jumped[walker] === 1) {
					// A teleport is a jump, not a journey: vanish, then appear.
					moveNode(store, node, nodeX(store, end), nodeY(store, end));
					if (linear < 0.8) paintNode(store, node, WALKER_HUE, 0);
					if (linear >= 0.8)
						touchNode(
							store,
							node,
							WALKER_HUE,
							0.9,
							progress.stepStarted + 0.8 * stepSeconds,
						);
					continue;
				}
				paintNode(store, node, WALKER_HUE, 0.9);
				moveNode(
					store,
					node,
					nodeX(store, start) +
						(nodeX(store, end) - nodeX(store, start)) * eased,
					nodeY(store, start) +
						(nodeY(store, end) - nodeY(store, start)) * eased,
				);
			}
		};

		return {
			store,
			algorithm: run(),
			rate: () => TICKS / stepSeconds,
			animate,
			counters: () =>
				`pages ${pad(layout.count(), 3)}   steps ${pad(progress.steps, 6)}   teleports ${pad(progress.teleports, 5)}   surfers ${WALKERS}`,
		};
	},
};
