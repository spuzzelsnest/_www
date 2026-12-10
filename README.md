# photomaps has moved

photomaps, the map of your own photos and videos, now lives in
**[spuzzelsnest/photomaps](https://github.com/spuzzelsnest/photomaps)**, together with the Windows app.
Both share one codebase there since version 3.0.0.

- **Mac, Linux or a NAS**: `git clone https://github.com/spuzzelsnest/photomaps.git`, then `./install.sh`
  (the same server as here, with the same settings in `.env`).
- **Windows**: download the portable `.exe` from the
  [photomaps releases](https://github.com/spuzzelsnest/photomaps/releases/latest).

Already running photomaps from this repository? Copy `.env`, `cert/` and `data/` into the new
folder, run `./install.sh` there (it points the automatic start at the new folder), and your map,
favourites and captions carry on.

The code here is the last version from before the move (2.8.1) and is no longer updated.
The earlier WW2 point-of-interest map lives on the `ww2` branch.
