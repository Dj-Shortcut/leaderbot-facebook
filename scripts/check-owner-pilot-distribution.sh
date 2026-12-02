#!/usr/bin/env bash
set -euo pipefail

if [[ $# != 4 ]]; then
  echo "Usage: $0 BASE_IMAGE PILOT_IMAGE SOURCE_REVISION BUILDER_TAR" >&2
  exit 2
fi
base=$1
pilot=$2
revision=$3
builder_tar=$4
test -s "$builder_tar"
evidence="$(mktemp -d)"
trap 'rm -rf "$evidence"' EXIT

docker image inspect "$base" "$pilot" | jq -e --arg revision "$revision" '
  def inherited_config: .Config | .Labels = (.Labels // {}) | del(.Labels["org.opencontainers.image.revision"],
    .Labels["io.leaderbot.runtime.ffmpeg"], .Labels["io.leaderbot.owner-photo-pilot"]);
  .[0] as $base | .[1] as $pilot | ($base.RootFS.Layers | length) as $count |
  $base.Os == "linux" and $pilot.Os == $base.Os and
  $base.Architecture == "amd64" and $pilot.Architecture == $base.Architecture and
  $base.RootFS.Type == "layers" and $pilot.RootFS.Type == $base.RootFS.Type and
  $count > 0 and ($pilot.RootFS.Layers | length) > $count and
  $pilot.RootFS.Layers[:$count] == $base.RootFS.Layers and
  ($base | inherited_config) == ($pilot | inherited_config) and
  $pilot.Config.Labels["org.opencontainers.image.revision"] == $revision and
  $pilot.Config.Labels["io.leaderbot.runtime.ffmpeg"] == "8.1.4-r0" and
  $pilot.Config.Labels["io.leaderbot.owner-photo-pilot"] == "v1"'

docker run --rm --network none --entrypoint tar "$base" -C /app -cf - . > "$evidence/predecessor.tar"
docker run --rm --network none --entrypoint tar "$pilot" -C /app -cf - . > "$evidence/pilot.tar"
python3 - "$evidence" "$builder_tar" <<'PY'
import hashlib
import sys
import tarfile
from pathlib import Path, PurePosixPath

def inventory(archive_path):
    files = {}
    with tarfile.open(archive_path) as archive:
        for member in archive:
            path = PurePosixPath(member.name)
            if not path.parts:
                continue
            if path.is_absolute() or ".." in path.parts or path in files:
                raise SystemExit(f"Invalid archive path in {archive_path.name}: {path}")
            if member.isfile():
                with archive.extractfile(member) as content:
                    value = hashlib.file_digest(content, "sha256").hexdigest()
            elif member.isdir():
                value = None
            elif member.issym() or member.islnk():
                value = member.linkname
            else:
                raise SystemExit(f"Unexpected file type in {archive_path.name}: {path}")
            kind = tarfile.REGTYPE if member.isfile() else member.type
            files[path] = (kind, member.mode, member.uid, member.gid, value)
    return files

def subtree(files, dist):
    return {p: v for p, v in files.items() if (p.parts[0] == "dist") == dist}

evidence = Path(sys.argv[1])
built = subtree(inventory(Path(sys.argv[2])), True)
pilot = inventory(evidence / "pilot.tar")
if not built or built != subtree(pilot, True):
    raise SystemExit("The published dist paths, metadata or SHA-256 contents differ from the build.")
if subtree(inventory(evidence / "predecessor.tar"), False) != subtree(pilot, False):
    raise SystemExit("The published /app tree outside dist differs from its predecessor.")
print(f"Verified the complete distribution ({len(built)} entries) and all remaining application files.")
PY

docker run --rm --network none --entrypoint sh "$pilot" -ec '
  apk info --installed "ffmpeg=8.1.4-r0"
  ffmpeg -nostdin -hide_banner -loglevel error -f lavfi -i color=size=16x16:rate=1 -frames:v 1 -f null -
  cd /app/dist
  test -s public/index.html
  for bundle in index migrate-production credit-migration-definer-grants \
                billing-trigger-runtime-preflight enable-test-payments rotate-facebook-page-token; do
    test -s "$bundle.cjs"
    node --check "$bundle.cjs"
  done'
