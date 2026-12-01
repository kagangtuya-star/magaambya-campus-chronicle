# Multi-stage Dockerfile for Campus Chronicle (Next.js standalone + better-sqlite3)
FROM node:22-bookworm-slim AS base
WORKDIR /app

FROM base AS deps
RUN apt-get update && apt-get install -y --no-install-recommends python3 make g++ && rm -rf /var/lib/apt/lists/*
COPY package.json package-lock.json* ./
RUN npm ci

FROM base AS builder
COPY --from=deps /app/node_modules ./node_modules
COPY . .
ENV NEXT_TELEMETRY_DISABLED=1
RUN npm run build

FROM base AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
ENV PORT=3000
ENV HOSTNAME=0.0.0.0
ENV DATABASE_PATH=/app/data/campus-chronicle.db
ENV UPLOAD_DIR=/app/data/uploads

RUN mkdir -p /app/data /app/data/uploads

COPY --from=builder /app/.next/standalone ./
COPY --from=builder /app/.next/static ./.next/static
COPY --from=builder /app/presets ./presets
COPY --from=builder /app/src/db ./src/db
COPY --from=builder /app/src/engine ./src/engine
COPY --from=builder /app/src/lib ./src/lib

EXPOSE 3000
VOLUME ["/app/data"]

CMD ["node", "server.js"]
