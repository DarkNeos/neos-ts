# GitHub Actions production build

Contributors can inspect the production build on pull requests targeting `main`. The same workflow runs again on a push to `main` so the published site comes from the commit that landed.

## Build and artifact

One Ubuntu job checks out the event revision, initializes the pinned `neos-filed` submodule with `npm run fields:init`, and installs dependencies with Node.js 24 and `npm ci`. The protobuf bindings are already tracked. The job runs TypeScript and ESLint, copies `neos.config.prod.json` over `neos.config.json` in the runner checkout, and runs `npm run build:prod` with the existing CDN base.

Download `dist` from the workflow run's **Artifacts** section. Its root contains the contents of `dist/`, including `index.html`, bundled JavaScript and CSS, and `neos-assets/` with the pinned field art.

## MinIO deployment

The deploy job requires a successful build and a push to `refs/heads/main`. It downloads the artifact from its own run into `dist/`. It checks for the site entry point before syncing the directory to `s3://mycard/neos` at `https://minio.moenext.com:9000`. The former `minio.mycard.moe` hostname redirects bucket requests to this endpoint. The CLI signs requests for the destination host. The sync removes destination objects absent from this build. Runs for `main` are serialized to keep two syncs from writing at the same time.

Configure the existing MinIO deployment credentials as Actions secrets named `AWS_ACCESS_KEY_ID` and `AWS_SECRET_ACCESS_KEY`. Only the sync step receives these values. Removing the root GitLab pipeline retires its deployment job when the migration reaches the GitLab mirror.

## Verification

Open the latest PR run. Check the type check, lint, production build and artifact upload steps, and confirm the deploy job was skipped. Download `dist`, check that `index.html` references the production CDN, and inspect the referenced bundles and `neos-assets/fields/`. After merge, inspect the separate push run for the merge commit and its MinIO sync result.
