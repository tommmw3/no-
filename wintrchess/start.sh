#!/bin/bash
set -e

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
DATA_DIR="$SCRIPT_DIR/data/db"
mkdir -p "$DATA_DIR"

# Start MongoDB in background if not already running
if ! pgrep -x mongod > /dev/null; then
    mongod --dbpath "$DATA_DIR" --logpath "$DATA_DIR/mongod.log" --fork --quiet
    echo "MongoDB started"
else
    echo "MongoDB already running"
fi

# Start the wintrchess server
export AUTH_SECRET="${AUTH_SECRET:-wintrchess-dev-secret-key-replit-2024}"
export DATABASE_URI="mongodb://localhost/wintrchess"
export ORIGIN="${ORIGIN:-https://50a49ddc-afc1-480a-ae6e-bd095624eef4-00-2g8faitnxit7a.sisko.replit.dev}"
export NODE_ENV="${NODE_ENV:-development}"
export PORT="${PORT:-8080}"

cd "$SCRIPT_DIR"
exec node server/dist/index.js
