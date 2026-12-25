#!/usr/bin/env python3
"""Build a compact Earth-orbit catalog snapshot from CelesTrak SATCAT and GP/OMM."""
import csv, json, os
from collections import Counter
from datetime import datetime, timezone

def read_rows(path):
    with open(path, newline="", encoding="utf-8-sig") as f:
        reader = csv.DictReader(f)
        if not reader.fieldnames or "NORAD_CAT_ID" not in reader.fieldnames:
            raise SystemExit("SATCAT CSV header is missing or invalid")
        return list(reader)

def main():
    all_rows = read_rows("data/satcat.csv")
    with open("data/gp-active.json", encoding="utf-8") as f:
        omm = json.load(f)
    if not isinstance(omm, list) or not omm:
        raise SystemExit("CelesTrak active GP response is empty or not an array")
    seen = {str(item.get("NORAD_CAT_ID")): item for item in omm}
    for path in ["data/gp-fengyun-debris.json", "data/gp-iridium-debris.json", "data/gp-cosmos-debris.json"]:
        with open(path, encoding="utf-8") as f:
            extra = json.load(f)
        if not isinstance(extra, list):
            raise SystemExit("Invalid GP debris response: " + path)
        for item in extra:
            seen[str(item.get("NORAD_CAT_ID"))] = item
    omm = list(seen.values())
    fields = ["OBJECT_NAME","OBJECT_ID","NORAD_CAT_ID","OBJECT_TYPE","OPS_STATUS_CODE","OWNER","LAUNCH_DATE","DECAY_DATE","PERIOD","INCLINATION","APOGEE","PERIGEE","RCS","ORBIT_CENTER","ORBIT_TYPE","DATA_STATUS_CODE"]
    on_orbit = [r for r in all_rows if not (r.get("DECAY_DATE") or "").strip()]
    earth = [r for r in on_orbit if (r.get("ORBIT_CENTER") or "EA") == "EA" and (r.get("ORBIT_TYPE") or "ORB") == "ORB"]
    satcat = [{k: (r.get(k) or None) for k in fields} for r in earth]
    active_codes = {"+","P","B","S","X"}
    earth_by_id = {str(r.get("NORAD_CAT_ID")): r for r in earth}
    active_ids = {key for key, row in earth_by_id.items() if row.get("OBJECT_TYPE") == "PAY" and row.get("OPS_STATUS_CODE") in active_codes}
    debris_ids = {key for key, row in earth_by_id.items() if row.get("OBJECT_TYPE") == "DEB"}
    rocket_ids = {key for key, row in earth_by_id.items() if row.get("OBJECT_TYPE") == "R/B"}
    gp_ids = {str(item.get("NORAD_CAT_ID")) for item in omm}
    counts = {
        "catalogRecords": len(all_rows),
        "satcatRecords": len(earth),
        "allOnOrbitRecords": len(on_orbit),
        "earthOrbitRecords": len(earth),
        "payloads": sum(r.get("OBJECT_TYPE") == "PAY" for r in earth),
        "activePayloads": sum(r.get("OBJECT_TYPE") == "PAY" and r.get("OPS_STATUS_CODE") in active_codes for r in earth),
        "debris": sum(r.get("OBJECT_TYPE") == "DEB" for r in earth),
        "rocketBodies": sum(r.get("OBJECT_TYPE") == "R/B" for r in earth),
        "objectTypes": dict(Counter((r.get("OBJECT_TYPE") or "UNK") for r in earth)),
        "operationalStatuses": dict(Counter((r.get("OPS_STATUS_CODE") or "?") for r in earth)),
        "gpElementsCombined": len(omm),
        "gpActiveElements": len(gp_ids & active_ids),
        "gpDebrisElements": len(gp_ids & debris_ids),
        "gpRocketBodyElements": len(gp_ids & rocket_ids)
    }
    snapshot = {
        "schemaVersion": 1,
        "generatedAt": datetime.now(timezone.utc).isoformat(),
        "provider": "CelesTrak",
        "sources": {
            "satcat": "https://celestrak.org/pub/satcat.csv",
            "gpActive": "https://celestrak.org/NORAD/elements/gp.php?GROUP=active&FORMAT=JSON",
            "gpBreakupLaunches": ["1999-025", "1997-051", "1993-036"]
        },
        "counts": counts,
        "satcat": satcat,
        "omm": omm
    }
    with open("data/catalog.json", "w", encoding="utf-8") as f:
        json.dump(snapshot, f, ensure_ascii=False, separators=(",", ":"))
        f.write("\n")
    print("Snapshot:", snapshot["generatedAt"], counts)

if __name__ == "__main__":
    main()
