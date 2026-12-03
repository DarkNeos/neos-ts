# GitHub Actions production build

Opening or updating a pull request against `main` starts the **CI** workflow. A push to `main` also checks the revision that landed. The workflow ends with a downloadable production build. The internal GitLab mirror continues to publish the site with its existing [.gitlab-ci.yml](../.gitlab-ci.yml).

## Build inputs

One Ubuntu job checks out the event revision, initializes the pinned `neos-filed` submodule with `npm run fields:init`, and installs dependencies with Node.js 24 and `npm ci`. The protobuf bindings are already tracked. The job runs TypeScript and ESLint, copies `neos.config.prod.json` over `neos.config.json` in the runner checkout, and runs `npm run build:prod` with the existing CDN base.

## Inspect the result

Open **Checks** on the PR and select **Check and build** to inspect each step. Download **dist** from the workflow run's **Artifacts** section. The archive root contains the contents of `dist/`. Verify that `index.html` references the production CDN, the referenced bundles exist under `assets/`, and `neos-assets/fields/` contains the pinned field artwork.
