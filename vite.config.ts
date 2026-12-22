import { resolve } from "node:path";
import { defineConfig } from "vite";

// One page per piece: particles at /, graphs at /graphs/, the endless
// search at /endless/.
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
			},
		},
	},
});
