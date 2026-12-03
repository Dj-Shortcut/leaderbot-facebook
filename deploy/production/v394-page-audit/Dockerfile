ARG AUDIT_BASE_IMAGE
FROM ${AUDIT_BASE_IMAGE} AS runtime
ARG SOURCE_REVISION
LABEL org.opencontainers.image.revision="${SOURCE_REVISION}" \
      io.leaderbot.runtime.ffmpeg="8.1.4-r0" \
      io.leaderbot.v394-page-audit="v1"
RUN apk add --no-cache "ffmpeg=8.1.4-r0"
COPY --chmod=0644 index.cjs leaderbot-page-audit.mjs /app/dist/
