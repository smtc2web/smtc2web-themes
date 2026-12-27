// Applies pending D1 migrations before deploying.
// - Only runs when the Wrangler config defines d1_databases with a migrations_dir.
// - Runs the local Wrangler CLI from the project's own dependencies, so it does
//   not depend on a globally installed `wrangler`.
// - Pass `--check` to report what would run without touching the database.
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const configPath = process.env.WRANGLER_CONFIG ? resolve(root, process.env.WRANGLER_CONFIG) : resolve(root, 'wrangler.jsonc');
const checkOnly = process.argv.includes('--check');

function readConfig(path) {
	const raw = readFileSync(path, 'utf8');
	try {
		return JSON.parse(raw);
	} catch {
		// wrangler.jsonc may contain comments / trailing commas.
		const stripped = raw
			.replace(/\/\*[\s\S]*?\*\//g, '')
			.replace(/(^|\s)\/\/.*$/gm, '$1')
			.replace(/,(\s*[}\]])/g, '$1');
		return JSON.parse(stripped);
	}
}

const config = readConfig(configPath);
const databases = config.d1_databases ?? [];
const migratable = databases.filter((db) => db.migrations_dir);
if (!databases.length || !migratable.length) {
	console.log('[migrate] no d1_databases with migrations_dir configured, skipping migrations');
	process.exit(0);
}

if (checkOnly) {
	for (const db of migratable) {
		console.log(`[migrate] would apply migrations for ${db.binding ?? db.database_name} from ${db.migrations_dir}`);
	}
	process.exit(0);
}

const require = createRequire(import.meta.url);
const wranglerBin = resolve(dirname(require.resolve('wrangler/package.json')), 'bin/wrangler.js');
if (!existsSync(wranglerBin)) {
	console.error(`[migrate] cannot find wrangler CLI at ${wranglerBin}`);
	process.exit(1);
}

for (const db of migratable) {
	const name = db.binding ?? db.database_name;
	if (!name) continue;
	const args = [wranglerBin, 'd1', 'migrations', 'apply', name, '--remote', '--config', configPath];
	console.log(`[migrate] wrangler d1 migrations apply ${name} --remote`);
	const result = spawnSync(process.execPath, args, { cwd: root, stdio: 'inherit', env: process.env });
	if (result.status !== 0) {
		console.error(`[migrate] migration command failed for ${name} (exit ${result.status ?? `signal ${result.signal}`})`);
		process.exit(result.status ?? 1);
	}
}
