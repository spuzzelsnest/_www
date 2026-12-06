#!/usr/bin/env node
// Builds the data for the photo POI map (https/public/photos.html).
//
// Input: exiftool JSON (exiftool -j -n) of geotagged photos/videos, or a folder to scan.
// Output, all inside https/public (ignored by git):
//   data/photos.json        { items, trips, homes }: every item with a valid GPS position
//   media/photos/<id>.jpg   web-sized copy (max 1280 px), metadata removed except orientation
//   media/photos/<id>.t.jpg small thumbnail for map pins
//   media/photos/<id>.mp4   web copy of videos (only with --with-video)
// Place names come from the GeoNames city list in tools/data/cities15000.txt when present
// (https://download.geonames.org/export/dump/cities15000.zip, CC BY 4.0); lookups are offline.
// Trips: runs of items more than 40 km from that year's home (see homesPerYear), with no gap
// longer than 3 days and at least 5 items.
// Originals are only read, never changed. Existing outputs are reused, so re-runs are quick.
//
// Usage:
//   node tools/build-photo-map.mjs --scan /Volumes/_BU/_BIO/pix          (rebuild from this folder)
//   node tools/build-photo-map.mjs --exif ~/Documents/_dev/photoSort/geo_raw.json
//   node tools/build-photo-map.mjs --add --scan ~/Pictures/Holiday       (add to the existing map)
// Options:
//   --add           keep what is on the map and add only new items; the same photo found again
//                   (same file name, time and place) is not added twice
//   --root DIR      folder that "folder" names are shown relative to (default: the parent of the
//                   scanned folder, or the common parent for --exif)
//   --size N        longest side of the web copy in px (default 1280)
//   --limit N       only process the first N items (for testing)
//   --jobs N        parallel conversions (default 4)
//   --with-video    also make an H.264 web copy of each video (slow)
//   --places FILE   GeoNames cities file (default tools/data/cities15000.txt)
// Needs: exiftool (only for --scan), sips (macOS) or ffmpeg for photos, ffmpeg for videos.

import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const run = promisify(execFile);
const HERE = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC = path.join(HERE, '..', 'https', 'public');
const OUT_MEDIA = path.join(PUBLIC, 'media', 'photos');
const OUT_JSON = path.join(PUBLIC, 'data', 'photos.json');

const PHOTO_EXT = new Set(['.jpg', '.jpeg', '.heic', '.heif', '.png', '.tif', '.tiff', '.webp']);
const VIDEO_EXT = new Set(['.mov', '.mp4', '.m4v', '.3gp', '.avi', '.mts', '.mkv']);

function parseArgs(argv) {
	const opts = { size: 1280, jobs: 4, limit: Infinity, withVideo: false };
	for (let i = 0; i < argv.length; i++) {
		const arg = argv[i];
		const next = () => {
			if (i + 1 >= argv.length) throw new Error(`${arg} needs a value`);
			return argv[++i];
		};
		if (arg === '--scan') opts.scan = path.resolve(next());
		else if (arg === '--exif') opts.exif = path.resolve(next());
		else if (arg === '--root') opts.root = path.resolve(next());
		else if (arg === '--size') opts.size = Number(next());
		else if (arg === '--limit') opts.limit = Number(next());
		else if (arg === '--jobs') opts.jobs = Number(next());
		else if (arg === '--with-video') opts.withVideo = true;
		else if (arg === '--add') opts.add = true;
		else if (arg === '--places') opts.places = path.resolve(next());
		else throw new Error(`Unknown option ${arg}`);
	}
	if (!opts.scan === !opts.exif) throw new Error('Give exactly one of --scan DIR or --exif FILE');
	for (const key of ['size', 'jobs', 'limit']) {
		if (!(opts[key] > 0)) throw new Error(`--${key} must be a positive number`);
	}
	return opts;
}

async function hasCommand(cmd) {
	try {
		await run('/usr/bin/which', [cmd]);
		return true;
	} catch {
		return false;
	}
}

