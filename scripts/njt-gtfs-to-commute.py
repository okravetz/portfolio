#!/usr/bin/env python3
"""Turn NJ Transit bus GTFS into the `times:` block for _data/commute.yml.

1. Get the bus GTFS zip from NJ Transit's developer portal (free sign-up) and unzip it.
2. Find your stop:   njt-gtfs-to-commute.py GTFS_DIR --find "Morlot"
3. List the route's variants at that stop (so you can see 167T vs 167Q etc.):
                     njt-gtfs-to-commute.py GTFS_DIR --stop STOP_ID --route 145
4. Paste the output under the route's `times:` in _data/commute.yml.

Each time is "HH:MM" (after midnight can be 24:xx) or {t, note}, where note is the
trip headsign, so variants stay distinguishable. Holiday exceptions
(calendar_dates.txt) are NOT applied.
"""
import argparse, csv, os, sys
from collections import defaultdict


def rows(d, name):
    path = os.path.join(d, name)
    if not os.path.exists(path):
        return []
    with open(path, newline="", encoding="utf-8-sig") as f:
        return list(csv.DictReader(f))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("gtfs_dir")
    ap.add_argument("--find", help="search stop names")
    ap.add_argument("--stop", help="stop_id")
    ap.add_argument("--route", help="route_short_name, e.g. 145")
    a = ap.parse_args()

    if a.find:
        for s in rows(a.gtfs_dir, "stops.txt"):
            if a.find.lower() in s["stop_name"].lower():
                print(f'{s["stop_id"]}\t{s["stop_name"]}\t{s.get("stop_lat","")},{s.get("stop_lon","")}')
        return
    if not (a.stop and a.route):
        ap.error("give --find, or both --stop and --route")

    route_ids = {r["route_id"] for r in rows(a.gtfs_dir, "routes.txt") if r["route_short_name"] == a.route}
    if not route_ids:
        sys.exit(f"route {a.route} not found in routes.txt")
    trips = {t["trip_id"]: t for t in rows(a.gtfs_dir, "trips.txt") if t["route_id"] in route_ids}
    cal = {c["service_id"]: c for c in rows(a.gtfs_dir, "calendar.txt")}

    def daytypes(service_id):
        c = cal.get(service_id)
        if not c:
            return []
        out = []
        if any(c[k] == "1" for k in ("monday", "tuesday", "wednesday", "thursday", "friday")):
            out.append("weekday")
        if c["saturday"] == "1":
            out.append("saturday")
        if c["sunday"] == "1":
            out.append("sunday")
        return out

    found = defaultdict(set)
    for st in rows(a.gtfs_dir, "stop_times.txt"):
        if st["stop_id"] == a.stop and st["trip_id"] in trips:
            t = trips[st["trip_id"]]
            h, m = st["departure_time"].split(":")[:2]
            hhmm = f"{int(h):02d}:{m}"
            for dt in daytypes(t["service_id"]):
                found[dt].add((hhmm, t.get("trip_headsign", "").strip()))

    if not found:
        sys.exit("no departures found for that stop and route (check the stop id and that the route stops there)")
    print("times:")
    for dt in ("weekday", "saturday", "sunday"):
        items = sorted(found.get(dt, []))
        print(f"  {dt}:")
        for hhmm, head in items:
            note = head.replace('"', "'")
            print(f'    - {{ t: "{hhmm}", note: "{note}" }}' if note else f'    - "{hhmm}"')


if __name__ == "__main__":
    main()
