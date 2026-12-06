'use strict';

// POI map: loads /data/markers.json and shows each published item on a Leaflet map.
// Marker fields used: lat, lng, typeId, name, shortdesc, place, country, date, info, published.

(function () {
	const ICONS = {
		0: { url: '/markers/marker1.png' },
		1: { url: '/markers/marker2.png' },
		2: { url: '/markers/marker3.png' },
		3: { url: '/markers/marker3.png', className: 'marker-alt' }
	};
	const LEGEND = {
		0: "Allied photo's",
		1: "Axis photo's",
		2: "Allied Video's",
		3: "Axis Video's"
	};

	const titleDiv = document.getElementById('title');
	const infoDiv = document.getElementById('markerInfo');
	const speakDiv = document.getElementById('speakButton');
	const legenda = document.getElementById('legenda');

	let map;
	let items = [];

	function el(tag, props = {}, children = []) {
		const node = document.createElement(tag);
		Object.assign(node, props);
		for (const child of [].concat(children)) {
			node.append(child);
		}
		return node;
	}

	// The info text may hold simple formatting. Keep a small set of tags and
	// http(s) links; everything else (scripts, event handlers, styles) is dropped.
	const ALLOWED_TAGS = new Set(['B', 'I', 'U', 'EM', 'STRONG', 'BR', 'P', 'UL', 'OL', 'LI', 'A', 'SPAN']);
	function sanitize(html) {
		const doc = new DOMParser().parseFromString(String(html ?? ''), 'text/html');
		const clean = (node) => {
			for (const child of [...node.childNodes]) {
				if (child.nodeType === Node.TEXT_NODE) continue;
				if (child.nodeType !== Node.ELEMENT_NODE || !ALLOWED_TAGS.has(child.tagName)) {
					child.replaceWith(...(child.nodeType === Node.ELEMENT_NODE ? cleanChildren(child) : []));
					continue;
				}
				const href = child.tagName === 'A' ? child.getAttribute('href') : null;
				for (const attr of [...child.attributes]) child.removeAttribute(attr.name);
				if (href && /^https?:\/\//i.test(href)) {
					child.setAttribute('href', href);
					child.setAttribute('target', '_blank');
					child.setAttribute('rel', 'noopener noreferrer');
				}
				clean(child);
			}
		};
		const cleanChildren = (node) => {
			if (['SCRIPT', 'STYLE', 'TEMPLATE', 'IFRAME', 'OBJECT'].includes(node.tagName)) return [];
			clean(node);
			return [...node.childNodes];
		};
		clean(doc.body);
		const fragment = document.createDocumentFragment();
		fragment.append(...doc.body.childNodes);
		return fragment;
	}

	function safeName(name) {
		// Media file names come from the data; keep them to a plain file name.
		return String(name ?? '').replace(/[^\w.-]/g, '');
	}

	function isVideo(item) {
		const type = Number(item.typeId);
		return type === 2 || type === 3;
	}

	function mediaFor(item) {
		const name = safeName(item.name);
		if (!name) return el('p');
		// Types 0 and 1 are photos (Allied, Axis); 2 and 3 are video (Allied, Axis), as in LEGEND.
		if (!isVideo(item)) {
			return el('p', { className: 'text-center' }, el('img', { src: `/images/${name}.jpg`, alt: item.shortdesc || '', width: 350 }));
		}
		const video = el('video', { poster: `/media/${name}/${name}.jpg`, width: 480, height: 360, controls: true });
		video.append(
			el('source', { src: `/media/${name}/${name}.mp4`, type: 'video/mp4' }),
			el('source', { src: `/media/${name}/${name}.ogg`, type: 'video/ogg' })
		);
		return el('p', { className: 'text-center' }, video);
	}

	function speak(text) {
		if (!('speechSynthesis' in window)) return;
		window.speechSynthesis.cancel();
		window.speechSynthesis.speak(new SpeechSynthesisUtterance(text));
	}

	function showItem(item) {
		const heading = el('h3', {}, el('u', { textContent: `${item.place} - ${item.date}` }));
		heading.classList.add('clickable');
		heading.addEventListener('click', () => map.setView(item.marker.getLatLng(), 13, { animate: true }));
		titleDiv.replaceChildren(heading);

		const info = sanitize(item.info);
		const plainInfo = info.textContent.trim();
		infoDiv.replaceChildren(mediaFor(item), info);

		speakDiv.replaceChildren();
		if (plainInfo && 'speechSynthesis' in window) {
			const button = el('button', { type: 'button', textContent: 'Read Me' });
			button.addEventListener('click', () => speak(plainInfo));
			speakDiv.append(el('p', {}, button));
		}
	}

	function clusterGroup() {
		return L.markerClusterGroup({
			spiderfyOnMaxZoom: true,
			showCoverageOnHover: false,
			zoomToBoundsOnClick: true,
			removeOutsideVisibleBounds: true,
			maxClusterRadius: 45,
			spiderLegPolylineOptions: { weight: 1.5, color: '#222', opacity: 0.5 }
		});
	}

	function buildMap() {
		map = L.map('map').setView([50.1, 6], 6);
		L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', {
			attribution: '&copy; <a href="https://www.esri.com/">Esri</a>, i-cubed, USDA, USGS, AEX, GeoEye, Getmapping, Aerogrid, IGN, IGP, UPR-EGP, and the GIS User Community',
			maxZoom: 18
		}).addTo(map);

		const types = [...new Set(items.map((item) => String(item.typeId)))].sort();
		for (const type of types) {
			const icon = ICONS[type] || ICONS[0];
			const leafIcon = L.icon({ iconUrl: icon.url, iconSize: [20, 20], className: icon.className || '' });
			const layer = clusterGroup();
			const ofType = items.filter((item) => String(item.typeId) === type);

			for (const item of ofType) {
				const lat = Number(item.lat);
				const lng = Number(item.lng);
				if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
				item.marker = L.marker([lat, lng], { icon: leafIcon, title: item.shortdesc || '' });
				item.marker.on('click', () => showItem(item));
				layer.addLayer(item.marker);
			}
			layer.addTo(map);

			const id = `type-${type}`;
			const checkbox = el('input', { type: 'checkbox', id, checked: true });
			checkbox.addEventListener('change', () => (checkbox.checked ? map.addLayer(layer) : map.removeLayer(layer)));
			const legendIcon = el('img', { src: icon.url, width: 20, height: 20, alt: '' });
			if (icon.className) legendIcon.className = icon.className;
			const label = el('label', { htmlFor: id, textContent: ` ${ofType.length} ${LEGEND[type] || 'Other'} · ` });
			legenda.append(checkbox, legendIcon, label);
		}
	}

	function search(term) {
		const query = term.trim().toLowerCase();
		titleDiv.replaceChildren(el('h3', {}, el('u', { textContent: 'Search' })));
		speakDiv.replaceChildren();
		if (!query) {
			infoDiv.replaceChildren(el('p', { textContent: 'What are you looking for?' }));
			return;
		}
		const matches = items.filter((item) =>
			[item.shortdesc, item.place, item.country, item.date, sanitize(item.info).textContent]
				.some((field) => String(field ?? '').toLowerCase().includes(query))
		);
		titleDiv.append(`Found: ${matches.length} results for ${term}`);

		const list = el('ul', { className: 'list-group' });
		for (const item of matches) {
			const entry = el('li', { className: 'list-group-item link-class' }, [
				el('span', { textContent: item.shortdesc || item.name || '' }),
				' | ',
				el('span', { className: 'text-muted', textContent: item.place || '' })
			]);
			entry.addEventListener('click', () => {
				if (item.marker) map.setView(item.marker.getLatLng(), 13, { animate: true });
				showItem(item);
			});
			list.append(entry);
		}
		infoDiv.replaceChildren(list);
	}

	// markers.json may be plain JSON (an array) or the older `markers = [...]` script form.
	function parseMarkers(text) {
		const start = text.indexOf('[');
		const end = text.lastIndexOf(']');
		if (start === -1 || end < start) throw new Error('No marker list found');
		return JSON.parse(text.slice(start, end + 1));
	}

	async function init() {
		document.getElementById('search').addEventListener('submit', (event) => {
			event.preventDefault();
			search(event.target.querySelector('.searchField').value);
		});
		try {
			const response = await fetch('/data/markers.json', { cache: 'no-cache' });
			if (!response.ok) throw new Error(`HTTP ${response.status}`);
			// The first two entries of the data file are skipped, as in the original app.
			items = parseMarkers(await response.text()).filter((item, index) => String(item.published) === '1' && index > 1);
		} catch (err) {
			console.error('Could not load /data/markers.json:', err);
			infoDiv.replaceChildren(el('p', { textContent: 'No marker data found (expected /data/markers.json).' }));
		}
		buildMap();
	}

	init();
})();
