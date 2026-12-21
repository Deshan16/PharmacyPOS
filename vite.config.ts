import { defineConfig } from "vite";
import process from "node:process";
import { resolve } from "node:path";
const host = process.env.TAURI_DEV_HOST;

// https://vite.dev/config/
export default defineConfig(() => ({
	// Vite options tailored for Tauri development and only applied in `tauri dev` or `tauri build`
	//
	// 1. prevent Vite from obscuring rust errors
	clearScreen: false,
	// 2. tauri expects a fixed port, fail if that port is not available
	server: {
		port: 1420,
		strictPort: true,
		host: host || false,
		hmr: host
		? {
			protocol: "ws",
			host,
			port: 1421,
			}
		: undefined,
		watch: {
		// 3. tell Vite to ignore watching `src-tauri`
		ignored: ["**/src-tauri/**"],
		},
	},
	build: {
		rollupOptions: {
			input: {
				main: resolve(__dirname, "index.html"),
				billing: resolve(__dirname, "src/billing/page.html"),
				reorder: resolve(__dirname, "src/reorder/page.html"),
				expired: resolve(__dirname, "src/expired/page.html"),
				inventory: resolve(__dirname, "src/inventory/page.html"),
				add_stock: resolve(__dirname, "src/add_stock/page.html"),
				sales: resolve(__dirname, "src/sales/page.html"),
				user: resolve(__dirname, "src/user/page.html"),
				expense: resolve(__dirname, "src/expenses/page.html"),
				receipts: resolve(__dirname, "src/receipts/page.html"),
				settings: resolve(__dirname, "src/settings/page.html"),
				pending: resolve(__dirname, "src/pending/page.html"),
			}
		}
	}
}));
