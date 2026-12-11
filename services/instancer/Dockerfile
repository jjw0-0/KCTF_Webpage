# syntax=docker/dockerfile:1

FROM node:24-alpine AS dependencies
WORKDIR /app
COPY package.json package-lock.json ./
ARG TARGETARCH
RUN --mount=type=cache,id=kctf-npm-instancer-${TARGETARCH},target=/root/.npm,sharing=locked \
    npm ci --omit=dev --no-audit --no-fund

FROM node:24-alpine AS runtime
WORKDIR /app
RUN apk add --no-cache docker-cli docker-cli-buildx docker-cli-compose

COPY --from=dependencies /app/package.json /app/package-lock.json ./
COPY --from=dependencies /app/node_modules ./node_modules

COPY src ./src
COPY gateway ./gateway

ENV INSTANCER_PORT=7000
ENV INSTANCER_DATA_DIR=/data
EXPOSE 7000

CMD ["npm", "start"]
