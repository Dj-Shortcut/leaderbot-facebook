ARG NODE_BASE_IMAGE=node:24-alpine@sha256:d32cdf619f63fe0471182d08996dd516c6275bb5fd31ae06e55a570bd9e1ad43
ARG PILOT_BASE_IMAGE
FROM ${NODE_BASE_IMAGE} AS builder
WORKDIR /app
RUN corepack enable
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY patches ./patches
RUN pnpm install --frozen-lockfile
COPY . .
RUN pnpm run build:docker

FROM scratch AS pilot_dist_evidence
COPY --from=builder /app/dist /dist

FROM ${PILOT_BASE_IMAGE} AS runtime
ARG SOURCE_REVISION
ARG FFMPEG_VERSION=8.1.4-r0
LABEL org.opencontainers.image.revision="${SOURCE_REVISION}" \
      io.leaderbot.runtime.ffmpeg="${FFMPEG_VERSION}" \
      io.leaderbot.owner-photo-pilot="v1"
RUN apk add --no-cache "ffmpeg=${FFMPEG_VERSION}" && rm -rf /app/dist
COPY --from=builder /app/dist /app/dist
