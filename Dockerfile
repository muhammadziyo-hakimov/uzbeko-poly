# Single-server image: serves the built client and the Socket.IO endpoint from one origin.
FROM node:26-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build && npm test

FROM node:26-slim
WORKDIR /app
ENV NODE_ENV=production PORT=8080 DATA_DIR=/data
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY --from=build /app/dist ./dist
COPY src/server ./src/server
COPY src/shared ./src/shared
COPY assets ./assets
RUN mkdir -p /data
VOLUME ["/data"]
EXPOSE 8080
CMD ["node", "src/server/index.ts"]
