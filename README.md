# photomaps

A map of your own photos and videos. Choose your folders, and every photo or video that has a
location shows up where you took it. It runs on your own computer: your photos are not uploaded
anywhere, and your files are only read, never changed. (Only if you turn on `SORT_MEDIA` does it
move videos out of photo folders, and photos out of video folders; and Settings → Duplicates moves
extra copies aside, only after you confirm.) The map libraries are served from `public/vendor/`,
so nothing is loaded from a CDN; only the map tiles come from the internet. The hashing code
(hash-wasm's BLAKE2b) is in `lib/vendor/`, so there is still nothing to `npm install`.

- Photo pins and mosaic clusters (click a cluster to zoom in, or to open it when the photos share one spot)
- Full-screen viewer with filmstrip, slideshow, playable videos, keyboard (← → space Esc) and swipe
- Timeline with a photo histogram: drag both ends, or press play to move through the years
- Trips found automatically (days away from that year's home), with the route drawn on the map
- Heatmap, On this day, Stats (countries, years, places), and search on place, folder, date or camera
- Favourites and captions: star a photo (button or F) and write a caption in the viewer
- Settings screen to choose your folders, and a loading screen that shows the progress. Once the
  places are known the map opens with dots where the new photos are, and loading goes on in the
  bottom-left corner
- A turning globe at the start that dives to where your photos are (click or press a key to skip it)
- Dark, street and satellite maps; works on a phone

## Install

Download the app ([zip](https://github.com/spuzzelsnest/_www/archive/refs/heads/master.zip), or
`git clone https://github.com/spuzzelsnest/_www.git photomap`), then run the installer for your system:

| System | Run |
| --- | --- |
| **Windows** 10 or 11 | Double-click `install.cmd` |
| **macOS** | In Terminal, in the app folder: `./install.sh` |
| **Linux** | In a terminal, in the app folder: `./install.sh` |

The installer asks before it changes anything, and then:

1. **Node.js** 22.13 or newer: uses the one you have, or installs it (winget on Windows, Homebrew
   on a Mac), or downloads the official build from nodejs.org into `runtime/` in the app folder,
   checked against its checksum. That last way needs no admin rights.
2. **exiftool and ffmpeg**: installs them with winget, Homebrew, apt, dnf, pacman or zypper.
3. **Settings**: makes `.env` (only this computer, port 8450).
4. **Start**: runs photomaps in the background and again every time you log in (a scheduled
   task on Windows, launchd on a Mac, a systemd user service on Linux), and opens it in your browser.

Add `--yes` (`-Yes` on Windows) to answer yes to everything. Run the installer again at any time;
it keeps what is already there.

Then open <http://localhost:8450/>. The first time, the app asks for your photo and video folders.
Pick them, press **Save and load photos**, and the loading screen stays up until everything is
on the map. The first load of a big library takes a while (on a network drive, think hours for
tens of thousands of files); later loads only read what is new or changed.

Press the ⚙ button to change folders or load again after adding photos.
`npm run import` does the same from the command line, with the folders from `.env`.

### Start, stop, restart

| | Windows | macOS | Linux |
| --- | --- | --- | --- |
| Run it in a window instead | `start.cmd` | `./start.sh` | `./start.sh` |
| Restart (after changing sharing or port) | `Stop-ScheduledTask 'Photo map'; Start-ScheduledTask 'Photo map'` (PowerShell) | `launchctl kickstart -k gui/$(id -u)/com.github.spuzzelsnest.photomap` | `systemctl --user restart photomap` |
| Log | run `start.cmd` to see it | `data/server.log` | `journalctl --user -u photomap` |
| Stop the automatic start | `install.cmd -Uninstall` | `./install.sh --uninstall` | `./install.sh --uninstall` |

Uninstalling the automatic start keeps your settings and `data/`; delete the app folder to remove
everything.

Notes per system:

- **macOS**: the first time the background server reads a folder in Pictures, on the Desktop, or on
  an external or network drive, macOS may ask to allow "node" access. If photos are not found,
  allow it in System Settings → Privacy & Security → Files and Folders (or Full Disk Access).
- **Linux**: the service runs while you are logged in. To keep it running after you log out:
  `sudo loginctl enable-linger $USER`. Fedora's `ffmpeg-free` cannot read every video; the full
  ffmpeg comes from RPM Fusion.
- **Windows and Linux**: pictures are made with ffmpeg. iPhone HEIC photos need a recent ffmpeg (7 or newer).
- **Network drives**: use the path the computer sees, e.g. `/Volumes/Photos` (Mac),
  `/mnt/nas/photos` (Linux) or `\\NAS\photos` (Windows). Folder names with a comma cannot be used.

## Settings (`.env`)

The settings screen writes them to `.env` (ignored by git). You can also edit it by hand; see
`.env.example`. A variable set in your shell wins over the file.

| Setting | What it does |
| --- | --- |
| `PHOTOS_DIR` | Folder(s) with your photos; folders inside them too. Several: separate with a comma. `~` is your home folder. |
| `VIDEOS_DIR` | Folder(s) with your videos, the same way. |
| `VIDEO_COPIES` | `1`: make a copy of each video that plays in every browser (slow the first time). `0`: don't. |
| `SORT_MEDIA` | `1`: move a video found in a photo folder to the same subfolder of the video folder (`pix/2026/Munchen/a.mov` → `vids/2026/Munchen/a.mov`), and a photo in a video folder to the photo folder. `0` (default): don't. |
| `HOST` | `127.0.0.1` (default): only this computer. `0.0.0.0`: everyone on your home network. |
| `PORT` | The server's port (default 8450). |
| `HTTPS_KEY_PASSPHRASE` | Only if you gave the certificate key a passphrase. |

Changing `HOST` or `PORT` needs a restart of the server.

## Import a disk

*＋ Import a disk* (top of the side panel, or Settings → From a disk) copies the photos and videos
from a disk, USB stick or memory card (on a Mac under `/Volumes`, on Linux under `/media` or `/mnt`)
to your photo and video folders, and then loads them onto the map. The disk is only read.

- **Sort by year and month** (on by default): each photo goes into a folder like `2024/2024-07`,
  by the same date rules as the map (below); a file with no date at all, not even a file date,
  goes to `No date`. Off: the folders are kept as they are on the disk, under the disk's name.
- By default it copies to your first photo and video folder; *Change…* picks other ones, which
  are then added to the map's folders. The choice is remembered (`PHOTO_DEST`, `VIDEO_DEST`, `BY_DATE`).
- Nothing is overwritten. A photo that is already there (same name and content) is skipped, so
  importing the same disk again only copies what is new. A different photo with the same name gets " (2)".
- A photo that is on the disk twice is copied once, and one that is already in your folders under
  another name is not copied again; the notes list them.

## What happens when photos load

1. The folders are searched for photos and videos (`.jpg .heic .png .tif .webp .mov .mp4 .m4v .mpg ...`).
   Hidden folders, Synology `@eaDir` thumbnails, recycle bins and `_photomaps-duplicates` are skipped.
   With `SORT_MEDIA=1`, videos in a photo folder and photos in a video folder are moved to the
   same subfolder of the other folder (the first photo folder goes with the first video folder).
   A file is never overwritten: if the new place is taken it stays where it is. A video with a
   photo of the same name next to it (an iPhone Live Photo) stays with its photo. Across drives
   the file is copied, checked by its hash, and only then removed. Every move is listed in
   `data/moves.tsv`, and the database follows the file, so it is not read again.
2. exiftool reads the date, location and camera, only of files that are new or changed.
   The date is the first one of these that looks real: the date the camera took it, the date a
   photo app (Photos, Lightroom) saved with it, the creation date (for a video its media date,
   in this computer's time rather than UTC), the GPS time, then a date in the file name
   (`IMG_20240714_101010.jpg`, `PXL_...`, WhatsApp's `IMG-20240714-WA0001.jpg`, `Screenshot 2024-07-14 at ...`).
   Dates before 1990, in the future, or that cameras use when their clock was never set
   (1 January 1970, 1980, 2000 ...) are ignored. When these rules change, the next import reads
   the dates of the photos on the map once more ("Reading the dates again"); no pictures are made again.
3. Every file gets a content hash (BLAKE2b, 20 bytes), once; after that only new or changed
   files are hashed. On a big library the first time this reads every file, so it takes a while.
   With "Import a disk" each file is hashed while it is copied, so it is not read a second time.
4. Each new photo gets a web-sized copy and a thumbnail; videos get a poster frame, and with
   `VIDEO_COPIES=1` a playable MP4. The copies keep no metadata except orientation.
5. Places are named offline from the GeoNames city list (CC BY 4.0, about 3 MB), which is
   downloaded once from download.geonames.org. Homes and trips are worked out again.
6. Everything is saved to the database in one go. Stop halfway, and the map stays as it was.

The map always matches your folders: a photo that is deleted, or whose folder you take out of
the settings, leaves the map, and its web copy is deleted. If a folder is missing because its drive
is not connected (its parent folder is gone too), nothing is changed. A folder that was deleted
(its parent is still there) is left out, and its photos leave the map.
If a drive is disconnected during an import (a NAS that drops off the network, a disk that is
unplugged), the import stops as soon as a file cannot be read and its folder is gone, and the map
is not changed. The hashes and file information found so far are kept, so the next import goes on
from there. "Import a disk" stops the same way when the disk or the destination goes away.
If an import puts nothing on the map, the map says why (no location in the photos, or files that
could not be read).

The content hash keeps the map right when files move:

- **Moved or renamed**: a file at a new path with the same hash as one that is gone is the same
  photo. It keeps its place on the map, its favourite and its caption; only its folder changes.
- **Exact copies**: files with the same hash show once on the map. `npm run duplicates` prints
  them all (`--tsv` for other tools). Settings → Duplicates → *Check for duplicates* lists them with
  the copy that is kept: half of a Live Photo, then one in a named folder (`Barcelona`) before one in a date folder (`2026`, `2010-unknown-month`) or a folder for copies (`dubbels`, `_Outs`),
  and the original name before `(2)`, `copy` or a random name like `2AC1BD1E-....MP4`. Only after
  you confirm are the other copies moved to a `_photomaps-duplicates` folder inside the same photo
  or video folder. Each one is hashed again first, with the copy that is kept, and only moved
  when the two are still exactly the same. Moves go into `data/moves.tsv`. Nothing is deleted:
  look through that folder, then delete it yourself.
- Copies that are not exact (re-saved, resized) but have the same name, time and place also show once.

Already have BLAKE2b hashes of your files (for example from photoSort: `rel path<TAB>size<TAB>hash`)?
Load them before the first import, so those files are not read again:

```bash
npm run import-hashes -- bio_now.tsv /Volumes/_BU/_BIO
```

A hash from the list is only used for a file with exactly the same path and size.

Files named `.jpeg` or `.mpeg`? This gives them the usual `.jpg` and `.mpg` (the case is kept:
`IMG_1.JPEG` -> `IMG_1.JPG`). Without `--apply` it only lists them. A name that is already taken
is left alone, renames go into `data/moves.tsv`, and the database follows, so nothing is read again:

```bash
npm run short-extensions
npm run short-extensions -- --apply
```

## Your data

**Settings → Start over** (*Clean up and start over…*) empties photomaps after you confirm: the
map, trips, favourites, captions, the file list and its hashes, and the pictures made for the map.
A copy of the database goes to `data/backup/` first. Your photos and videos, and the folders in
the settings, are not touched; *Look for new photos* then loads everything again from the start.

Everything the app makes is in `data/` (ignored by git):

- `photomap.db`: the database (SQLite): photos on the map, the files they came from with their
  content hashes, favourites and captions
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
