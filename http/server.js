#!/usr/bin/env node
'use strict';

const http = require('node:http');
const path = require('node:path');
const { createHandler, listenOptions } = require('../lib/static-server');

const root = path.join(__dirname, 'public');
const { port, host } = listenOptions(1944);

const server = http.createServer(createHandler(root));
server.listen(port, host, () => {
	console.log(`Serving ${root} on http://${host}:${port}/`);
});
