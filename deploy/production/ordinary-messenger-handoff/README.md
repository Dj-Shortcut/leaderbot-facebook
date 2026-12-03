# Ordinary Messenger adapter on the settled v394 release

This candidate connects one verified Messenger conversation to the ordinary staging Worker through the existing Fly callback. The signed handoff authenticates the native message, Page, subject, consent, privacy and binding epochs, test window and durable receipt. The window and owner bindings default to inactive. Building an artifact does not configure or open the window.

## Build and rehearse

From a full checkout, run the following against a new local directory.

    node scripts/prepare-ordinary-messenger-handoff.mjs prepare /tmp/ordinary-v394
    pnpm --dir /tmp/ordinary-v394/apps/image-gen install --frozen-lockfile
    pnpm --dir /tmp/ordinary-v394/apps/image-gen audit --audit-level=moderate
    pnpm --dir /tmp/ordinary-v394/apps/image-gen check
    pnpm --dir /tmp/ordinary-v394/apps/image-gen test

The recipe fixes the original Fly deployment identity, release number, source revision, app tree and image digest. It brings over the ordinary adapter and test, the two queue/replay hooks, a type re-export for the older layout, the previously reviewed dependency patches and the frozen-clock test adjustment. The Fly application continues to verify the original Meta webhook. The Worker accepts only its independently signed scoped handoff. The older private pilot and the public cutover router are separate paths.

The Docker build derives from the exact predecessor. It updates ffmpeg to the version required by the existing artifact gate and replaces only the compiled server in the application directory. The verification checks the base layers, inherited container settings, independently compiled server and every other application file, including the billing probe, static site, migrations and payment operators. PR CI runs the same comparison on a local fixture image. The protected builder verifies the actual registry predecessor, its original source attestation and the settled production Machines before building.

## Promotion after review

After green CI and merge, dispatch **Build trusted production artifact** from protected main with target **image-gen-ordinary-messenger-handoff**. Retain the immutable registry digest, main source SHA, primary provenance and ordinary-messenger-handoff material attestation. Only this protected build can supply the candidate digest for a subsequent separately reviewed manifest promotion. The promotion records both the signed recipe under reviewedOrdinaryMessengerMaterials[digest] and the normal runtime source, repository, rollback, CI and schema entries.

The protected deploy rechecks the signed material and actual predecessor. It still requires a successful billing-trigger runtime probe and its original exact success output before rollout. After an authorized rollout, verify both Machines and the ordinary Messenger click and delivery before declaring the customer path live. This build introduces no payment activation, generation request or webhook rerouting.
