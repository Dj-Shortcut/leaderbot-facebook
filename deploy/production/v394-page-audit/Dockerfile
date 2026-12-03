ARG AUDIT_BASE_IMAGE
FROM ${AUDIT_BASE_IMAGE} AS tools
RUN apk add --no-cache "ffmpeg=8.1.4-r0"

FROM tools AS runtime
ARG SOURCE_REVISION
LABEL org.opencontainers.image.revision="${SOURCE_REVISION}" \
      io.leaderbot.runtime.ffmpeg="8.1.4-r0" \
      io.leaderbot.v394-page-audit="v1"
RUN rm -rf /app/dist
COPY dist/ /app/dist/
