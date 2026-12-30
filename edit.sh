#!/usr/bin/env bash
cd "$(dirname "$0")"
node server.js "${1:-3000}" --edit
