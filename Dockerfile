# The API on Render (rome-api). A container, not Render's own Node runtime: Relate's Linux library needs glibc
# 2.39+, and Render's Node machines are older. Debian 13 (trixie) has glibc 2.41.
FROM node:24-trixie-slim
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY server.js ./
COPY server ./server
COPY queries ./queries
COPY openings.rl ./
ENV NODE_ENV=production
CMD ["node", "server.js"]
