'use strict';

// Where the photo map keeps its own data: everything in data/ (ignored by git).

const path = require('node:path');

const BASE = path.join(__dirname, '..');
const DATA = path.join(BASE, 'data');

module.exports = {
	BASE,
	DATA,
	db: path.join(DATA, 'photomap.db'),
	media: path.join(DATA, 'media', 'photos'),
	cities: path.join(DATA, 'cities15000.txt'),
	lock: path.join(DATA, 'import.lock')
};
