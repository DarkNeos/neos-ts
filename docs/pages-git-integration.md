# Automatic deployments for the neos-ts Pages project

The `Cloudflare Pages` check on [PR #25](https://github.com/DarkNeos/neos-ts/pull/25/checks) came from the Cloudflare Workers and Pages GitHub App. A push can reach the `neos-ts` Pages project on both the production branch and preview branches. GitHub Actions runs [Check and build](../.github/workflows/ci.yml) separately.

## Retiring automatic deployments

In the Cloudflare dashboard, open the `neos-ts` Pages project connected to `DarkNeos/neos-ts`. Under **Settings → Build → Branch control**, turn off automatic production branch deployments, set preview branch deployments to **None**, and save. Reopen the settings to verify both values. To roll back, restore the branch settings recorded before the change.

These project settings control deployments triggered by Git pushes. The [manual Workers deployment](cloudflare-deployment.md) uses Wrangler and the GitLab pipeline publishes its production build to object storage.

## Verification

Push a new commit to a branch in `DarkNeos/neos-ts` with an open PR targeting `main`. A fork PR cannot exercise the Pages trigger. Check the new head SHA after `Check and build` finishes. Its check runs should include a successful GitHub Actions build and no `Cloudflare Pages` run. Historical runs remain visible on earlier commits.

Cloudflare documents these settings in its [branch deployment controls](https://developers.cloudflare.com/pages/configuration/branch-build-controls/).
