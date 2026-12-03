#!/usr/bin/env bash
set -euo pipefail
[[ $# == 4 ]]
base=$1
image=$2
revision=$3
inputs=$4
docker image inspect "$base" "$image" | jq -e --arg revision "$revision" '
  def inherited: .Config | .Labels=(.Labels // {}) | del(.Labels["org.opencontainers.image.revision"],.Labels["io.leaderbot.runtime.ffmpeg"],.Labels["io.leaderbot.v394-page-audit"]);
  .[0] as $base | .[1] as $new | ($base.RootFS.Layers|length) as $n |
  $new.Os=="linux" and $new.Architecture=="amd64" and $n>0 and
  $new.RootFS.Layers[:$n]==$base.RootFS.Layers and ($new.RootFS.Layers|length)==($n+2) and
  ($base|inherited)==($new|inherited) and $new.Config.Labels["io.leaderbot.runtime.ffmpeg"]=="8.1.4-r0" and
  $new.Config.Labels["io.leaderbot.v394-page-audit"]=="v1" and $new.Config.Labels["org.opencontainers.image.revision"]==$revision'
root=$(mktemp -d)
trap 'rm -rf "$root"' EXIT
for name in base candidate; do
  target=$base
  if [[ $name == candidate ]]; then target=$image; fi
  # Check that all of /app, including browser, operator and migration assets, stays byte-for-byte identical outside these two files.
  docker run --rm --network none --entrypoint tar "$target" -C /app -cf - --exclude='./dist/index.cjs' --exclude='./dist/leaderbot-page-audit.mjs' . > "$root/$name.tar"
done
python3 - "$root" <<'PY'
import hashlib,pathlib,sys,tarfile
root=pathlib.Path(sys.argv[1])
def contents(file):
    with tarfile.open(file) as tar:
        return {r.name:(r.type,r.mode,r.uid,r.gid,r.linkname,hashlib.file_digest(tar.extractfile(r),'sha256').hexdigest() if r.isfile() else None) for r in tar}
assert contents(root/'base.tar')==contents(root/'candidate.tar'), 'unapproved application path changed'
PY
docker run --rm --network none --entrypoint sh -i "$image" -ec 'cd /app/dist; apk info --installed ffmpeg=8.1.4-r0; node --check index.cjs; node --check leaderbot-page-audit.mjs; sha256sum -c -' < "$inputs/SHA256SUMS"
