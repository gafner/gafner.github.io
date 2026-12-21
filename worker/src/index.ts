// The map API behind gafner.github.io: a list of regions, and for each the
// compiled road network the pages search on.
//   GET /v1/regions             the regions, as JSON
//   GET /v1/regions/<id>/roads  the road network of one, as a binary file

type Env = { ASSETS: Fetcher };

const SITES = ["https://gafner.github.io", "http://localhost:5199"];
const REGIONS = [
	{ id: "usa", name: "United States", source: "Natural Earth" },
	{ id: "europe", name: "Europe", source: "OpenStreetMap contributors" },
];
const DAY_SECONDS = 86_400;

// Only the site itself, and its local dev server, may read from a page.
const sharing = (request: Request): Record<string, string> => {
	const origin = request.headers.get("Origin") ?? "";
	return SITES.includes(origin)
		? { "Access-Control-Allow-Origin": origin, Vary: "Origin" }
		: { Vary: "Origin" };
};

const refuse = (request: Request, code: number, reason: string): Response =>
	Response.json({ error: reason }, { status: code, headers: sharing(request) });

const roadsOf = async (
	request: Request,
	env: Env,
	id: string,
): Promise<Response> => {
	if (!REGIONS.some((region) => region.id === id)) {
		return refuse(request, 404, "no such region");
	}
	const stored = await env.ASSETS.fetch(
		new URL(`/${id}-roads.bin.gz`, request.url),
	);
	if (!stored.ok) return refuse(request, 404, "region not built yet");
	// The file is stored gzipped and handed over as is; the browser unpacks it.
	return new Response(stored.body, {
		encodeBody: "manual",
		headers: {
			...sharing(request),
			"Content-Type": "application/octet-stream",
			"Content-Encoding": "gzip",
			"Cache-Control": `public, max-age=${DAY_SECONDS}`,
		},
	});
};

export default {
	fetch: async (request: Request, env: Env): Promise<Response> => {
		if (request.method !== "GET") return refuse(request, 405, "GET only");
		const { origin, pathname } = new URL(request.url);
		if (pathname === "/v1/regions") {
			return Response.json(
				REGIONS.map((region) => ({
					...region,
					roads: `${origin}/v1/regions/${region.id}/roads`,
				})),
				{ headers: sharing(request) },
			);
		}
		const [, id] = /^\/v1\/regions\/([a-z]+)\/roads$/.exec(pathname) ?? [];
		return id ? roadsOf(request, env, id) : refuse(request, 404, "not found");
	},
} satisfies ExportedHandler<Env>;
