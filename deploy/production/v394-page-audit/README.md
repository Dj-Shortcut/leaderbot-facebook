# Private Page permission audit on v394

The protected builder reconstructs the settled v394 application with the
owner-only callback and exclusive Page checks from [Leaderbot v2 PR #17](https://github.com/Dj-Shortcut/leaderbot-v2/pull/17) at
`28362385291cfb577427e0e7c7e2d031d770c184`. The source manifest fixes the
original image and source, the previously reviewed dependency maintenance
patch, the deterministic clock-test correction and the resulting application
tree. Before promoting this recipe, publish the source-only OCI input to the
existing private app registry and verify its pinned digest and contents there.
The input contains one Git archive with 21 files from the [private source run](https://github.com/Dj-Shortcut/leaderbot-v2/actions/runs/47270140097).
The builder verifies the OCI digest, contents hash, size and Git archive commit
before extracting it. Its temporary reader login expires outside the build.
No cross-repository credential is required.

The build runs the native frozen-lock dependency audit, static checks, unit and
Redis integration tests, the synthetic owner-session OAuth flow and the native
ingress rehearsal. It recompiles the entire application with its original
`build:docker` command, checks the HTML entry's browser assets and adds the
callback module. The image inherits the v394 runtime and upgrades ffmpeg to
8.1.4-r0. Every published distribution member must match the complete audited
build. The remaining app files and the startup configuration must match v394.
Private sources, distribution bytes and compiler diagnostics stay on the
protected runner or inside the existing private Fly app registry.

PR CI uses synthetic images to prove the distribution restrictions. After
normal review, green main CI and green source-specific fixture CI, dispatch
**Build trusted production artifact** on main with
`image-gen-v394-page-audit`. Check the SLSA provenance, signed Page materials
predicate and distribution inventory checksum. Review the immutable digest
in a separate promotion PR with the builder commit and the corresponding
`reviewedPageAuditMaterials` entry. Preserve v394 as the settled rollback image.
The protected build leaves the Machines, owner window and public routes alone.
