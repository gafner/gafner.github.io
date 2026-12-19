import { resolve } from "node:path";
import { defineConfig } from "vite";

// Two pages: the particle piece at / and the graph piece at /graphs/.
export default defineConfig({
	appType: "mpa",
	build: {
		rolldownOptions: {
			input: {
				main: resolve(import.meta.dirname, "index.html"),
				graphs: resolve(import.meta.dirname, "graphs/index.html"),
			},
		},
	},
});
