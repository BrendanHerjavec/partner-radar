#!/usr/bin/env bash
# Serves the radar page at http://localhost:8765 (only on this computer).
cd "$(dirname "$0")/radar" || exit 1
echo "Partner Radar: http://localhost:8765   (sample run: http://localhost:8765/?demo=1)"
PY=python3; "$PY" -c "" 2>/dev/null || PY=python   # Windows calls it python
exec "$PY" -m http.server 8765 --bind 127.0.0.1
