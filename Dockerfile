# ---- build the storefront and admin UI ----
FROM node:24-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY . .
RUN npx vite build

# ---- runtime: API + prebuilt UI, production dependencies only ----
FROM node:24-alpine
ENV NODE_ENV=production STATIC_DIR=/app/dist UPLOAD_DIR=/app/uploads
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund && npm cache clean --force
COPY server ./server
COPY --from=build /app/dist ./dist
# Uploaded product images live here; mount a volume so they survive restarts.
RUN mkdir /app/uploads && chown node:node /app/uploads
USER node
EXPOSE 3001
HEALTHCHECK --interval=15s --timeout=3s --retries=5 CMD wget -qO- http://localhost:3001/api/health || exit 1
# Node 24 runs TypeScript directly; no compile step for the server.
CMD ["node", "server/index.ts"]
