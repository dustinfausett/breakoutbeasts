# Breakout Beasts! game server (serves the client and the WebSocket multiplayer endpoint /ws)
FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY server ./server
COPY shared ./shared
COPY client ./client
COPY test/guide.test.js ./test/guide.test.js
RUN npm run test:guide
COPY test/spectator-skydive.test.js ./test/spectator-skydive.test.js
RUN node --test test/spectator-skydive.test.js
ENV PORT=8080 HOST=0.0.0.0
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=3s CMD wget -qO- "http://127.0.0.1:${PORT:-8080}/healthz" || exit 1
RUN mkdir -p /app/data && chown -R node:node /app/data
USER node
CMD ["node", "server/index.js"]
