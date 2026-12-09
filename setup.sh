#!/usr/bin/env bash
# Booxury — one-time bootstrap setup.
# Installs deps, spins up PostgreSQL, writes .env, migrates & seeds the DB.
# Start the database and load .env before running pnpm dev.
set -euo pipefail

cd "$(dirname "$0")"

GREEN='\033[0;32m'; YELLOW='\033[1;33m'; NC='\033[0m'
info()  { echo -e "${GREEN}[setup]${NC} $*"; }
warn()  { echo -e "${YELLOW}[warn]${NC} $*"; }

# ---------- 0. Prerequisites ----------
command -v node >/dev/null || { echo "Node.js >=20 required. https://nodejs.org"; exit 1; }
command -v pnpm >/dev/null || { echo "pnpm 9 required. Try: corepack enable pnpm"; exit 1; }

runtime="${BOOXURY_CONTAINER_RUNTIME:-auto}"
case "$runtime" in
  auto)
    runtime=none
    for candidate in podman docker; do
      if command -v "$candidate" >/dev/null && "$candidate" info >/dev/null 2>&1; then
        runtime="$candidate"
        break
      fi
    done
    ;;
  docker|podman)
    if ! command -v "$runtime" >/dev/null || ! "$runtime" info >/dev/null 2>&1; then
      warn "$runtime is unavailable. Start its service and retry."
      exit 1
    fi
    ;;
  none) ;;
  *) warn "Set BOOXURY_CONTAINER_RUNTIME to docker, podman, auto, or none."; exit 1 ;;
esac

# Read only dotenv values rather than executing an existing .env as a script.
if [[ -f .env ]]; then
  DATABASE_URL="$(node --env-file=.env -p 'process.env.DATABASE_URL || ""')"
  export DATABASE_URL
fi
configured_port=""
if [[ -n "${DATABASE_URL:-}" && "$runtime" != none ]]; then
  if ! configured_port="$(node -e 'try { console.log(new URL(process.env.DATABASE_URL).port || "5432") } catch { process.exit(1) }')"; then
    warn "DATABASE_URL must be a valid PostgreSQL URL."
    exit 1
  fi
fi
db_port="${BOOXURY_DB_PORT:-${configured_port:-5433}}"
if ! [[ "$db_port" =~ ^[1-9][0-9]{0,4}$ ]] || (( db_port > 65535 )); then
  warn "BOOXURY_DB_PORT must be between 1 and 65535."
  exit 1
fi
if [[ -n "$configured_port" && "$configured_port" != "$db_port" ]]; then
  warn "DATABASE_URL uses port $configured_port. Match BOOXURY_DB_PORT or update DATABASE_URL before using a different database."
  exit 1
fi
if [[ "$runtime" == none && -z "${DATABASE_URL:-}" ]]; then
  warn "No available container runtime. Start Docker/Podman or set DATABASE_URL for an existing PostgreSQL database."
  exit 1
fi
export DATABASE_URL="${DATABASE_URL:-postgresql://booxury:booxury_dev@127.0.0.1:$db_port/booxury}"

pg_container=booxury-pg
if [[ "$db_port" != 5433 ]]; then
  pg_container="booxury-pg-$db_port"
fi

# ---------- 1. Install dependencies ----------
info "Installing dependencies..."
pnpm install
info "Generating Prisma client..."
pnpm --filter @booxury/database generate

# ---------- 2. Database container ----------
if [[ "$runtime" != none ]]; then
  info "Using $runtime for PostgreSQL on port $db_port ($pg_container)."
  if "$runtime" inspect "$pg_container" >/dev/null 2>&1; then
    "$runtime" start "$pg_container" >/dev/null || {
      warn "Could not start $pg_container. Check whether port $db_port is already in use."
      exit 1
    }
  else
    "$runtime" run -d --name "$pg_container" \
      -e POSTGRES_DB=booxury \
      -e POSTGRES_USER=booxury \
      -e POSTGRES_PASSWORD=booxury_dev \
      -p "127.0.0.1:$db_port:5432" \
      docker.io/library/postgres:16-alpine || {
      warn "Check whether port $db_port is in use. On a new checkout, retry with BOOXURY_DB_PORT=5434."
      exit 1
    }
  fi

  if ! "$runtime" port "$pg_container" 5432/tcp | grep -Eq ":$db_port$"; then
    warn "$pg_container does not publish PostgreSQL on port $db_port."
    exit 1
  fi
  for i in {1..30}; do
    if "$runtime" exec "$pg_container" pg_isready -h 127.0.0.1 -U booxury -d booxury >/dev/null 2>&1; then break; fi
    if (( i == 30 )); then
      warn "PostgreSQL did not become ready. Check: $runtime logs $pg_container"
      exit 1
    fi
    sleep 1
  done
fi

# ---------- 3. Environment files ----------
SECRET=""
if [[ -f .env ]]; then
  SECRET="$(node --env-file=.env -p 'process.env.NEXTAUTH_SECRET || process.env.AUTH_SECRET || ""')"
fi
if [[ -z "$SECRET" ]]; then
  SECRET="$(node -p 'require("node:crypto").randomBytes(32).toString("hex")')"
fi

if [ ! -f .env ]; then
  info "Creating root .env..."
  cat > .env <<EOF
DATABASE_URL="${DATABASE_URL}"
AUTH_SECRET="${SECRET}"
NEXTAUTH_SECRET="${SECRET}"
NEXTAUTH_URL="http://localhost:3000"
NEXTAUTH_API_URL="http://localhost:3001"
NEXT_PUBLIC_API_URL="http://localhost:3001"
R2_ACCOUNT_ID=""
R2_ACCESS_KEY_ID=""
R2_SECRET_ACCESS_KEY=""
R2_BUCKET_NAME="booxury-production"
R2_PUBLIC_URL="http://localhost:3000/production"
NODE_ENV="development"
EOF
else
  warn "Root .env already exists — leaving it untouched."
fi

if [ ! -f apps/web/.env ]; then
  info "Creating apps/web/.env..."
  cat > apps/web/.env <<EOF
AUTH_SECRET="${SECRET}"
NEXTAUTH_SECRET="${SECRET}"
NEXTAUTH_URL="http://localhost:3000"
NEXTAUTH_API_URL="http://localhost:3001"
NEXT_PUBLIC_API_URL="http://localhost:3001"
NODE_ENV="development"
EOF
else
  warn "apps/web/.env already exists — leaving it untouched."
fi

# ---------- 4. Migrate & seed ----------
info "Applying database migrations..."
pnpm db:migrate
info "Seeding base data + demo users..."
pnpm db:seed
info "Seeding demo designs & orders..."
pnpm --filter @booxury/database demo:seed

# ---------- 5. Done ----------
echo
info "Setup complete! 🎉"
echo "  Web:  http://localhost:3000   (Customer: demo@booxury.local / demo123)"
echo "  API:  http://localhost:3001/health"
echo
if [[ "$runtime" != none ]]; then
  echo "Start the local database again with: $runtime start $pg_container"
fi
echo "Load the project environment and run: set -a; source .env; set +a; pnpm dev"
echo "PDF worker (separate terminal):  pnpm --filter @booxury/api worker"
