# Kairos API (Step 14). Build context: the repository root, because the npm workspaces share
# one package-lock.json and the shared types (packages/shared).

# ---- Stage 1: compile TypeScript with the development tools ----
FROM node:24-slim AS build
WORKDIR /app
# Manifests first: this layer (the slow npm ci) is reused until a dependency changes.
COPY package.json package-lock.json .npmrc tsconfig.base.json ./
COPY packages/shared/package.json packages/shared/
COPY apps/api/package.json apps/api/
COPY apps/mock-bank/package.json apps/mock-bank/
COPY apps/web/package.json apps/web/
RUN --mount=type=cache,target=/root/.npm npm ci --ignore-scripts --include-workspace-root --workspace=@kairos/shared --workspace=@kairos/api
COPY packages/shared packages/shared
COPY apps/api apps/api
RUN npm run build -w @kairos/shared && npm run build -w @kairos/api \
  && find apps/api/dist -name "*.test.js*" -delete && rm -rf apps/api/dist/test

# ---- Stage 2: run with production dependencies and compiled JavaScript only ----
FROM node:24-slim
ENV NODE_ENV=production
WORKDIR /app
COPY package.json package-lock.json .npmrc ./
COPY packages/shared/package.json packages/shared/
COPY apps/api/package.json apps/api/
COPY apps/mock-bank/package.json apps/mock-bank/
COPY apps/web/package.json apps/web/
RUN --mount=type=cache,target=/root/.npm npm ci --omit=dev --ignore-scripts --workspace=@kairos/api
COPY --from=build /app/packages/shared/dist packages/shared/dist
COPY --from=build /app/apps/api/dist apps/api/dist
# Never run as root: "node" is the unprivileged user of the official image.
USER node
WORKDIR /app/apps/api
EXPOSE 3000
HEALTHCHECK --interval=10s --timeout=3s --start-period=20s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:3000/api/health').then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))"]
CMD ["node", "dist/server.js"]
