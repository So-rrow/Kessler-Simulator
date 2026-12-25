#!/usr/bin/env python3
"""Build a compact, dated orbital-catalog snapshot from CelesTrak CSV/OMM."""
import csv, json, os
from collections import Counter
from datetime import datetime, timezone

os.makedirs("data", exist_ok=True)

def rows(path):
    with open(path, newline="", encoding="utf-8-sig") as f:
        return list(csv.DictReader(f))

def main():
    source = rows("data/satcat-on-orbit.csv")
    with open("data/gp-active.json", encoding="utf-8") as f:
        omm = json.load(f)
    if not isinstance(omm, list) or not omm:
        raise SystemExit("CelesTrak GP response is empty or not an array")
    fields = ["OBJECT_NAME","OBJECT_ID","NORAD_CAT_ID","OBJECT_TYPE","OPS_STATUS_CODE","OWNER","LAUNCH_DATE","DECAY_DATE","PERIOD","INCLINATION","APOGEE","PERIGEE","RCS","ORBIT_CENTER","ORBIT_TYPE","DATA_STATUS_CODE"]
    satcat = [{k: (r.get(k) or None) for k in fields} for r in source]
    earth = [r for r in satcat if (r.get("ORBIT_CENTER") or "EA") == "EA" and (r.get("ORBIT_TYPE") or "ORB") == "ORB"]
    active_codes = {"+","P","B","S","X"}
    counts = {
        "satcatRecords": len(satcat),
        "earthOrbitRecords": len(earth),
        "payloads": sum(r.get("OBJECT_TYPE") == "PAY" for r in earth),
        "activePayloads": sum(r.get("OBJECT_TYPE") == "PAY" and r.get("OPS_STATUS_CODE") in active_codes for r in earth),
        "debris": sum(r.get("OBJECT_TYPE") == "DEB" for r in earth),
        "rocketBodies": sum(r.get("OBJECT_TYPE") == "R/B" for r in earth),
        "objectTypes": dict(Counter((r.get("OBJECT_TYPE") or "UNK") for r in satcat)),
        "operationalStatuses": dict(Counter((r.get("OPS_STATUS_CODE") or "?") for r in satcat)),
        "gpActiveElements": len(omm)
    }
    snapshot = {
        "schemaVersion": 1,
        "generatedAt": datetime.now(timezone.utc).isoformat(),
        "provider": "CelesTrak",
        "sources": {
            "satcat": "https://celestrak.org/satcat/records.php?ONORBIT=1&FORMAT=CSV",
            "gp": "https://celestrak.org/NORAD/elements/gp.php?GROUP=active&FORMAT=JSON"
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
