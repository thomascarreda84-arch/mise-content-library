#!/usr/bin/env bash
# Verifies the migration + RLS policies on a throwaway local Postgres (needs pgvector installed).
# Usage: PGHOST=/path/to/socket PGPORT=5433 PGUSER=postgres ./scripts/verify-db.sh
set -euo pipefail
DB="mise_verify_$$"
here="$(cd "$(dirname "$0")/.." && pwd)"
createdb "$DB"
trap 'dropdb --if-exists "$DB"' EXIT
psql -q -v ON_ERROR_STOP=1 -d "$DB" -f "$here/supabase/tests/supabase_shim.sql"
for f in "$here"/supabase/migrations/*.sql; do
  echo "Applying $(basename "$f")"
  psql -q -v ON_ERROR_STOP=1 -d "$DB" -f "$f"
done
psql -v ON_ERROR_STOP=1 -d "$DB" -f "$here/supabase/tests/rls_test.sql"
