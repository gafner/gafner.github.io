// What every page shares: the menu of pages, the visit counter, and a
// greeting for whoever opens the console. Importing this file runs it.

const PAGES = [
	{ address: "/", name: "patterns of motion" },
	{ address: "/graphs/", name: "graphs in motion" },
	{ address: "/endless/", name: "a path without end" },
	{ address: "/delaunay/", name: "delaunay, point by point" },
	{ address: "/tessellation/", name: "tessellation" },
	{ address: "/simulation/", name: "simulation" },
	{ address: "/fractals/", name: "fractals" },
	{ address: "/usa/", name: "coast to coast" },
	{ address: "/europe/", name: "across europe" },
] as const;

// Cloudflare Web Analytics for gafner.github.io. The token is public: it
// only names the site that page views are counted for.
const BEACON = "9d512e67df2b4ff58cf913be9592f3f2";
const LIVE_HOST = "gafner.github.io";

// Fills the menu each page carries with a link to every page.
const layMenu = (): void => {
	const menu = document.getElementById("elsewhere");
	if (!menu) return;
	const list = document.createElement("div");
	list.append(
		...PAGES.map((page) => {
			const link = document.createElement("a");
			link.href = page.address;
			link.textContent = page.name;
			if (page.address === window.location.pathname) {
				link.setAttribute("aria-current", "page");
			}
			return link;
		}),
	);
	menu.append(list);
	// A click anywhere else shuts it.
	document.addEventListener("pointerdown", (event) => {
		if (event.target instanceof Node && menu.contains(event.target)) return;
		menu.removeAttribute("open");
	});
};

// Counts the visit, on the real site only.
const count = (): void => {
	if (window.location.hostname !== LIVE_HOST) return;
	const beacon = document.createElement("script");
	beacon.defer = true;
	beacon.src = "https://static.cloudflareinsights.com/beacon.min.js";
	beacon.dataset.cfBeacon = JSON.stringify({ token: BEACON });
	document.head.append(beacon);
};

// A corner of the triangular grid the drawing is laid out on.
type Corner = [number, number];

// The impossible triangle: three bent bars, each one the last turned a
// third of the way round. On a triangular grid nine units to a side, a bar
// is the outer strip of one side and the inner strip of the next.
const SIDE = 9;
const BAR: Corner[] = [
	[0, 1],
	[1, 0],
	[SIDE - 1, 0],
	[2, SIDE - 3],
	[2, SIDE - 4],
	[SIDE - 3, 1],
];
const COLOURS = ["#f2731a", "#d91a73", "#edb826"];
const UNIT = 16;

const turned = (corner: Corner): Corner => [
	SIDE - corner[0] - corner[1],
	corner[0],
];

const drawing = (): string => {
	const height = (SIDE * UNIT * Math.sqrt(3)) / 2;
	const spot = (corner: Corner): string =>
		`${((corner[0] + corner[1] / 2) * UNIT + 2).toFixed(1)},${(height - (corner[1] * UNIT * Math.sqrt(3)) / 2 + 2).toFixed(1)}`;
	const bars = [BAR, BAR.map(turned), BAR.map(turned).map(turned)];
	const shapes = bars
		.map(
			(bar, index) =>
				`<polygon points="${bar.map(spot).join(" ")}" fill="${COLOURS[index]}" stroke="#33140d" stroke-width="1.5" stroke-linejoin="round"/>`,
		)
		.join("");
	return `<svg xmlns="http://www.w3.org/2000/svg" width="${SIDE * UNIT + 4}" height="${Math.ceil(height) + 4}">${shapes}</svg>`;
};

const greet = (): void => {
	const picture = `data:image/svg+xml,${encodeURIComponent(drawing())}`;
	const width = SIDE * UNIT + 4;
	const height = Math.ceil((SIDE * UNIT * Math.sqrt(3)) / 2) + 4;
	console.log(
		"%c %c\nAmir Gafner%c\ngithub.com/gafner\ngafner.github.io",
		`font-size: 1px; padding: ${height / 2}px ${width / 2}px; background: url("${picture}") no-repeat center / contain;`,
		"font: 400 22px ui-serif, Georgia, serif; color: #d91a73;",
		"font: 12px ui-monospace, Menlo, monospace; color: #f2731a;",
	);
};

layMenu();
count();
greet();
