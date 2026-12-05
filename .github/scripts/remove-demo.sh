#!/usr/bin/env bash
# Remove the demo of a line (its containers, its network, its files):   bash .github/scripts/remove-demo.sh <line>
set -uo pipefail
LINE="${1:-2026.11.30}"
case "${LINE}" in 2026.11.30) ;; *) echo "No line ${LINE}: the demo has 2026.11.30." ; exit 1 ;; esac
ROOT="$(cd "$(dirname "$0")/../.." && pwd)" ; TAG="${LINE//./-}" ; NAME="huginn-steps-${TAG}"
docker rm -f "${NAME}" "${NAME}-db" > /dev/null 2>&1 ; docker network rm "${NAME}-net" > /dev/null 2>&1
rm -rf "${ROOT}/demo-app/${TAG}"
echo "The demo of Huginn ${LINE} is removed."
