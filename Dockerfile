# Monify: Vite React SPA + Hono API on Node, one container.
FROM node:22-slim
WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund

COPY . .
RUN npm run build && npm prune --omit=dev

ENV NODE_ENV=production MONIFY_HOST=0.0.0.0
# Antideploy injects PORT and DATABASE_URL at runtime.
CMD ["node", "--import", "tsx", "server/index.ts"]
