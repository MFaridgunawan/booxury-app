# syntax=docker/dockerfile:1
FROM node:22-bookworm-slim

RUN apt-get update \
    && apt-get install -y --no-install-recommends ca-certificates openssl poppler-utils \
    && rm -rf /var/lib/apt/lists/* \
    && npm install --global pnpm@9.0.0

WORKDIR /app
COPY . .
RUN --mount=type=cache,target=/pnpm/store pnpm install --frozen-lockfile --store-dir=/pnpm/store \
    && pnpm --filter @booxury/api exec node -e "require('bcrypt')" \
    && pnpm --filter @booxury/database generate
ENV NEXT_TELEMETRY_DISABLED=1 \
    TURBO_TELEMETRY_DISABLED=1
ARG BOOXURY_WEB_MODE=dev
ARG BOOXURY_API_HOST_PORT=3001
RUN --mount=type=cache,target=/app/apps/web/.next/cache \
    if [ "$BOOXURY_WEB_MODE" = start ]; then \
      NEXT_PUBLIC_API_URL="http://localhost:$BOOXURY_API_HOST_PORT" pnpm --filter @booxury/web build; \
    fi