async function readExif(opts) {
	if (opts.exif) return JSON.parse(await fs.readFile(opts.exif, 'utf8'));
	console.log(`Reading GPS data with exiftool from ${opts.scan} (this can take a while on a NAS)...`);
	const exts = [...PHOTO_EXT, ...VIDEO_EXT].flatMap((e) => ['-ext', e.slice(1)]);
	const { stdout } = await run('exiftool', [
		'-j', '-n', '-r', '-q', '-q', ...exts,
		'-GPSLatitude', '-GPSLongitude', '-DateTimeOriginal', '-CreateDate', '-GPSDateTime', '-Make', '-Model',
		opts.scan
	], { maxBuffer: 1024 * 1024 * 1024 }).catch((err) => {
		// exiftool exits with 1 when no file matched or some were unreadable; keep what it printed.
		if (err.stdout) return { stdout: err.stdout };
		throw err;
	});
	return stdout.trim() ? JSON.parse(stdout) : [];
}

function cleanDate(raw) {
	const d = String(raw ?? '');
	if (!d || d.startsWith('0000') || d.startsWith('1970')) return '';
	return d.slice(0, 19).replace(':', '-').replace(':', '-');
}

function commonParent(files) {
	if (!files.length) return '/';
	let parts = path.dirname(files[0]).split(path.sep);
	for (const file of files) {
		const other = path.dirname(file).split(path.sep);
		let i = 0;
		while (i < parts.length && parts[i] === other[i]) i++;
		parts = parts.slice(0, i);
	}
	return parts.join(path.sep) || '/';
}

function toItems(records, opts) {
	let bad = 0;
	const items = [];
	for (const r of records) {
		const lat = Number(r.GPSLatitude);
		const lng = Number(r.GPSLongitude);
		const ext = path.extname(r.SourceFile || '').toLowerCase();
		const type = PHOTO_EXT.has(ext) ? 'photo' : VIDEO_EXT.has(ext) ? 'video' : null;
		if (!type || !Number.isFinite(lat) || !Number.isFinite(lng) || (lat === 0 && lng === 0) ||
			Math.abs(lat) > 90 || Math.abs(lng) > 180) {
			bad++;
			continue;
		}
		const taken = cleanDate(r.DateTimeOriginal || r.CreateDate || r.GPSDateTime);
		const camera = [...new Set([r.Make, r.Model].filter(Boolean).map((v) => String(v).trim()))].join(' ');
		items.push({
			id: createHash('sha256').update(r.SourceFile).digest('hex').slice(0, 16),
			source: r.SourceFile,
			type,
			lat: Number(lat.toFixed(6)),
			lng: Number(lng.toFixed(6)),
			taken,
			year: taken ? Number(taken.slice(0, 4)) : null,
			camera
		});
	}
	const root = opts.root || (opts.scan ? path.dirname(opts.scan) : commonParent(items.map((item) => item.source)));
	for (const item of items) {
		const rel = path.relative(root, item.source);
		item.folder = path.dirname(rel) === '.' ? '' : path.dirname(rel);
		item.file = path.basename(rel);
	}
	items.sort((a, b) => (a.taken || '9999').localeCompare(b.taken || '9999') || a.source.localeCompare(b.source));
	return { items: items.slice(0, opts.limit), bad, root };
}

async function exists(file) {
	try {
		return (await fs.stat(file)).size > 0;
	} catch {
		return false;
	}
}

