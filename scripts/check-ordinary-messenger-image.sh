#!/usr/bin/env bash
set -euo pipefail
base=${1:?reviewed base image required}
candidate=${2:?candidate image required}
revision=${3:?source revision required}
bundle=${4:?independently built server bundle required}
test -s "$bundle"
docker image inspect "$base" "$candidate" | jq -e --arg revision "$revision" '
  def unchanged: .Config | del(.Labels["org.opencontainers.image.revision"], .Labels["io.leaderbot.runtime.ffmpeg"], .Labels["io.leaderbot.ordinary-messenger-handoff"]);
  .[0] as $base | .[1] as $new | ($base.RootFS.Layers|length) as $n |
  $base.Os=="linux" and $new.Os==$base.Os and $base.Architecture=="amd64" and
  $new.Architecture==$base.Architecture and $n>0 and ($new.RootFS.Layers|length)>$n and
  $base.RootFS.Type=="layers" and $new.RootFS.Type==$base.RootFS.Type and
  $new.RootFS.Layers[:$n]==$base.RootFS.Layers and ($base|unchanged)==($new|unchanged) and
  $new.Config.Labels["org.opencontainers.image.revision"]==$revision and
  $new.Config.Labels["io.leaderbot.runtime.ffmpeg"]=="8.1.4-r0" and
  $new.Config.Labels["io.leaderbot.ordinary-messenger-handoff"]=="v1"'
expected="$(sha256sum "$bundle"|cut -d' ' -f1)"
actual="$(docker run --rm --network none --entrypoint sha256sum "$candidate" /app/dist/index.cjs|cut -d' ' -f1)"
test "$expected" = "$actual"
# Compare entries, metadata, link targets and contents, omitting only the server
# entrypoint. This includes the original billing probe, migration tools and site.
temp="$(mktemp -d)"
trap 'rm -rf "$temp"' EXIT
for image in base candidate; do
  docker run --rm --network none --entrypoint tar "${!image}" -C /app -cf - . > "$temp/$image.tar"
done
python3 - "$temp" <<'PY'
import hashlib, sys, tarfile
from pathlib import Path, PurePosixPath
def inventory(archive):
    result = {}
    with tarfile.open(archive) as source:
        for member in source:
            path = PurePosixPath(member.name)
            if path.is_absolute() or '..' in path.parts or path in result:
                raise ValueError('invalid archive path')
            if str(path) == 'dist/index.cjs':
                if not member.isfile():
                    raise ValueError('expected a regular server bundle')
                content = None
            elif member.isfile():
                with source.extractfile(member) as stream:
                    content = hashlib.file_digest(stream, 'sha256').hexdigest()
            elif member.issym() or member.islnk():
                content = member.linkname
            elif member.isdir():
                content = None
            else:
                raise ValueError('unexpected archive type')
            result[path] = (member.type, member.mode, member.uid, member.gid, content)
    return result
root = Path(sys.argv[1])
if inventory(root/'base.tar') != inventory(root/'candidate.tar'):
    raise SystemExit('application tree differs outside the reviewed server entrypoint')
PY
docker run --rm --network none --entrypoint sh "$candidate" -ec '
  apk info --installed "ffmpeg=8.1.4-r0"
  ffmpeg -nostdin -hide_banner -loglevel error -f lavfi -i color=size=16x16:rate=1 -frames:v 1 -f null -
  node --check /app/dist/index.cjs'
