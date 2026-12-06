# Photo map

A map of your own photos and videos. Choose your folders, and every photo or video that has a
location shows up where you took it. It runs on your own computer: your photos are not uploaded
anywhere, and your files are only read, never changed or moved.

- Photo pins and mosaic clusters (click a cluster to zoom in, or to open it when the photos share one spot)
- Full-screen viewer with filmstrip, slideshow, playable videos, keyboard (← → space Esc) and swipe
- Timeline with a photo histogram: drag both ends, or press play to move through the years
- Trips found automatically (days away from that year's home), with the route drawn on the map
- Heatmap, On this day, Stats (countries, years, places), and search on place, folder, date or camera
- Favourites and captions: star a photo (button or F) and write a caption in the viewer
- Settings screen to choose your folders, and a loading screen that shows the progress
- Dark, street and satellite maps; works on a phone

## Get started (macOS)

```bash
brew install node exiftool ffmpeg
git clone https://github.com/spuzzelsnest/_www.git photomap && cd photomap
npm start
```

Open <http://localhost:8450/>. The first time, the app asks for your photo and video folders.
Pick them, press **Save and load photos**, and the loading screen stays up until everything is
on the map. The first load of a big library takes a while (on a network drive, think hours for
tens of thousands of files); later loads only read what is new or changed.

Press the ⚙ button to change folders or load again after adding photos.
`npm run import` does the same from the command line, with the folders from `.env`.

Needs Node.js 22.13 or newer, exiftool, and ffmpeg (for videos; on other systems than macOS
also for photos). Linux works too, with your package manager's `exiftool` and `ffmpeg`.

## Settings (`.env`)

The settings screen writes them to `.env` (ignored by git). You can also edit it by hand; see
`.env.example`. A variable set in your shell wins over the file.

| Setting | What it does |
| --- | --- |
| `PHOTOS_DIR` | Folder(s) with your photos; folders inside them too. Several: separate with a comma. `~` is your home folder. |
| `VIDEOS_DIR` | Folder(s) with your videos, the same way. |
| `VIDEO_COPIES` | `1`: make a copy of each video that plays in every browser (slow the first time). `0`: don't. |
| `HOST` | `127.0.0.1` (default): only this computer. `0.0.0.0`: everyone on your home network. |
| `PORT` | The server's port (default 8450). |
| `HTTPS_KEY_PASSPHRASE` | Only if you gave the certificate key a passphrase. |

Changing `HOST` or `PORT` needs a restart of the server.

## What happens when photos load

1. The folders are searched for photos and videos (`.jpg .heic .png .tif .webp .mov .mp4 .m4v ...`).
   Hidden folders, Synology `@eaDir` thumbnails and recycle bins are skipped.
2. exiftool reads the date, location and camera, only of files that are new or changed.
3. Each new photo gets a web-sized copy and a thumbnail; videos get a poster frame, and with
   `VIDEO_COPIES=1` a playable MP4. The copies keep no metadata except orientation.
4. Places are named offline from the GeoNames city list (CC BY 4.0, about 3 MB), which is
   downloaded once from download.geonames.org. Homes and trips are worked out again.
5. Everything is saved to the database in one go. Stop halfway, and the map stays as it was.

The map always matches your folders: a photo that is deleted, or whose folder you take out of
the settings, leaves the map, and its web copy is deleted. The same photo found twice (a copy in
another folder: same name, time and place) shows once. If a folder is missing (a drive that is
not connected), nothing is changed.

## Your data

Everything the app makes is in `data/` (ignored by git):

- `photomap.db`: the database (SQLite): photos on the map, the files they came from, favourites and captions
- `media/photos/`: the web copies and thumbnails
- `cities15000.txt`: the city list for place names

Delete `data/` to start over (that also deletes your favourites and captions).

## Sharing on your home network, and HTTPS

The app has no login. By default it only answers on this computer (`HOST=127.0.0.1`). To open it
on your phone, switch on **Share on my home network** in the settings (or `HOST=0.0.0.0`) and
restart. Only do that on a network you trust: anyone on it can see your photos, and star and
caption them. Settings and loading can only be changed from the computer that runs the app.

For HTTPS, make a self-signed certificate and restart:

```bash
npm run cert                                         # localhost only
CERT_HOSTS="mymac.local,192.168.1.10" npm run cert   # also for your network name or IP
```

The server uses HTTPS whenever `cert/` holds a certificate. Your browser warns about a
self-signed certificate until you trust it (on a Mac: open `cert/https.crt` in Keychain Access
and set it to Always Trust).

## World War 2 map

The earlier WW2 point-of-interest map lives on the `ww2` branch.