// Write to a temp name and rename, so an interrupted run never leaves half files behind.
async function makeImage(item, opts, tools) {
	const out = path.join(OUT_MEDIA, `${item.id}.jpg`);
	if (await exists(out)) return false;
	const tmp = `${out}.tmp.jpg`;
	try {
		if (item.type === 'video') {
			await run('ffmpeg', ['-v', 'error', '-y', '-ss', '1', '-i', item.source, '-frames:v', '1',
				'-vf', `scale='min(${opts.size},iw)':-2`, '-q:v', '4', tmp]).catch(() =>
				run('ffmpeg', ['-v', 'error', '-y', '-i', item.source, '-frames:v', '1',
					'-vf', `scale='min(${opts.size},iw)':-2`, '-q:v', '4', tmp]));
		} else if (tools.sips) {
			await run('sips', ['-s', 'format', 'jpeg', '-s', 'formatOptions', '75', '-Z', String(opts.size), item.source, '--out', tmp]);
		} else {
			await run('ffmpeg', ['-v', 'error', '-y', '-i', item.source, '-frames:v', '1',
				'-vf', `scale='min(${opts.size},iw)':'min(${opts.size},ih)':force_original_aspect_ratio=decrease`, '-q:v', '4', tmp]);
		}
		if (tools.exiftool) {
			// Drop GPS, camera serials and other metadata from the served copy; keep only the orientation.
			await run('exiftool', ['-q', '-q', '-all=', '-tagsfromfile', '@', '-Orientation', '-overwrite_original', tmp]);
		}
		await fs.rename(tmp, out);
		return true;
	} finally {
		await fs.rm(tmp, { force: true });
	}
}

async function makeThumb(item, tools) {
	const src = path.join(OUT_MEDIA, `${item.id}.jpg`);
	const out = path.join(OUT_MEDIA, `${item.id}.t.jpg`);
	if (await exists(out)) return;
	const tmp = `${out}.tmp.jpg`;
	try {
		if (tools.sips) {
			await run('sips', ['-s', 'format', 'jpeg', '-s', 'formatOptions', '70', '-Z', '240', src, '--out', tmp]);
		} else {
			await run('ffmpeg', ['-v', 'error', '-y', '-i', src, '-vf', "scale='min(240,iw)':'min(240,ih)':force_original_aspect_ratio=decrease", '-q:v', '5', tmp]);
		}
		await fs.rename(tmp, out);
	} finally {
		await fs.rm(tmp, { force: true });
	}
}

// ---- Place names (offline, GeoNames) ----

const RAD = Math.PI / 180;
function distanceKm(aLat, aLng, bLat, bLng) {
	const dLat = (bLat - aLat) * RAD;
	const dLng = (bLng - aLng) * RAD;
	const h = Math.sin(dLat / 2) ** 2 + Math.cos(aLat * RAD) * Math.cos(bLat * RAD) * Math.sin(dLng / 2) ** 2;
	return 12742 * Math.asin(Math.sqrt(h));
}

async function loadPlaces(file) {
	let text;
	try {
		text = await fs.readFile(file, 'utf8');
	} catch {
		return null;
	}
	const countryNames = new Intl.DisplayNames(['en'], { type: 'region' });
	const grid = new Map();
	for (const line of text.split('\n')) {
		const f = line.split('\t');
		if (f.length < 15 || f[7] === 'PPLX') continue; // skip city districts: name the city itself
		const city = { name: f[1], lat: Number(f[4]), lng: Number(f[5]), cc: f[8] };
		const key = `${Math.floor(city.lat)},${Math.floor(city.lng)}`;
		if (!grid.has(key)) grid.set(key, []);
		grid.get(key).push(city);
	}
	const country = (cc) => {
		try {
			return countryNames.of(cc) || cc;
		} catch {
			return cc;
		}
	};
	return (lat, lng) => {
		let best = null;
		let bestKm = Infinity;
		const la = Math.floor(lat);
		const ln = Math.floor(lng);
		for (let dy = -1; dy <= 1; dy++) {
			for (let dx = -1; dx <= 1; dx++) {
				for (const city of grid.get(`${la + dy},${ln + dx}`) || []) {
					const km = distanceKm(lat, lng, city.lat, city.lng);
					if (km < bestKm) { bestKm = km; best = city; }
				}
			}
		}
		if (!best || bestKm > 60) return null;
		return { place: best.name, countryCode: best.cc, country: country(best.cc) };
	};
}

// ---- Trips ----

