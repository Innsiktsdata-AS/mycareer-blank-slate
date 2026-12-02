FROM node:24.14.1-bookworm-slim
WORKDIR /app
COPY scripts/application-package-worker-client.mjs /app/worker.mjs
USER node
CMD ["node", "/app/worker.mjs"]
