# syntax=docker/dockerfile:1
# Build context: repository root (npm workspaces).

FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json tsconfig.base.json ./
COPY server/package.json server/
RUN npm ci --workspace server --include-workspace-root=false
COPY server server
RUN npm run build --workspace server

FROM node:22-alpine AS runtime
ENV NODE_ENV=production
WORKDIR /app
COPY package.json package-lock.json ./
COPY server/package.json server/
RUN npm ci --workspace server --include-workspace-root=false --omit=dev && npm cache clean --force
COPY --from=build /app/server/dist server/dist
USER node
WORKDIR /app/server
EXPOSE 3000
# Same image runs the API (default) or the worker: `command: ["node", "dist/main.worker.js"]`.
CMD ["node", "dist/main.api.js"]
