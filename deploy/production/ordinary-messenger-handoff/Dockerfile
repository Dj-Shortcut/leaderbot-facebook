ARG NODE_BASE_IMAGE=node:24-alpine@sha256:d32cdf619f63fe0471182d08996dd516c6275bb5fd31ae06e55a570bd9e1ad43
ARG HANDOFF_BASE_IMAGE
FROM ${NODE_BASE_IMAGE} AS builder
WORKDIR /app
RUN corepack enable
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY patches ./patches
RUN pnpm install --frozen-lockfile
COPY . .
RUN pnpm exec esbuild server/_core/index.ts --platform=node --bundle --format=cjs --external:vite --outfile=dist/index.cjs

FROM scratch AS handoff_bundle
COPY --from=builder /app/dist/index.cjs /index.cjs

FROM ${HANDOFF_BASE_IMAGE} AS runtime
ARG SOURCE_REVISION
ARG FFMPEG_VERSION=8.1.4-r0
LABEL org.opencontainers.image.revision="${SOURCE_REVISION}" \
      io.leaderbot.runtime.ffmpeg="${FFMPEG_VERSION}" \
      io.leaderbot.ordinary-messenger-handoff="v1"
RUN apk add --no-cache "ffmpeg=${FFMPEG_VERSION}"
COPY --from=builder /app/dist/index.cjs /app/dist/index.cjs
