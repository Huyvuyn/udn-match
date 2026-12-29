# Stage 1: Build React + Vite frontend
FROM node:24-slim AS builder
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY index.html tsconfig.json vite.config.ts ./
COPY public ./public
COPY src ./src
RUN npm run build

# Stage 2: Minimal production runtime (Zero runtime npm deps, built-in node:sqlite WAL)
FROM node:24-slim AS runner
WORKDIR /app

ENV NODE_ENV=production
ENV HOST=0.0.0.0
ENV PORT=3456
ENV TRUST_PROXY=true
ENV ENABLE_DEMO_PROFILES=false
ENV ALLOW_DEV_OTP=false
ENV DATABASE_PATH=/app/data/udnmatch.db

COPY --from=builder /app/package.json ./package.json
COPY --from=builder /app/dist ./dist
COPY --from=builder /app/public ./public
COPY server ./server

RUN mkdir -p /data /app/data && chown -R node:node /app /data
USER node

EXPOSE 3456
VOLUME ["/data"]

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:' + (process.env.PORT || 3456) + '/api/health').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["node", "server/index.mjs"]
