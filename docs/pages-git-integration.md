# Automatic deployments for the neos-ts Pages project

The `Cloudflare Pages` check on [PR #25](https://github.com/DarkNeos/neos-ts/pull/25/checks) came from the Cloudflare Workers and Pages GitHub App. A push can reach the `neos-ts` Pages project on both the production branch and preview branches. GitHub Actions runs [Check and build](../.github/workflows/ci.yml) separately.

## Retiring automatic deployments

The repository's deployment policy is to remove `DarkNeos/neos-ts` from the selected repositories in the [Cloudflare Workers and Pages GitHub App installation](https://github.com/organizations/DarkNeos/settings/installations/34338613). This revokes the app's Git access for every Pages or Workers project connected to this repository. To restore that access, add the repository to the installation again and verify the intended projects' branch settings in Cloudflare.

The [manual Workers deployment](cloudflare-deployment.md) uses Wrangler credentials. The GitLab pipeline publishes its production build to object storage.

## Verification

Push a new commit to a branch in `DarkNeos/neos-ts` with an open PR targeting `main`. A fork PR cannot exercise the Pages trigger. Check the new head SHA after `Check and build` finishes. Its check runs should include a successful GitHub Actions build and no `Cloudflare Pages` run. Historical runs remain visible on earlier commits.

When only one Pages project should stop building, Cloudflare provides [production and preview branch controls](https://developers.cloudflare.com/pages/configuration/branch-build-controls/).
