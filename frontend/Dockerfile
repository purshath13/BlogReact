# Stage 1: Build static bundle
FROM node:20-alpine AS builder
WORKDIR /app

COPY package*.json ./
RUN npm ci

COPY . .
# Match this ARG/ENV name to the key inside frontend/.env.example
ARG VITE_API_URL=/api
ENV VITE_API_URL=${VITE_API_URL}
RUN npm run build

# Stage 2: Minimal unprivileged runtime image (UID 101, port 8080)
FROM nginxinc/nginx-unprivileged:1.27-alpine AS runner

ENV NGINX_ENVSUBST_FILTER=BACKEND_URL
ENV BACKEND_URL=http://blog-backend-svc:5000

COPY default.conf.template /etc/nginx/templates/default.conf.template
# Keep /app/dist for standard Vite; change to /app/build only if vite.config.js sets outDir: 'build'
COPY --from=builder --chown=101:101 /app/dist /usr/share/nginx/html

USER 101
EXPOSE 8080

HEALTHCHECK --interval=30s --timeout=3s --start-period=10s --retries=3 \
  CMD wget -qO- http://127.0.0.1:8080/healthz || exit 1