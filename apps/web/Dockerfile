# Kairos web (Step 14): the Angular build served by nginx, which also forwards /api to the
# API container. Build context: the repository root (npm workspaces, shared types).

# ---- Stage 1: build Angular for production ----
FROM node:24-slim AS build
# No interactive prompt (analytics) and no watch mode during the build.
ENV CI=true NG_CLI_ANALYTICS=false
WORKDIR /app
COPY package.json package-lock.json .npmrc tsconfig.base.json ./
COPY packages/shared/package.json packages/shared/
COPY apps/api/package.json apps/api/
COPY apps/mock-bank/package.json apps/mock-bank/
COPY apps/web/package.json apps/web/
RUN --mount=type=cache,target=/root/.npm npm ci --ignore-scripts --include-workspace-root --workspace=@kairos/shared --workspace=@kairos/web
COPY packages/shared packages/shared
COPY apps/web apps/web
RUN npm run build -w @kairos/shared && npm run build -w @kairos/web

# ---- Stage 2: static files only, served by an nginx that does not run as root ----
FROM nginxinc/nginx-unprivileged:stable-alpine
COPY apps/web/nginx.conf /etc/nginx/conf.d/default.conf
COPY apps/web/security-headers.conf /etc/nginx/security-headers.conf
COPY --from=build /app/apps/web/dist/web/browser /usr/share/nginx/html
EXPOSE 8080
HEALTHCHECK --interval=10s --timeout=3s --start-period=10s --retries=3 \
  CMD wget -q --spider http://127.0.0.1:8080/index.html || exit 1
