#!/usr/bin/env python3
"""Build a normalized Earth-orbit catalog from public CelesTrak GP groups and SATCAT."""
import csv, json
from collections import Counter
from datetime import datetime, timezone

GP_FILES = [
    "gp-active.json",
    "gp-analyst.json",
    "gp-last-30-days.json",
    "gp-fengyun-1c-debris.json",
    "gp-iridium-33-debris.json",
    "gp-cosmos-2251-debris.json",
]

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
    seen = {}
    group_counts = {}
    for path in GP_FILES:
        with open("data/" + path, encoding="utf-8") as f:
            group_data = json.load(f)
        if not isinstance(group_data, list):
            raise SystemExit(f"CelesTrak response in {path} is not a JSON array")
        group_counts[path.removeprefix("gp-").removesuffix(".json")] = len(group_data)
        for item in group_data:
            object_id = str(item.get("NORAD_CAT_ID") or "")
            if object_id not in earth_by_id:
                continue
            current = seen.get(object_id)
            if current is None or str(item.get("EPOCH", "")) > str(current.get("EPOCH", "")):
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
        "gpRocketBodyElements": len(gp_ids & rocket_ids),
        "gpGroupRecords": group_counts
    }
    snapshot = {
        "schemaVersion": 1,
        "generatedAt": datetime.now(timezone.utc).isoformat(),
        "provider": "CelesTrak",
        "sources": {
            "satcat": "https://celestrak.org/pub/satcat.csv",
            "gpGroups": ["active", "analyst", "last-30-days", "fengyun-1c-debris", "iridium-33-debris", "cosmos-2251-debris"],
            "gpDataset": "Union of public CelesTrak GP/OMM groups, deduplicated by NORAD catalog ID and matched to current Earth-orbit SATCAT records"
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
