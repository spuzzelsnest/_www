# POI map: Node JS servers HTTP | HTTPS

Small static web servers for Node.js (no dependencies), with MIME type support.
Each server serves its own `public/` folder (`http/public`, `https/public`).

`https/public` holds a POI (point of interest) map built on Leaflet: markers, clusters, a legend
per type, search, and a "Read Me" button that reads the text aloud with the browser's own speech.

## Map data

Your own content is not in git (see `.gitignore`); put it in `https/public/`:

- `data/markers.json`: a JSON array (the older `markers = [...]` form also works) of items with
  `lat`, `lng`, `typeId` (0-3), `name`, `shortdesc`, `place`, `country`, `date`, `info`, `published` ("1" to show).
- `images/<name>.jpg` for photo items, `media/<name>/<name>.mp4` (and `.jpg` poster) for videos.

## Photo map (`/photos.html`)

A map of your own geotagged photos and videos, one colour and checkbox per year, with search,
a photo panel, and ←/→ to step through them by date.

```bash
# scan a folder (needs exiftool)
npm run photomap -- --scan /Volumes/_BU/_BIO/pix
# or reuse exiftool JSON you already have (exiftool -j -n ...)
npm run photomap -- --exif ../../photoSort/geo_raw.json --root /Volumes/_BU/_BIO
```

This writes `https/public/data/photos.json` and a web-sized copy of each photo (and a poster
frame of each video) to `https/public/media/photos/`. Originals are only read. The copies keep no
metadata except orientation; the original file paths are not put in the web folder.
Add `--with-video` to also make playable MP4 copies of videos (slow). Re-runs only process new items.
Needs `sips` (macOS) or `ffmpeg`, plus `ffmpeg` for videos.

These are private photos with locations: keep the default `HOST=127.0.0.1`, or share only on a
network you trust.

Needs Node.js 20 or newer.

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
