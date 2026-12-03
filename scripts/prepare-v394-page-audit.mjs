import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const root = fileURLToPath(new URL('../', import.meta.url));
const [provider, output, ...extra] = process.argv.slice(2);
assert.ok(provider && output && !extra.length, 'Give the pinned v2 checkout and a new private build directory.');
const git = (cwd, ...args) => execFileSync('git', ['-C', cwd, ...args], {encoding:'utf8'}).trim();
const p = JSON.parse(readFileSync(join(root, 'deploy/production/v394-page-audit/source.json')));
const manifest = JSON.parse(readFileSync(join(root, 'deploy/production/apps.json'))).apps['image-gen'];
assert.equal(manifest.reviewedSettledPredecessor?.image, p.baseImage);
assert.equal(manifest.reviewedRollbackSourceCommits[p.baseImage], p.baseCommit);
assert.equal(git(root, 'rev-parse', p.baseCommit + ':apps/image-gen'), p.baseTree);
assert.equal(p.v2Repository, 'Dj-Shortcut/leaderbot-v2');
assert.equal(git(provider, 'rev-parse', 'HEAD'), p.v2Commit);
git(provider, 'diff', '--quiet', p.v2Commit, '--', 'scripts/cutover', 'package.json', 'package-lock.json');
const dir = resolve(output), base = join(dir,'base'), candidate = join(dir,'candidate');
mkdirSync(dir, {mode:0o700});
for (const dest of [base, candidate]) git(root, 'worktree', 'add', '--detach', dest, p.baseCommit);
const patches = [[join(root,'deploy/production/owner-photo-pilot/dependencies.patch'),p.dependenciesPatchSha256],
  [join(resolve(provider),'scripts/cutover/v394-page-auth-register.patch'),p.entryPatchSha256]];
for (const [file, digest] of patches) {
  assert.equal(createHash('sha256').update(readFileSync(file)).digest('hex'), digest);
  git(candidate,'apply','--index','--check',file);
  git(candidate,'apply','--index',file);
}
const clock = 'apps/image-gen/server/generationGuard.atomic.test.ts';
writeFileSync(join(candidate,clock),execFileSync('git',['-C', root,'cat-file','blob',p.clockTestBlob]));
git(candidate,'add','--',clock);
const expected = [clock, ...['package.json','pnpm-lock.yaml','pnpm-workspace.yaml','server/_core/index.ts'].map(f=>'apps/image-gen/'+f)].sort();
assert.deepEqual(git(candidate,'diff','--cached','--name-only',p.baseCommit).split('\n').sort(),expected);
git(candidate,'diff','--cached','--check');
assert.equal(git(candidate,'rev-parse',git(candidate,'write-tree')+':apps/image-gen'),p.candidateTree);
console.log('Verified v394 source, audited dependency overlay and exact v2 entry patch.');
