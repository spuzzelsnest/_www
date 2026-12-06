# POI map: Node JS servers HTTP | HTTPS

Small static web servers for Node.js (no dependencies), with MIME type support.
Each server serves its own `public/` folder (`http/public`, `https/public`).

`https/public` holds a POI (point of interest) map built on Leaflet: markers, clusters, a legend
per type, search, and a "Read Me" button that reads the text aloud with the browser's own speech.

## Quick start: your own photo map (macOS)

```bash
git clone https://github.com/spuzzelsnest/_www.git && cd _www
brew install node exiftool ffmpeg

cp .env.example .env        # then set PHOTOS_DIR and VIDEOS_DIR to your own folders
bash https/bin/install.sh   # a certificate for https://localhost

# once: the offline city list for place names (GeoNames, CC BY 4.0, about 3 MB)
mkdir -p tools/data && curl -fsSL https://download.geonames.org/export/dump/cities15000.zip -o /tmp/cities.zip && unzip -o /tmp/cities.zip -d tools/data

./add-photos.sh             # reads every photo and video in PHOTOS_DIR and VIDEOS_DIR
node https/server.js        # open https://127.0.0.1:8450/photos.html (PORT in .env)
```

Run `./add-photos.sh` again whenever you have new photos: only new ones are added, and a page
reload shows them. Give it a folder to add just that one: `./add-photos.sh ~/Pictures/Holiday`.
`--no-video` skips making playable video copies, which is the slow part.

### Settings (`.env`)

| Setting | What it does |
| --- | --- |
| `PHOTOS_DIR` | Folder(s) with your photos; subfolders too. Several: separate with a comma. `~` is your home folder. |
| `VIDEOS_DIR` | Folder(s) with your videos, the same way. |
| `HOST` | `127.0.0.1` (default): only this computer. `0.0.0.0`: everyone on your network. |
| `PORT` | The server's port. |
| `HTTPS_KEY_PASSPHRASE` | Only if you gave the certificate key a passphrase. |

`.env` is ignored by git. A variable set in your shell wins over the file (`PORT=9000 node https/server.js`).

## Map data

Your own content is not in git (see `.gitignore`); put it in `https/public/`:

- `data/markers.json`: a JSON array (the older `markers = [...]` form also works) of items with
  `lat`, `lng`, `typeId` (0-3), `name`, `shortdesc`, `place`, `country`, `date`, `info`, `published` ("1" to show).
- `images/<name>.jpg` for photo items, `media/<name>/<name>.mp4` (and `.jpg` poster) for videos.

## Photo map (`/photos.html`)

A map of your own geotagged photos and videos:

- Photo pins and mosaic clusters (click a cluster to zoom in, or to open it when the photos share one spot)
- Full-screen viewer with filmstrip, slideshow, playable videos, keyboard (← → space Esc) and swipe
- Timeline with a photo histogram: drag both ends, or press play to move through the years
- Trips found automatically (days away from that year's home), with the route drawn on the map
- Heatmap, On this day, Stats (countries, years, places), and search on place, folder, date or camera
- Favourites and captions: star a photo (button or F) and write a caption in the viewer; they
  show on the map with a gold ring, in the Favourites tab, and in search
- Dark, street and satellite maps; works on a phone

```bash
# once: the offline city list for place names (GeoNames, CC BY 4.0, about 3 MB)
mkdir -p tools/data && curl -fsSL https://download.geonames.org/export/dump/cities15000.zip -o /tmp/cities.zip && unzip -o /tmp/cities.zip -d tools/data
# scan a folder (needs exiftool)
npm run photomap -- --scan /Volumes/_BU/_BIO/pix --with-video
# or reuse exiftool JSON you already have (exiftool -j -n ...)
npm run photomap -- --exif ../../photoSort/geo_raw.json --root /Volumes/_BU/_BIO --with-video
```

This writes `https/public/data/photos.json`, a web-sized copy and a thumbnail of each photo, and a
poster frame (plus a playable MP4 with `--with-video`) of each video to `https/public/media/photos/`.
Originals are only read. The copies keep no metadata except orientation; the original file paths
are not put in the web folder. Re-runs only process new items. Place names are looked up offline.
Needs `sips` (macOS) or `ffmpeg`, plus `ffmpeg` for videos.

Favourites and captions are saved by `node https/server.js` in `https/data/notes.json` (outside the
web folder, ignored by git). The server only accepts changes from the map page itself, but it has
no login: anyone who can reach it can star and caption photos.

These are private photos with locations: keep the default `HOST=127.0.0.1`, or share only on a
network you trust.

Needs Node.js 20.12 or newer.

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
