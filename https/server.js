#!/usr/bin/env node
'use strict';

const https = require('node:https');
const fs = require('node:fs');
const path = require('node:path');
require('../lib/env').loadEnv();
const { createHandler, listenOptions } = require('../lib/static-server');
const { createNotesApi } = require('../lib/notes-api');

const root = path.join(__dirname, 'public');
const certDir = path.join(__dirname, 'cert');
// Favourites and captions of the photo map; outside the web root, ignored by git.
const notesFile = path.join(__dirname, 'data', 'notes.json');
const { port, host } = listenOptions(1944);

let key, cert;
try {
	key = fs.readFileSync(path.join(certDir, 'https.key'));
	cert = fs.readFileSync(path.join(certDir, 'https.crt'));
} catch {
	console.error(`No certificate found in ${certDir}. Run bin/install.sh first.`);
	process.exit(1);
}

const options = {
	key,
	cert,
	// Only needed when the key was created with a passphrase.
	passphrase: process.env.HTTPS_KEY_PASSPHRASE || undefined,
	minVersion: 'TLSv1.2'
};

const server = https.createServer(options, createHandler(root, { api: createNotesApi(notesFile) }));
server.on('error', (err) => {
	if (err.code === 'EADDRINUSE') console.error(`Port ${port} is already in use on ${host}. Pass another port, e.g. node ${path.relative(process.cwd(), __filename)} 8450`);
	else console.error(err.message);
	process.exit(1);
});
server.listen(port, host, () => {
	console.log(`Serving ${root} on https://${host}:${port}/`);
});
