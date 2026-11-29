# syntax=docker/dockerfile:1
# Build context: repository root (npm workspaces).

FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json tsconfig.base.json ./
COPY web/package.json web/
RUN npm ci --workspace web --include-workspace-root=false
COPY web web
RUN npm run build --workspace web

# Nginx serves the static React build and load-balances /api across the API replicas.
FROM nginx:1.30-alpine
COPY infra/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/web/dist /usr/share/nginx/html
EXPOSE 80
