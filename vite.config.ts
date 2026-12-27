import { fileURLToPath, URL } from 'node:url'

import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import vueDevTools from 'vite-plugin-vue-devtools'

import { cloudflare } from "@cloudflare/vite-plugin"

// https://vite.dev/config/
export default defineConfig(({ command }) => ({
	plugins: [
		vue(),
		vueDevTools(),
		// `wrangler dev` serves the built Worker from dist/; only build the Worker
		// through the plugin for `vite build` so `wrangler dev` tests the current source.
		command === 'build' ? cloudflare() : null,
	].filter((plugin) => plugin !== null),
	resolve: {
		alias: {
			'@': fileURLToPath(new URL('./src', import.meta.url))
		},
	},
}))
