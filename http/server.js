#!/usr/bin/env node
'use strict';

const http = require('node:http');
const path = require('node:path');
require('../lib/env').loadEnv();
const { createHandler, listenOptions } = require('../lib/static-server');

const root = path.join(__dirname, 'public');
const { port, host } = listenOptions(1944);

const server = http.createServer(createHandler(root));
server.on('error', (err) => {
	if (err.code === 'EADDRINUSE') console.error(`Port ${port} is already in use on ${host}. Pass another port, e.g. node ${path.relative(process.cwd(), __filename)} 8450`);
	else console.error(err.message);
	process.exit(1);
});
server.listen(port, host, () => {
	console.log(`Serving ${root} on http://${host}:${port}/`);
});
