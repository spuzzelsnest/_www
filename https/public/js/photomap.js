'use strict';

// Photo POI map: shows every item of /data/photos.json (made by tools/build-photo-map.mjs)
// on the map, grouped per year. All data is put on the page as text, never as HTML.

(function () {
	const panel = document.getElementById('panel');
	const panelBody = document.getElementById('panelBody');
	const yearsBox = document.getElementById('years');
	const status = document.getElementById('status');

	let map;
	let items = [];
	let current = -1;

	function el(tag, props = {}, children = []) {
		const node = document.createElement(tag);
		Object.assign(node, props);
		node.append(...[].concat(children));
		return node;
	}

	function yearColour(index, total) {
		const hue = Math.round((index / Math.max(total, 1)) * 300);
		return `hsl(${hue} 80% 45%)`;
	}

	function safeMediaPath(value) {
		// Only paths the generator writes: /media/photos/<hex id>.<ext>
		return /^\/media\/photos\/[0-9a-f]+\.(jpg|mp4)$/.test(String(value)) ? value : null;
	}

	function details(item) {
		const rows = [
			['Taken', item.taken || 'unknown'],
			['Folder', item.folder || '—'],
			['File', item.file || '—'],
			['Camera', item.camera || '—'],
			['Position', `${item.lat.toFixed(5)}, ${item.lng.toFixed(5)}`]
		];
		return el('dl', {}, rows.flatMap(([k, v]) => [el('dt', { textContent: k }), el('dd', { textContent: v })]));
	}

	function show(index, { pan = false } = {}) {
		const item = items[index];
		if (!item) return;
		current = index;
		const image = safeMediaPath(item.image);
		const video = safeMediaPath(item.video);

		let media;
		if (video) {
			media = el('video', { controls: true, preload: 'metadata', poster: image || '' }, el('source', { src: video, type: 'video/mp4' }));
		} else if (image) {
			const link = el('a', { href: image, target: '_blank', rel: 'noopener', title: 'Open the photo on its own' });
			link.append(el('img', { src: image, alt: item.file || '', loading: 'lazy' }));
			media = link;
		} else {
			media = el('p', { className: 'muted', textContent: 'No preview available.' });
		}

		const prev = el('button', { type: 'button', textContent: '← Earlier', disabled: index === 0 });
		const next = el('button', { type: 'button', textContent: 'Later →', disabled: index === items.length - 1 });
		const zoom = el('button', { type: 'button', textContent: 'Zoom here' });
		prev.addEventListener('click', () => show(index - 1, { pan: true }));
		next.addEventListener('click', () => show(index + 1, { pan: true }));
		zoom.addEventListener('click', () => focus(item));

		const title = `${item.type === 'video' ? 'Video' : 'Photo'} · ${item.taken ? item.taken.slice(0, 10) : 'no date'}`;
		panelBody.replaceChildren(
			el('h3', { textContent: title }),
			media,
			details(item),
			el('div', { className: 'nav' }, [prev, zoom, next])
		);
		panel.hidden = false;
		if (pan) focus(item);
	}

	function focus(item) {
		item.cluster.zoomToShowLayer(item.marker, () => item.marker.openTooltip());
	}

	function search(term) {
		const query = term.trim().toLowerCase();
		if (!query) return;
		const matches = [];
		items.forEach((item, index) => {
			const haystack = [item.folder, item.file, item.taken, item.camera].join(' ').toLowerCase();
			if (haystack.includes(query)) matches.push(index);
		});
		const list = el('ul', { className: 'results' });
		for (const index of matches.slice(0, 300)) {
			const item = items[index];
			const entry = el('li', {}, [
				el('div', { textContent: `${item.folder}/${item.file}` }),
				el('div', { className: 'muted', textContent: `${item.taken || 'no date'} · ${item.camera || ''}` })
			]);
			entry.addEventListener('click', () => show(index, { pan: true }));
			list.append(entry);
		}
		const more = matches.length > 300 ? ` (showing the first 300)` : '';
		panelBody.replaceChildren(el('h3', { textContent: `${matches.length} results for “${term.trim()}”${more}` }), list);
		panel.hidden = false;
	}

	function buildMap() {
		const imagery = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', {
			attribution: 'Tiles &copy; Esri, Maxar, Earthstar Geographics, and the GIS User Community',
			maxZoom: 19
		});
		const streets = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}', {
			attribution: 'Tiles &copy; Esri, HERE, Garmin, OpenStreetMap contributors, and the GIS User Community',
			maxZoom: 19
		});
		map = L.map('map', { layers: [streets], zoomControl: true });
		L.control.layers({ Streets: streets, Satellite: imagery }, null, { position: 'bottomright' }).addTo(map);

		const years = [...new Set(items.map((item) => item.year ?? 'No date'))].sort((a, b) => String(a).localeCompare(String(b)));
		const bounds = L.latLngBounds([]);

		years.forEach((year, yi) => {
			const colour = yearColour(yi, years.length);
			const cluster = L.markerClusterGroup({ showCoverageOnHover: false, maxClusterRadius: 45, chunkedLoading: true });
			const ofYear = [];
			items.forEach((item, index) => {
				if ((item.year ?? 'No date') !== year) return;
				const icon = L.divIcon({ className: `dot ${item.type}`, iconSize: [14, 14], html: '' });
				item.marker = L.marker([item.lat, item.lng], { icon, keyboard: true, title: `${item.taken || ''} ${item.file || ''}`.trim() });
				item.marker.bindTooltip(item.taken ? item.taken.slice(0, 10) : item.file || '', { direction: 'top', offset: [0, -6] });
				item.marker.on('click', () => show(index));
				item.marker.on('add', () => {
					const node = item.marker.getElement();
					if (node) node.style.background = colour;
				});
				item.cluster = cluster;
				ofYear.push(item.marker);
				bounds.extend(item.marker.getLatLng());
			});
			cluster.addLayers(ofYear);
			cluster.addTo(map);

			const id = `year-${yi}`;
			const checkbox = el('input', { type: 'checkbox', id, checked: true });
			checkbox.addEventListener('change', () => (checkbox.checked ? map.addLayer(cluster) : map.removeLayer(cluster)));
			const swatch = el('span', { className: 'swatch' });
			swatch.style.background = colour;
			yearsBox.append(el('label', { htmlFor: id }, [checkbox, swatch, `${year} (${ofYear.length})`]));
		});

		if (bounds.isValid()) map.fitBounds(bounds, { padding: [40, 40] });
		else map.setView([50.85, 4.35], 7);
	}

	async function init() {
		document.getElementById('close').addEventListener('click', () => { panel.hidden = true; });
		document.getElementById('search').addEventListener('submit', (event) => {
			event.preventDefault();
			search(event.target.querySelector('input').value);
		});
		document.addEventListener('keydown', (event) => {
			if (panel.hidden || current < 0 || event.target.closest('input')) return;
			if (event.key === 'ArrowLeft') show(Math.max(current - 1, 0), { pan: true });
			if (event.key === 'ArrowRight') show(Math.min(current + 1, items.length - 1), { pan: true });
			if (event.key === 'Escape') panel.hidden = true;
		});

		try {
			const response = await fetch('/data/photos.json', { cache: 'no-cache' });
			if (!response.ok) throw new Error(`HTTP ${response.status}`);
			const data = await response.json();
			items = (Array.isArray(data) ? data : [])
				.map((item) => ({ ...item, lat: Number(item.lat), lng: Number(item.lng) }))
				.filter((item) => Number.isFinite(item.lat) && Number.isFinite(item.lng));
			status.textContent = `${items.length} photos and videos`;
		} catch (err) {
			console.error('Could not load /data/photos.json:', err);
			status.textContent = 'No photo data yet: run tools/build-photo-map.mjs first.';
		}
		buildMap();
	}

	init();
})();
