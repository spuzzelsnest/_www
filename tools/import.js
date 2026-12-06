#!/usr/bin/env node
'use strict';

// Loads the photos and videos of the folders in .env into the photo map, from the command line:
//
//   npm run import
//
// The same as "Save and load" on the settings screen. Can run while the server runs;
// reload the page afterwards.

const path = require('node:path');
require('../lib/env').loadEnv();
const { openDb, migrate } = require('../lib/db');
const { createImporter, UserError } = require('../lib/importer');
const settings = require('../lib/settings');

const BASE = path.join(__dirname, '..');
const DATA = path.join(BASE, 'data');
const paths = {
	db: path.join(DATA, 'photomap.db'),
	media: path.join(DATA, 'media', 'photos'),
	cities: path.join(DATA, 'cities15000.txt'),
	lock: path.join(DATA, 'import.lock')
};

const store = openDb(paths.db);
migrate(store, BASE, DATA);
const importer = createImporter(store, paths);
const current = settings.current();
if (!current.photosDirs.length && !current.videosDirs.length) {
	console.error('No folders chosen. Set PHOTOS_DIR and VIDEOS_DIR in .env (cp .env.example .env), or use the settings screen.');
	process.exit(1);
}

let status;
try {
	status = importer.start(current);
} catch (err) {
	console.error(err instanceof UserError ? err.message : err);
	process.exit(1);
}
process.on('SIGINT', () => importer.stop());

let lastLine = '';
const timer = setInterval(() => {
	status = importer.status();
	const phase = status.phases.find((p) => p.id === status.phase);
	const count = status.total ? ` ${status.done}/${status.total}` : status.done ? ` ${status.done}` : '';
	const line = `${phase ? phase.label : status.phase}${count}`;
	if (line !== lastLine && status.state === 'running') {
		process.stdout.write(`${line}\n`);
		lastLine = line;
	}
	if (status.state !== 'running') {
		clearInterval(timer);
		store.close();
		if (status.state === 'done') {
			const s = status.summary;
			console.log(`Done in ${status.elapsed}s: ${s.added} added, ${s.removed} removed, ${s.total} on the map, ${s.trips} trips${s.skipped ? `, ${s.skipped} skipped` : ''}.`);
		} else {
			console.error(status.error);
			process.exitCode = 1;
		}
	}
}, 1000);
