# Commute tool (`/tools/commute/`)

Personal page, `noindex`, not linked from the main site. Everything it shows comes from `_data/commute.yml`; the code is `tools/commute/index.html` + `assets/js/commute.js`. `/tools/` is the index for future tools (layout `_layouts/tool.html`).

## What it does
- Picks a starting point (Home, Teaneck, Work) from "Use my location" (nearest place, by the approximate coordinates in the data file) or the buttons. Work → Home/Teaneck; Home/Teaneck → Work.
- Shows the next bus, a live countdown, when to leave, the stop (corner description + Maps link) or the Port Authority gate, and the next three after it.
- "Leave at…" picks a future time. "Arrive by…" picks the latest bus that gets you there in time (bus time + ride + walk at the end).

## What is NOT verified (as built)
Times, gates, the Herrick Ave stop/route, ride times and walking times were not available when this was built (njtransit.com was unreachable). Routes 145 and 164 at Plaza Rd & Morlot Ave came from third-party stop lists. Every route has `verified: false` until you change it, and the page says "unverified".

## Filling in real times
1. Sign up at NJ Transit's developer portal, download the bus GTFS zip, unzip it.
2. `python3 scripts/njt-gtfs-to-commute.py GTFS_DIR --find "Morlot"` to get stop ids.
3. `python3 scripts/njt-gtfs-to-commute.py GTFS_DIR --stop STOP_ID --route 145` prints a `times:` block (each time carries its headsign, so 167T/167Q-style variants stay distinguishable). Paste it into that route in `_data/commute.yml`; use the Port Authority stop id for the work → home legs.
4. Set `gate`, confirm the stop corner (`corner_confirmed: true`), then `verified: true`.

Holiday schedules and detours are not applied. This is a static schedule, not live arrivals.

## Privacy
The site is public. The data file names Ellis Ave and Herrick Ave; there are no house numbers. Keep it that way, or make the repo/page private.
