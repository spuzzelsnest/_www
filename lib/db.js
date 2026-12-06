'use strict';

// The photo map's database: one SQLite file (data/photomap.db, ignored by git), using the
// SQLite that comes with Node.js (node:sqlite, Node 22.13 or newer).
//
//   items  one row per photo or video on the map; data holds what the page shows (JSON)
//   files  every media file found in your folders, with size and time, so a new scan only
//          reads files that are new or changed; item_id is empty for files without a location
//   notes  favourites and captions
//   meta   trips, homes and when the map last changed

const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

const SCHEMA = `
CREATE TABLE IF NOT EXISTS items (id TEXT PRIMARY KEY, data TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS files (
	path TEXT PRIMARY KEY,
	size INTEGER NOT NULL,
	mtime INTEGER NOT NULL,
	item_id TEXT
);
CREATE INDEX IF NOT EXISTS files_item ON files (item_id);
CREATE TABLE IF NOT EXISTS notes (
	id TEXT PRIMARY KEY,
	fav INTEGER NOT NULL DEFAULT 0,
	caption TEXT NOT NULL DEFAULT '',
	updated TEXT
);
CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT);
`;

function openDb(file) {
	fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
	const db = new DatabaseSync(file);
	fs.chmodSync(file, 0o600);
	db.exec('PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL; PRAGMA busy_timeout = 5000;');
	db.exec(SCHEMA);

	const q = {
		allItems: db.prepare('SELECT data FROM items'),
		countItems: db.prepare('SELECT count(*) AS n FROM items'),
		getMeta: db.prepare('SELECT value FROM meta WHERE key = ?'),
		setMeta: db.prepare('INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value'),
		allNotes: db.prepare('SELECT id, fav, caption, updated FROM notes'),
		getNote: db.prepare('SELECT id, fav, caption, updated FROM notes WHERE id = ?'),
		putNote: db.prepare(`INSERT INTO notes (id, fav, caption, updated) VALUES (?, ?, ?, ?)
			ON CONFLICT (id) DO UPDATE SET fav = excluded.fav, caption = excluded.caption, updated = excluded.updated`),
		deleteNote: db.prepare('DELETE FROM notes WHERE id = ?')
	};

	function transaction(fn) {
		db.exec('BEGIN IMMEDIATE');
		try {
			const result = fn();
			db.exec('COMMIT');
			return result;
		} catch (err) {
			db.exec('ROLLBACK');
			throw err;
		}
	}

	function meta(key, fallback = null) {
		const row = q.getMeta.get(key);
		if (!row) return fallback;
		try {
			return JSON.parse(row.value);
		} catch {
			return fallback;
		}
	}

	function setMeta(key, value) {
		q.setMeta.run(key, JSON.stringify(value));
	}

	function noteOut(row) {
		const note = {};
		if (row.fav) note.fav = true;
		if (row.caption) note.caption = row.caption;
		if (row.updated) note.updated = row.updated;
		return note;
	}

	return {
		db,
		transaction,
		meta,
		setMeta,
		itemCount: () => q.countItems.get().n,
		items: () => q.allItems.all().map((row) => JSON.parse(row.data)),
		notes() {
			const out = {};
			for (const row of q.allNotes.all()) out[row.id] = noteOut(row);
			return out;
		},
		note(id) {
			const row = q.getNote.get(id);
			return row ? noteOut(row) : {};
		},
		saveNote(id, { fav, caption }) {
			if (!fav && !caption) {
				q.deleteNote.run(id);
				return {};
			}
			q.putNote.run(id, fav ? 1 : 0, caption || '', new Date().toISOString());
			return this.note(id);
		},
		close: () => db.close()
	};
}

// One-time move from the older layout (https/public/data/photos.json, https/data/notes.json,
// https/public/media/photos, tools/data, https/cert) into data/ and cert/.
function migrate(store, base, dataDir) {
	const old = (...parts) => path.join(base, ...parts);
	const moveDir = (from, to) => {
		if (fs.existsSync(from) && !fs.existsSync(to)) {
			fs.mkdirSync(path.dirname(to), { recursive: true });
			fs.renameSync(from, to);
			console.log(`Moved ${path.relative(base, from)} to ${path.relative(base, to)}`);
		}
	};
	moveDir(old('https', 'public', 'media', 'photos'), path.join(dataDir, 'media', 'photos'));
	moveDir(old('https', 'cert'), old('cert'));
	const oldCities = old('tools', 'data', 'cities15000.txt');
	if (fs.existsSync(oldCities) && !fs.existsSync(path.join(dataDir, 'cities15000.txt'))) {
		fs.renameSync(oldCities, path.join(dataDir, 'cities15000.txt'));
	}

	const photosJson = old('https', 'public', 'data', 'photos.json');
	if (store.itemCount() === 0 && fs.existsSync(photosJson)) {
		const data = JSON.parse(fs.readFileSync(photosJson, 'utf8'));
		const items = Array.isArray(data) ? data : data.items || [];
		const insert = store.db.prepare('INSERT OR REPLACE INTO items (id, data) VALUES (?, ?)');
		store.transaction(() => {
			for (const item of items) if (item && item.id) insert.run(item.id, JSON.stringify(item));
			store.setMeta('trips', data.trips || []);
			store.setMeta('homes', data.homes || []);
			store.setMeta('generated', data.generated || new Date().toISOString());
		});
		fs.renameSync(photosJson, `${photosJson}.imported`);
		console.log(`Imported ${items.length} items from ${path.relative(base, photosJson)} into the database`);
	}

	const notesJson = old('https', 'data', 'notes.json');
	if (fs.existsSync(notesJson)) {
		const notes = JSON.parse(fs.readFileSync(notesJson, 'utf8')) || {};
		store.transaction(() => {
			for (const [id, note] of Object.entries(notes)) store.saveNote(id, note || {});
		});
		fs.renameSync(notesJson, `${notesJson}.imported`);
		console.log(`Imported ${Object.keys(notes).length} favourites and captions`);
	}
}

module.exports = { openDb, migrate };
