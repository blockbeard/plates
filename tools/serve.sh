#!/bin/sh
# Local preview of the site: http://127.0.0.1:8780/
cd "$(dirname "$0")/../site" && exec python3 -m http.server 8780 --bind 127.0.0.1