// Home is worked out per year: the 0.5 degree grid cell (about 50 km) photographed on the
// most different days that year, so neither a move to another city nor one busy holiday
// turns home into a trip.
function homesPerYear(items) {
	const byYear = new Map();
	for (const item of items) {
		if (!item.year) continue;
		const cell = `${Math.floor(item.lat * 2)},${Math.floor(item.lng * 2)}`;
		if (!byYear.has(item.year)) byYear.set(item.year, new Map());
		const cells = byYear.get(item.year);
		if (!cells.has(cell)) cells.set(cell, []);
		cells.get(cell).push(item);
	}
	const homes = new Map();
	for (const [year, cells] of byYear) {
		const days = (list) => new Set(list.map((i) => i.taken.slice(0, 10))).size;
		const best = [...cells.values()].sort((a, b) => days(b) - days(a) || b.length - a.length)[0];
		const places = new Map();
		for (const item of best) if (item.place) places.set(item.place, (places.get(item.place) || 0) + 1);
		homes.set(year, {
			year,
			name: [...places.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] || '',
			lat: Number((best.reduce((s, i) => s + i.lat, 0) / best.length).toFixed(4)),
			lng: Number((best.reduce((s, i) => s + i.lng, 0) / best.length).toFixed(4))
		});
	}
	return homes;
}

function findTrips(items) {
	const homes = homesPerYear(items);
	const dated = items.filter((i) => i.taken).sort((a, b) => a.taken.localeCompare(b.taken));
	const runs = [];
	let current = null;
	for (const item of dated) {
		const home = homes.get(item.year);
		const away = home && distanceKm(home.lat, home.lng, item.lat, item.lng) > 40;
		if (!away) { current = null; continue; }
		const time = Date.parse(item.taken.replace(' ', 'T'));
		if (current && time - current.last <= 3 * 86400000) {
			current.items.push(item);
			current.last = time;
		} else {
			current = { items: [item], last: time };
			runs.push(current);
		}
	}
	const trips = runs.filter((r) => r.items.length >= 5).map((r, index) => {
		const places = new Map();
		const countries = new Set();
		for (const item of r.items) {
			if (item.place) places.set(item.place, (places.get(item.place) || 0) + 1);
			if (item.country) countries.add(item.country);
		}
		const top = [...places.entries()].sort((a, b) => b[1] - a[1]).slice(0, 2).map(([p]) => p);
		const id = `t${index + 1}`;
		for (const item of r.items) item.trip = id;
		return {
			id,
			name: top.join(', ') || 'Trip',
			countries: [...countries],
			start: r.items[0].taken,
			end: r.items[r.items.length - 1].taken,
			count: r.items.length,
			cover: r.items[Math.floor(r.items.length / 2)].id
		};
	});
	return { trips, homes: [...homes.values()].sort((a, b) => a.year - b.year) };
}

