# WW2 POI map: Node JS servers HTTP | HTTPS

This branch (`ww2`) keeps the World War 2 map. The photo map app lives on `master`.

Small static web servers for Node.js (no dependencies), with MIME type support.
Each server serves its own `public/` folder (`http/public`, `https/public`).

`https/public` holds a POI (point of interest) map built on Leaflet: markers, clusters, a legend
per type, search, and a "Read Me" button that reads the text aloud with the browser's own speech.

## Map data

Your own content is not in git (see `.gitignore`); put it in `https/public/`:

- `data/markers.json`: a JSON array (the older `markers = [...]` form also works) of items with
  `lat`, `lng`, `typeId` (0-3), `name`, `shortdesc`, `place`, `country`, `date`, `info`, `published` ("1" to show).
- `images/<name>.jpg` for photo items, `media/<name>/<name>.mp4` (and `.jpg` poster) for videos.

## HTTPS: create the certificate

```bash
bash https/bin/install.sh
```

This writes a self-signed certificate for `localhost` to `https/cert/` (key mode 600).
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
