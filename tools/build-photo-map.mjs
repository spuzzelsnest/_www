#!/usr/bin/env node
// Builds the data for the photo POI map (https/public/photos.html).
//
// Input: exiftool JSON (exiftool -j -n) of geotagged photos/videos, or a folder to scan.
// Output, all inside https/public (ignored by git):
//   data/photos.json        one entry per item with a valid GPS position
//   media/photos/<id>.jpg   web-sized copy (max 1280 px), metadata removed except orientation
//   media/photos/<id>.mp4   web copy of videos (only with --with-video)
// Originals are only read, never changed. Existing outputs are reused, so re-runs are quick.
//
// Usage:
//   node tools/build-photo-map.mjs --scan /Volumes/_BU/_BIO/pix
//   node tools/build-photo-map.mjs --exif ~/Documents/_dev/photoSort/geo_raw.json
// Options:
//   --root DIR      folder that "folder" names are shown relative to (default: common parent)
//   --size N        longest side of the web copy in px (default 1280)
//   --limit N       only process the first N items (for testing)
//   --jobs N        parallel conversions (default 4)
//   --with-video    also make an H.264 web copy of each video (slow)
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
		'-if', '$GPSLatitude and $GPSLongitude',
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
	const root = opts.root || opts.scan || commonParent(items.map((item) => item.source));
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

async function main() {
	const opts = parseArgs(process.argv.slice(2));
	const tools = { sips: await hasCommand('sips'), ffmpeg: await hasCommand('ffmpeg'), exiftool: await hasCommand('exiftool') };
	if (opts.scan && !tools.exiftool) throw new Error('--scan needs exiftool');
	if (!tools.sips && !tools.ffmpeg) throw new Error('Needs sips (macOS) or ffmpeg to make the web copies');
	if (!tools.exiftool) console.warn('exiftool not found: the web copies keep their metadata (including GPS)');

	const { items, bad, root } = toItems(await readExif(opts), opts);
	console.log(`${items.length} items with a location (${bad} without a valid one left out), folders relative to ${root}`);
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

	const videoCopies = new Set();
	if (opts.withVideo || kept.some((item) => item.type === 'video')) {
		for (const item of kept) {
			if (item.type === 'video' && await exists(path.join(OUT_MEDIA, `${item.id}.mp4`))) videoCopies.add(item.id);
		}
	}
	kept.sort((a, b) => (a.taken || '9999').localeCompare(b.taken || '9999') || a.source.localeCompare(b.source));
	const out = kept.map(({ source, ...item }) => ({
		...item,
		image: `/media/photos/${item.id}.jpg`,
		...(videoCopies.has(item.id) ? { video: `/media/photos/${item.id}.mp4` } : {})
	}));
	await fs.writeFile(OUT_JSON, JSON.stringify(out));
	console.log(`Done: ${out.length} items in ${path.relative(process.cwd(), OUT_JSON)}, ${made} new images, ${failed} skipped`);
}

main().catch((err) => {
	console.error(err.message);
	process.exit(1);
});
