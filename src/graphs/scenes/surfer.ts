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
	sizeNode,
	touchNode,
} from "../store";

const PAGES = 300;
const WALKERS = 1500;
const FOLLOW = 0.85;
const STEPS = 40;
const PAGE_HUE = 0.52;
const WALKER_HUE = 0.09;

export const surfer: SceneDefinition = {
	slug: "pagerank",
	name: "PageRank, by random surfers",
	rule: "rank = share of time a random surfer spends here, d = 0.85",
	trailSeconds: 0.3,
	create: (random, clock) => {
		// Preferential attachment: each new page links to two existing ones,
		// chosen in proportion to the links they already have.
		const links: Link[] = [[1, 0]];
		const endpoints = [0, 1];
		for (let page = 2; page < PAGES; page += 1) {
			for (let draw = 0; draw < 2; draw += 1) {
				const cited = endpoints[Math.floor(random() * endpoints.length)] ?? 0;
				links.push([page, cited]);
				endpoints.push(page, cited);
			}
			if (random() < 0.35) links.push([Math.floor(random() * page), page]);
		}
		const outgoing: number[][] = Array.from({ length: PAGES }, () => []);
		for (const [from, to] of links) outgoing[from]?.push(to);

		const layout = createLayout(PAGES, links, random, 0.8);
		for (let iteration = 0; iteration < 260; iteration += 1) {
			layout.relax(0.1 * 0.985 ** iteration);
		}
		const store = createStore(PAGES + WALKERS, links.length);
		for (let page = 0; page < PAGES; page += 1) {
			addNode(
				store,
				layout.xs[page] ?? 0,
				layout.ys[page] ?? 0,
				2,
				PAGE_HUE,
				0.35,
			);
		}
		for (const [from, to] of links)
			addEdge(store, from, to, PAGE_HUE, 0.022, 1);

		const from = Int32Array.from({ length: WALKERS }, () =>
			Math.floor(random() * PAGES),
		);
		const to = Int32Array.from(from);
		const jumped = new Uint8Array(WALKERS);
		for (let walker = 0; walker < WALKERS; walker += 1) {
			const page = from[walker] ?? 0;
			addNode(
				store,
				nodeX(store, page),
				nodeY(store, page),
				2.6,
				WALKER_HUE,
				0.9,
			);
		}
		const visits = new Float64Array(PAGES);
		const progress = { steps: 0, teleports: 0, total: 0, stepStarted: 0 };
		const stepSeconds = 0.55;

		function* run(): Generator<void, void, void> {
			for (let step = 0; step < STEPS; step += 1) {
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
						: Math.floor(random() * PAGES);
					if (!follows) progress.teleports += 1;
				}
				progress.steps += WALKERS;
				progress.total += WALKERS;
				progress.stepStarted = clock.now;
				for (let page = 0; page < PAGES; page += 1) {
					const share = (visits[page] ?? 0) / progress.total;
					sizeNode(store, page, 2.5 + 330 * share ** 0.75);
				}
				yield;
			}
		}

		const animate = (): void => {
			const linear = Math.min(
				(clock.now - progress.stepStarted) / stepSeconds,
				1,
			);
			const eased = linear * linear * (3 - 2 * linear);
			for (let walker = 0; walker < WALKERS; walker += 1) {
				const node = PAGES + walker;
				const start = from[walker] ?? 0;
				const end = to[walker] ?? 0;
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
			rate: () => 1 / stepSeconds,
			animate,
			counters: () =>
				`steps ${pad(progress.steps, 5)}   teleports ${pad(progress.teleports, 5)}   surfers ${WALKERS}`,
		};
	},
};
