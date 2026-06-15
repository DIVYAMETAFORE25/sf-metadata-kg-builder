# syntax=docker/dockerfile:1
# Debian slim (not alpine): the Salesforce CLI launcher uses `env -S` in its
# shebang, which busybox `env` (alpine) doesn't support. Debian's GNU env does.
FROM node:22-slim
WORKDIR /app

# --- Salesforce CLI ---------------------------------------------------------
# Installed so live org connect/retrieve works *inside* the container.
# SF_USE_GENERIC_UNIX_KEYCHAIN makes the CLI use a file-based key store (a
# container has no OS keychain) — required for non-interactive auth like
# `sf org login sfdx-url` to persist & decrypt.
ENV SF_DISABLE_TELEMETRY=true \
    SF_DISABLE_AUTOUPDATE=true \
    SF_USE_GENERIC_UNIX_KEYCHAIN=true \
    HOME=/root
RUN apt-get update \
 && apt-get install -y --no-install-recommends git ca-certificates \
 && rm -rf /var/lib/apt/lists/* \
 && npm install -g @salesforce/cli --no-audit --no-fund \
 && sf --version

# --- App server -------------------------------------------------------------
COPY package.json package-lock.json* ./
RUN npm install --no-audit --no-fund --omit=dev

COPY . .

EXPOSE 8787
CMD ["node", "index.js"]
