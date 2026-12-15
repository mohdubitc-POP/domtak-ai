# GCP Cloud Run Production Dockerfile (Node 22 + FFmpeg + React SPA)
FROM node:22-slim AS client-builder
WORKDIR /app/client
COPY client/package*.json ./
RUN npm ci
COPY client/ ./
COPY modules/ /app/modules/
RUN npm run build

FROM node:22-slim
RUN apt-get update && apt-get install -y ffmpeg unzip python3 python3-pip && pip3 install --no-cache-dir --break-system-packages pymupdf && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY server/package*.json ./server/
RUN cd server && npm ci --omit=dev
COPY server/ ./server/
COPY modules/ ./modules/
COPY docs/AUTO_STAGE_DIRECTOR_BRAIN.md ./docs/AUTO_STAGE_DIRECTOR_BRAIN.md
COPY --from=client-builder /app/client/dist ./client/dist

ENV PORT=8080
EXPOSE 8080
CMD ["node", "server/src/index.js"]
