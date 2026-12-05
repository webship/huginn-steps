#!/usr/bin/env bash
# The demo of this pack's own suite: Huginn's dated release from its official image on GHCR, by digest (its web server
# and its job worker in one container, capped at 1 GB), with PostgreSQL by digest beside it (384 MB), on a network of
# their own. No default seed (its agents fetch other sites): the admin and a scenario of made-up agents with no
# network are made by demo/huginn-demo.rb, the admin's password given on its input. The secrets come from files only
# you can read: never from a command line.
#   HUGINN_DEMO_PASSWORD_FILE=… HUGINN_DEMO_SECRET_FILE=… bash .github/scripts/build-demo.sh <line>   (2026.11.30)
set -uo pipefail
LINE="${1:-2026.11.30}"
case "${LINE}" in
  2026.11.30) HUGINN='ghcr.io/huginn/huginn@sha256:1fe9274ebf5f3d6e20ece08d9ce4dabb8e4e4b4ac39ca2f6ddc3d7bd68614035' ; PORT=8783 ;;
  *) echo "No line ${LINE}: the demo has 2026.11.30." ; exit 1 ;;
esac
PG='docker.io/library/postgres@sha256:f9cf3e1f0066f0eb0c48707d864f0ac5941e9ff454a072077d97a4d278d07d73'   # 17.12-alpine
for f in "${HUGINN_DEMO_PASSWORD_FILE:-}" "${HUGINN_DEMO_SECRET_FILE:-}" ; do
  [ -n "${f}" ] && [ -s "${f}" ] || { echo "Set HUGINN_DEMO_PASSWORD_FILE and HUGINN_DEMO_SECRET_FILE to files only you can read (the admin's password, 12 characters or more; the app's secret, 64 or more)." ; exit 1 ; }
done
[ "$(wc -c < "${HUGINN_DEMO_SECRET_FILE}")" -ge 64 ] || { echo "The app's secret must be 64 characters or more." ; exit 1 ; }
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
TAG="${LINE//./-}" ; NAME="huginn-steps-${TAG}" ; NET="${NAME}-net" ; DIR="${ROOT}/demo-app/${TAG}"
docker rm -f "${NAME}" "${NAME}-db" > /dev/null 2>&1 ; docker network rm "${NET}" > /dev/null 2>&1
rm -rf "${DIR}" ; mkdir -p "${DIR}" ; chmod 700 "${DIR}"
( umask 077
  printf 'POSTGRES_USER=huginn\nPOSTGRES_DB=huginn\nPOSTGRES_PASSWORD=%s\n' "$(openssl rand -hex 24)" > "${DIR}/db.env"
  { echo 'DATABASE_ADAPTER=postgresql' ; echo 'DATABASE_HOST=db' ; echo 'DATABASE_PORT=5432' ; echo 'DATABASE_NAME=huginn'
    echo 'DATABASE_USERNAME=huginn' ; echo "DATABASE_PASSWORD=$(sed -n 's/^POSTGRES_PASSWORD=//p' "${DIR}/db.env")"
    echo 'DO_NOT_CREATE_DATABASE=true' ; echo 'DO_NOT_SEED=true' ; echo "APP_SECRET_TOKEN=$(tr -d '\n' < "${HUGINN_DEMO_SECRET_FILE}")"
    echo "DOMAIN=127.0.0.1:${PORT}" ; echo 'TIMEZONE=UTC'
    # One Puma process, not its two-worker cluster: with the job worker that came to the 1 GB cap at rest.
    echo 'WEB_CONCURRENCY=1' ; } > "${DIR}/huginn.env" )
docker network create "${NET}" > /dev/null || exit 1
docker run -d --name "${NAME}-db" --network "${NET}" --network-alias db --memory 384m --memory-swap 384m \
  --env-file "${DIR}/db.env" "${PG}" > /dev/null || exit 1
for i in $(seq 1 60) ; do docker exec "${NAME}-db" pg_isready -U huginn -q && break ; sleep 1 ; done
docker run -d --name "${NAME}" --network "${NET}" --memory 1g --memory-swap 1g -p "127.0.0.1:${PORT}:3000" \
  --env-file "${DIR}/huginn.env" "${HUGINN}" > /dev/null || exit 1
for i in $(seq 1 180) ; do
  [ "$(curl -s -o /dev/null -w '%{http_code}' "http://127.0.0.1:${PORT}/users/sign_in")" = 200 ] && break ; sleep 2
done
docker cp "${ROOT}/demo/huginn-demo.rb" "${NAME}:/tmp/huginn-demo.rb" > /dev/null || exit 1
docker exec -i "${NAME}" bash -lc 'cd /app && bundle exec rails runner /tmp/huginn-demo.rb' < "${HUGINN_DEMO_PASSWORD_FILE}" 2>&1 | grep -E '^The demo:|Error|error' | sed -E 's/[0-9a-f]{32,}/…/g'
if [ "$(curl -s -o /dev/null -w '%{http_code}' "http://127.0.0.1:${PORT}/users/sign_in")" = 200 ] ; then
  echo "The demo of Huginn ${LINE} is up at http://127.0.0.1:${PORT} (the user admin)." ; exit 0
fi
echo "The demo of Huginn ${LINE} did not answer." ; docker logs --tail 40 "${NAME}" 2>&1 | sed -E 's/[0-9a-f]{32,}/…/g' ; exit 1
