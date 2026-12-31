import { resolve } from "node:path";
import { defineConfig } from "vite";

// One page per piece. A new page is added here and to PAGES in src/site.ts.
export default defineConfig({
	appType: "mpa",
	build: {
		rolldownOptions: {
			input: {
				main: resolve(import.meta.dirname, "index.html"),
				graphs: resolve(import.meta.dirname, "graphs/index.html"),
				endless: resolve(import.meta.dirname, "endless/index.html"),
				usa: resolve(import.meta.dirname, "usa/index.html"),
				europe: resolve(import.meta.dirname, "europe/index.html"),
				delaunay: resolve(import.meta.dirname, "delaunay/index.html"),
				tessellation: resolve(import.meta.dirname, "tessellation/index.html"),
				simulation: resolve(import.meta.dirname, "simulation/index.html"),
				fractals: resolve(import.meta.dirname, "fractals/index.html"),
			},
		},
	},
});
