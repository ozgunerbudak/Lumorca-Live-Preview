#!/usr/bin/env bash
set -o pipefail
label="$1"
shift
log=$(mktemp)
trap 'rm -f -- "$log"' EXIT
if ! "$@" 2>&1 | tee "$log"; then
  details=$(tail -n 55 "$log" | tr -d '\r')
  details=${details//%/%25}
  details=${details//$'\n'/%0A}
  printf '::error title=%s::%s\n' "$label" "$details"
  exit 1
fi