async function makeVideo(item, opts) {
	const out = path.join(OUT_MEDIA, `${item.id}.mp4`);
	if (await exists(out)) return false;
	const tmp = `${out}.tmp.mp4`;
	try {
		await run('ffmpeg', ['-v', 'error', '-y', '-i', item.source, '-map_metadata', '-1',
			'-vf', "scale='min(1280,iw)':-2", '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '26',
			'-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '128k', '-movflags', '+faststart', tmp]);
		await fs.rename(tmp, out);
		return true;
	} finally {
		await fs.rm(tmp, { force: true });
	}
}

// Same photo seen at another path (a copy in another folder): same name, time and place.
function sameShotKey(item) {
	return [String(item.file).toLowerCase(), item.taken, item.lat.toFixed(5), item.lng.toFixed(5)].join('|');
}

async function readExisting() {
	try {
		const data = JSON.parse(await fs.readFile(OUT_JSON, 'utf8'));
		return Array.isArray(data) ? data : Array.isArray(data.items) ? data.items : [];
	} catch (err) {
		if (err.code === 'ENOENT') return [];
		throw new Error(`Could not read ${OUT_JSON}: ${err.message}`);
	}
}

async function main() {
	const opts = parseArgs(process.argv.slice(2));
	const tools = { sips: await hasCommand('sips'), ffmpeg: await hasCommand('ffmpeg'), exiftool: await hasCommand('exiftool') };
	if (opts.scan && !tools.exiftool) throw new Error('--scan needs exiftool');
	if (!tools.sips && !tools.ffmpeg) throw new Error('Needs sips (macOS) or ffmpeg to make the web copies');
	if (!tools.exiftool) console.warn('exiftool not found: the web copies keep their metadata (including GPS)');
	if (opts.scan) {
		const stat = await fs.stat(opts.scan).catch(() => null);
		if (!stat?.isDirectory()) throw new Error(`Not a folder: ${opts.scan}`);
	}

	const existing = opts.add ? await readExisting() : [];
	let { items, bad, root } = toItems(await readExif(opts), opts);
	console.log(`${items.length} photos and videos with a location (${bad} without one left out), folders relative to ${root}`);

	let already = 0;
	if (opts.add) {
		const ids = new Set(existing.map((i) => i.id));
		const shots = new Set(existing.map(sameShotKey));
		items = items.filter((item) => {
			const known = ids.has(item.id) || shots.has(sameShotKey(item));
			if (known) already++;
			else shots.add(sameShotKey(item));
			return !known;
		});
		console.log(`${existing.length} already on the map; ${already} of these are already there, ${items.length} new`);
	}
	await fs.mkdir(OUT_MEDIA, { recursive: true });
	await fs.mkdir(path.dirname(OUT_JSON), { recursive: true });

	let done = 0, made = 0, failed = 0;
	const kept = [];
	const queue = [...items];
	const worker = async () => {
		for (let item = queue.shift(); item; item = queue.shift()) {
			try {
				if (item.type === 'video' && !tools.ffmpeg) throw new Error('ffmpeg is needed for videos');
				if (await makeImage(item, opts, tools)) made++;
				await makeThumb(item, tools);
				if (item.type === 'video' && opts.withVideo) await makeVideo(item, opts);
				kept.push(item);
			} catch (err) {
				failed++;
				console.warn(`Skipped ${item.source}: ${String(err.stderr || err.message).trim().split('\n')[0]}`);
			}
			if (++done % 100 === 0) console.log(`  ${done}/${items.length}`);
		}
	};
	await Promise.all(Array.from({ length: Math.min(opts.jobs, os.cpus().length) }, worker));

	const lookup = await loadPlaces(opts.places || path.join(HERE, 'data', 'cities15000.txt'));
	if (!lookup) console.warn('No GeoNames city list found: place names are left out (see README)');

	const fresh = [];
	for (const { source, ...item } of kept) {
		if (lookup) Object.assign(item, lookup(item.lat, item.lng) || {});
		item.image = `/media/photos/${item.id}.jpg`;
		item.thumb = `/media/photos/${item.id}.t.jpg`;
		fresh.push(item);
	}

	// Trips and homes are worked out again over everything, old and new.
	const all = [...existing, ...fresh];
	for (const item of all) {
		delete item.trip;
		if (item.type === 'video') {
			if (await exists(path.join(OUT_MEDIA, `${item.id}.mp4`))) item.video = `/media/photos/${item.id}.mp4`;
			else delete item.video;
		}
	}
	all.sort((a, b) => (a.taken || '9999').localeCompare(b.taken || '9999') || String(a.folder).localeCompare(String(b.folder)) || String(a.file).localeCompare(String(b.file)));
	const { trips, homes } = findTrips(all);

	// Write to a temp file and rename, so the running server never serves half a file.
	const tmp = `${OUT_JSON}.tmp`;
	await fs.writeFile(tmp, JSON.stringify({ generated: new Date().toISOString(), homes, trips, items: all }));
	await fs.rename(tmp, OUT_JSON);
	const added = opts.add ? `${fresh.length} added, ` : '';
	console.log(`Done: ${added}${all.length} items and ${trips.length} trips on the map, ${made} new images, ${failed} skipped`);
}

main().catch((err) => {
	console.error(err.message);
	process.exit(1);
});
