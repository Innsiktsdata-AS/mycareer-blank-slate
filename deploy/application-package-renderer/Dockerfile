FROM node:24.14.1-bookworm-slim
RUN apt-get update \
    && apt-get install -y --no-install-recommends libreoffice-writer poppler-utils fonts-liberation \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY --chown=node:node scripts/application-package-renderer.mjs ./renderer.mjs
USER node
ENV APPLICATION_PACKAGE_SOFFICE=/usr/bin/libreoffice \
    APPLICATION_PACKAGE_PDFINFO=/usr/bin/pdfinfo \
    APPLICATION_PACKAGE_RENDERER_HOST=0.0.0.0 \
    APPLICATION_PACKAGE_RENDERER_PORT=55331 \
    APPLICATION_PACKAGE_RENDERER_TMPDIR=/tmp
# Liberation Sans provides Arial-compatible metrics; validate real document layout before activation.
EXPOSE 55331
CMD ["node", "renderer.mjs"]
