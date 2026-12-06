'use strict';

// Favourites and captions for the photo map, kept in one JSON file outside the web root.
//
//   GET /api/notes          -> { "<photo id>": { "fav": true, "caption": "..." }, ... }
//   PUT /api/notes/<id>     body { "fav": bool, "caption": string } -> the saved note
//
// Writes are only accepted from the page itself: JSON body, same-origin Origin header,
// at most 4 KB, ids in the generator's format, captions up to 500 characters.
// There is no login: anyone who can reach the server can change notes, so keep the
// server on 127.0.0.1 or a trusted network.

const fs = require('node:fs/promises');
const path = require('node:path');
const { SECURITY_HEADERS } = require('./static-server');

const ID = /^[0-9a-f]{16}$/;
const MAX_BODY = 4096;
const MAX_CAPTION = 500;

function sendJson(res, status, value) {
	const body = JSON.stringify(value);
	res.writeHead(status, {
		...SECURITY_HEADERS,
		'Content-Type': 'application/json; charset=utf-8',
		'Content-Length': Buffer.byteLength(body),
		'Cache-Control': 'no-store'
	});
	res.end(body);
}

function sameOrigin(req) {
	const origin = req.headers.origin;
	if (!origin) return req.headers['sec-fetch-site'] === 'same-origin';
	try {
		return new URL(origin).host === req.headers.host;
	} catch {
		return false;
	}
}

function readBody(req) {
	return new Promise((resolve, reject) => {
		let size = 0;
		const chunks = [];
		req.on('data', (chunk) => {
			size += chunk.length;
			if (size <= MAX_BODY) chunks.push(chunk);
		});
		req.on('end', () => {
			if (size > MAX_BODY) reject(Object.assign(new Error('Body too large'), { status: 413 }));
			else resolve(Buffer.concat(chunks).toString('utf8'));
		});
		req.on('error', reject);
	});
}

function cleanCaption(value) {
	// Plain text only: drop control characters except newlines and tabs, trim, cap the length.
	return String(value).replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '').trim().slice(0, MAX_CAPTION);
}

function createNotesApi(file) {
	let notes = null;
	let queue = Promise.resolve();

	async function load() {
		if (notes) return notes;
		try {
			const parsed = JSON.parse(await fs.readFile(file, 'utf8'));
			notes = parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
		} catch (err) {
			if (err.code !== 'ENOENT') console.warn(`Could not read ${file}: ${err.message}; starting empty`);
			notes = {};
		}
		return notes;
	}

	// One write at a time, to a temp file renamed into place, so the file is never half written.
	function save() {
		queue = queue.then(async () => {
			await fs.mkdir(path.dirname(file), { recursive: true });
			const tmp = `${file}.${process.pid}.tmp`;
			await fs.writeFile(tmp, JSON.stringify(notes, null, 1), { mode: 0o600 });
			await fs.rename(tmp, file);
		});
		return queue;
	}

	return async function notesApi(req, res) {
		const url = new URL(req.url, 'http://localhost');
		if (url.pathname === '/api/notes') {
			if (req.method !== 'GET') {
				res.setHeader('Allow', 'GET');
				sendJson(res, 405, { error: 'Method not allowed' });
				return true;
			}
			sendJson(res, 200, await load());
			return true;
		}

		const match = /^\/api\/notes\/([^/]+)$/.exec(url.pathname);
		if (!match) return false;
		if (req.method !== 'PUT') {
			res.setHeader('Allow', 'PUT');
			sendJson(res, 405, { error: 'Method not allowed' });
			return true;
		}
		if (!ID.test(match[1])) {
			sendJson(res, 400, { error: 'Bad photo id' });
			return true;
		}
		if (!sameOrigin(req)) {
			sendJson(res, 403, { error: 'Only the photo map page can change notes' });
			return true;
		}
		if (!/^application\/json\b/i.test(req.headers['content-type'] || '')) {
			sendJson(res, 415, { error: 'Send JSON' });
			return true;
		}

		let input;
		try {
			input = JSON.parse(await readBody(req));
		} catch (err) {
			sendJson(res, err.status || 400, { error: err.status ? 'Too large' : 'Bad JSON' });
			return true;
		}
		if (!input || typeof input !== 'object' || Array.isArray(input)) {
			sendJson(res, 400, { error: 'Bad note' });
			return true;
		}

		const all = await load();
		const note = { ...(all[match[1]] || {}) };
		if ('fav' in input) note.fav = input.fav === true;
		if ('caption' in input) note.caption = cleanCaption(input.caption ?? '');
		if (!note.fav) delete note.fav;
		if (!note.caption) delete note.caption;
		if (Object.keys(note).length) {
			note.updated = new Date().toISOString();
			all[match[1]] = note;
		} else {
			delete all[match[1]];
		}
		await save();
		sendJson(res, 200, all[match[1]] || {});
		return true;
	};
}

module.exports = { createNotesApi };
