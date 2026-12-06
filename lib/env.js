'use strict';

// Reads the project's .env file (next to package.json) into process.env, if there is one.
// Variables already set in the shell win over the file. Needs Node.js 20.12 or newer.

const fs = require('node:fs');
const path = require('node:path');

const ENV_FILE = path.join(__dirname, '..', '.env');

function loadEnv() {
	if (fs.existsSync(ENV_FILE)) process.loadEnvFile(ENV_FILE);
}

module.exports = { loadEnv, ENV_FILE };
