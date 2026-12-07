#!/usr/bin/env bash
# Runs the Supabase migrations, seed and journey checks on a throwaway local
# Postgres 16 (no Docker or Supabase account needed). Usage: npm run test:db
set -euo pipefail
cd "$(dirname "$0")/.."
PGBIN=${PGBIN:-/usr/lib/postgresql/16/bin}
DIR=$(mktemp -d)
PORT=${PGPORT_TEST:-54329}
RUN=""
if [ "$(id -u)" = "0" ]; then chown postgres "$DIR"; RUN="runuser -u postgres --"; fi
cleanup() { $RUN "$PGBIN/pg_ctl" -D "$DIR/data" stop -m immediate >/dev/null 2>&1 || true; rm -rf "$DIR"; }
trap cleanup EXIT
$RUN "$PGBIN/initdb" -D "$DIR/data" -U postgres -A trust >/dev/null
$RUN "$PGBIN/pg_ctl" -D "$DIR/data" -o "-p $PORT -k $DIR" -l "$DIR/log" start >/dev/null
export PGOPTIONS="--client_min_messages=warning"
PSQL="$RUN env PGOPTIONS=$PGOPTIONS $PGBIN/psql -h $DIR -p $PORT -U postgres -d postgres -v ON_ERROR_STOP=1 -q"
$PSQL -f supabase/tests/stub_supabase.sql
for f in supabase/migrations/*.sql; do echo "• $f"; $PSQL -f "$f"; done
$PSQL -f supabase/seed.sql
# The Beta 2.0 migrations are pasted by hand into existing projects: running them twice must be harmless.
for f in supabase/migrations/2026120700000*.sql; do echo "• again: $f"; $PSQL -f "$f"; done
echo "• supabase/tests/journeys.sql"
$PSQL -o /dev/null -f supabase/tests/journeys.sql
