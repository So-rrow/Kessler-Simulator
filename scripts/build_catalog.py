#!/usr/bin/env python3
"""Build a normalized Earth-orbit catalog from CelesTrak SATCAT and all GP/OMM elements."""
import csv, json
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
    on_orbit = [r for r in all_rows if not (r.get("DECAY_DATE") or "").strip()]
    earth = [r for r in on_orbit if (r.get("ORBIT_CENTER") or "EA") == "EA" and (r.get("ORBIT_TYPE") or "ORB") == "ORB"]
    earth_by_id = {str(r.get("NORAD_CAT_ID")): r for r in earth}
    with open("data/gp-all.json", encoding="utf-8") as f:
        raw_omm = json.load(f)
    if not isinstance(raw_omm, list) or not raw_omm:
        raise SystemExit("CelesTrak all-object GP response is empty or not an array")
    # Keep only catalogued objects still in Earth orbit. SATCAT records without
    # GP/OMM elements remain in the statistics but are not assigned fake positions.
    seen = {}
    for item in raw_omm:
        object_id = str(item.get("NORAD_CAT_ID") or "")
        if object_id in earth_by_id:
            seen[object_id] = item
    omm = list(seen.values())
    if not omm:
        raise SystemExit("No GP/OMM elements matched current Earth-orbit SATCAT records")
    fields = ["OBJECT_NAME","OBJECT_ID","NORAD_CAT_ID","OBJECT_TYPE","OPS_STATUS_CODE","OWNER","LAUNCH_DATE","DECAY_DATE","PERIOD","INCLINATION","APOGEE","PERIGEE","RCS","ORBIT_CENTER","ORBIT_TYPE","DATA_STATUS_CODE"]
    satcat = [{k: (r.get(k) or None) for k in fields} for r in earth]
    active_codes = {"+","P","B","S","X"}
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
            "gpAll": "https://celestrak.org/NORAD/elements/gp.php?GROUP=all&FORMAT=JSON",
            "gpDataset": "All available GP/OMM objects matched to current Earth-orbit SATCAT records"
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
