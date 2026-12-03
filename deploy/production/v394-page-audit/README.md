# Private Page permission audit on v394

The protected build reconstructs the settled v394 application with the temporary
owner-only Page permission callback from Leaderbot v2 PR #13 at
`ca20322a1105b570eaacc7aecb7e4d35241fff8c`. The source manifest records the
exact base image, source tree, maintenance overlay, native entry patch, updated
test clock and reconstructed candidate tree. Maintenance uses the previously
reviewed package-manager patch and ffmpeg 8.1.4-r0 required by the release
checks. The resulting image inherits the v394 distribution and replaces the
native server bundle and adds its callback module. Other application files,
labels, startup and process configuration are verified against the predecessor.

PR CI tests the public recipe and Docker restrictions with fixtures. Only the
protected `production` environment on reviewed main can fetch the pinned
private v2 input. Its checkout requires `LEADERBOT_V2_SOURCE_READ` with
read-only contents access to just the v2 repository. Private diagnostics stay
on the runner. The native application's frozen dependencies are fully audited.
Its own esbuild version must match v2's exact lock entry; this build does not
install the Worker development toolchain. The protected builder runs the
actual Page authentication and ingress tests before accessing the registry.

After main CI passes, dispatch **Build trusted production artifact** on main
with `image-gen-v394-page-audit`. The existing environment reviewer controls
admission. Verify its SLSA provenance, Page materials predicate and bundle
checksums. Review promotion in a separate PR using the emitted digest and
builder commit with the associated `reviewedPageAuditMaterials` entry. Preserve
v394 as the settled rollback image and source. No Fly deployment, environment
window, webhook switch or payment setting is performed by this recipe.
