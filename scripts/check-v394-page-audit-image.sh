#!/usr/bin/env bash
set -euo pipefail
[[ $# == 4 ]]
base=$1
image=$2
revision=$3
inputs=$4
umask 077
root=$(mktemp -d)
stage='package layer'
# The private tree can appear in Docker/tar errors or Node syntax diagnostics.
# Only fixed gate names and the allowlisted report below may reach Actions.
exec 3>&1
exec >/dev/null 2>&1
cleanup() {
  local status=$?
  rm -rf "$root"
  if [[ $status != 0 ]]; then printf 'Page audit image check failed: %s (%d)\n' "$stage" "$status" >&3; fi
}
trap cleanup EXIT

# Build the one allowed OS change without any application build context, with
# the same builder as the runtime. An unproven different package layer fails.
docker buildx build --platform linux/amd64 --load --iidfile "$root/tools.id" \
  --build-arg "AUDIT_BASE_IMAGE=$base" - <<'DOCKER'
ARG AUDIT_BASE_IMAGE
FROM ${AUDIT_BASE_IMAGE} AS tools
RUN apk add --no-cache "ffmpeg=8.1.4-r0"
DOCKER
stage='image configuration and ancestry'
docker image inspect "$base" "$(cat "$root/tools.id")" "$image" | jq -e --arg revision "$revision" '
  def inherited: .Config | .Labels=(.Labels // {}) | del(.Labels["org.opencontainers.image.revision"],.Labels["io.leaderbot.runtime.ffmpeg"],.Labels["io.leaderbot.v394-page-audit"]);
  .[0] as $base | .[1] as $tools | .[2] as $new | ($base.RootFS.Layers|length) as $n |
  $new.Os=="linux" and $new.Architecture=="amd64" and $n>0 and
  $tools.RootFS.Layers[:$n]==$base.RootFS.Layers and ($tools.RootFS.Layers|length)==($n+1) and
  $new.RootFS.Layers[:($n+1)]==$tools.RootFS.Layers and ($new.RootFS.Layers|length)==($n+3) and
  ($base|inherited)==($new|inherited) and $new.Config.Labels["io.leaderbot.runtime.ffmpeg"]=="8.1.4-r0" and
  $new.Config.Labels["io.leaderbot.v394-page-audit"]=="v1" and $new.Config.Labels["org.opencontainers.image.revision"]==$revision'

stage='application layer paths'
docker image save --platform linux/amd64 --output "$root/image.tar" "$image"
python3 - "$root/image.tar" <<'PY'
import json, sys, tarfile
from pathlib import PurePosixPath

with tarfile.open(sys.argv[1]) as image:
    manifests = json.load(image.extractfile('manifest.json'))
    if len(manifests) != 1:
        raise ValueError('single image required')
    # The independently proved tools layer precedes these final two layers.
    for layer in manifests[0]['Layers'][-2:]:
        with tarfile.open(fileobj=image.extractfile(layer), mode='r|*') as overlay:
            for entry in overlay:
                path = PurePosixPath(entry.name)
                if path.is_absolute() or '..' in path.parts:
                    raise ValueError('non-relative layer path')
                if any('xattr' in key for key in entry.pax_headers):
                    raise ValueError('unexpected extended layer attribute')
                if path == PurePosixPath('app') and entry.isdir():
                    continue
                if path == PurePosixPath('app/.wh.dist') and entry.isreg() and entry.size == 0:
                    continue
                if path.parts[:2] != ('app', 'dist') or not (entry.isdir() or entry.isreg()):
                    raise ValueError('unexpected application layer entry')
PY

stage='full distribution and preserved application paths'
for name in base candidate; do
  target=$base
  if [[ $name == candidate ]]; then target=$image; fi
  docker run --rm --read-only --network none --entrypoint tar "$target" -C /app -cf - . > "$root/$name.tar"
done
python3 - "$root" "$inputs/dist" > "$root/report" <<'PY'
import hashlib, json, os, stat, sys, tarfile
from pathlib import Path, PurePosixPath

root, dist = map(Path, sys.argv[1:])

def sha(file):
    return hashlib.file_digest(file, 'sha256').hexdigest()

def inventory(archive, *, verify_modes=False):
    with tarfile.open(archive) as tar:
        app, distribution = {}, {}
        for entry in tar:
            path = PurePosixPath(entry.name)
            if path.is_absolute() or '..' in path.parts:
                raise ValueError('unexpected tar path')
            digest = sha(tar.extractfile(entry)) if entry.isfile() else None
            if path.parts[:1] == ('dist',):
                key = str(path.relative_to('dist'))
                kind = 'file' if entry.isfile() else 'directory' if entry.isdir() else 'other'
                if verify_modes:
                    mode = {'directory': 0o755, 'file': 0o644}.get(kind)
                    if (entry.uid, entry.gid, entry.mode) != (0, 0, mode):
                        raise ValueError('unexpected distribution type, owner or mode')
                target, record = distribution, (kind, digest)
            else:
                key = str(path)
                target, record = app, (entry.type, entry.mode, entry.uid, entry.gid, entry.linkname,
                                       entry.devmajor, entry.devminor, digest)
            if key in target:
                raise ValueError('duplicate tar path')
            target[key] = record
        return app, distribution

def expected_tree(path):
    entries = {}
    def visit(file):
        key = str(file.relative_to(path))
        info = file.lstat()
        if stat.S_ISDIR(info.st_mode):
            entries[key] = ('directory', None)
            for child in file.iterdir():
                visit(child)
        elif stat.S_ISREG(info.st_mode) and info.st_nlink == 1:
            with file.open('rb') as source:
                entries[key] = ('file', sha(source))
        else:
            raise ValueError('regular build tree required')
    visit(path)
    return entries

prior_app, prior = inventory(root/'base.tar')
current_app, current = inventory(root/'candidate.tar', verify_modes=True)
expected = expected_tree(dist)
if current_app != prior_app or current != expected:
    raise ValueError('image differs from trusted inputs')
for required in ('index.cjs', 'leaderbot-page-audit.mjs'):
    if expected.get(required, (None,))[0] != 'file':
        raise ValueError('required entry missing')
for path in sorted(prior.keys() | current.keys()):
    if prior.get(path) == current.get(path):
        continue
    print(json.dumps({'path_sha256': hashlib.sha256(os.fsencode(path)).hexdigest(),
                      'before': prior.get(path, ('absent',))[0], 'after': current.get(path, ('absent',))[0]}))
PY
stage='installed ffmpeg and JavaScript syntax'
docker run --rm --read-only --network none --entrypoint sh "$image" -ec '
  apk info --installed ffmpeg=8.1.4-r0
  node --check /app/dist/index.cjs
  node --check /app/dist/leaderbot-page-audit.mjs'
cat "$root/report" >&3
printf 'Page audit image check passed.\n' >&3
