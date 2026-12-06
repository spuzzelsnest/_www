# Node JS servers HTTP | HTTPS

Small static web servers for Node.js (no dependencies), with MIME type support.
Each server serves its own `public/` folder (`http/public`, `https/public`).
Added a rework of a Google maps POI website as an example, this time based on the Leaflet API.

Needs Node.js 20 or newer.

## HTTPS: create the certificate

```bash
bash https/bin/install.sh
```

This writes a self-signed certificate for `localhost` to `https/cert/` (key mode 600) and downloads the map markers.
Options, as environment variables:

- `CERT_HOSTS="myhost.local,192.168.1.10"` adds extra names or IPs to the certificate.
- `HTTPS_KEY_PASSPHRASE=...` encrypts the key; pass the same variable when starting the server.

## Run

```bash
node http/server.js          # http://127.0.0.1:1944/
node https/server.js 8443    # https://127.0.0.1:8443/
```

- The port is the first argument, or `PORT`; default 1944.
- By default the servers listen on `127.0.0.1` only. Use `HOST=0.0.0.0` to share on your network.
- Only `GET` and `HEAD` are served. Hidden files (`.git`, `.env`, ...) and anything outside `public/` are never served.
