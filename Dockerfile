# syntax=docker/dockerfile:1

# ---- Dependencies (shared cache layer) ------------------------------------
FROM node:22-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json* ./
RUN npm install --no-audit --no-fund

# ---- Build stage (static frontend) ----------------------------------------
FROM node:22-alpine AS build
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN npm run build

# ---- Web runtime: nginx serves the static SPA + proxies /api/kg-agent -----
FROM nginx:1.27-alpine AS runtime
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 80
CMD ["nginx", "-g", "daemon off;"]

# ---- Agent runtime: Node server that talks to Anthropic -------------------
FROM node:22-alpine AS agent
WORKDIR /app
ENV NODE_ENV=production
# Only production deps are needed to run the proxy server.
COPY package.json package-lock.json* ./
RUN npm install --omit=dev --no-audit --no-fund
COPY server ./server
EXPOSE 8787
CMD ["node", "server/index.mjs"]
