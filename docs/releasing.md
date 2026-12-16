# Publish a release as ezurinho

The repository token belongs to `github-actions[bot]`. A release created with
that token shows the bot as the author. The release workflow no longer creates
releases. It builds, checks and uploads assets only when the release already
exists.

The owner creates the release with the `ezurinho` token. Then CI fills it.

## Local flow

1. Log in as the owner and check the account.

```bash
gh auth login --hostname github.com --git-protocol https
gh auth status
gh api user --jq .login        # must print ezurinho
```

2. Build and check the userscript.

```bash
node tools/build.js
node tools/verify-release.js vX.Y.Z .
sha256sum nitro-wraith.user.js nitro-wraith.meta.js > SHA256SUMS.txt
```

3. Create the release and its tag as `ezurinho`.

```bash
gh release create vX.Y.Z \
  --repo ezurinho/nitro-wraith \
  --target main \
  --title "NITRO WRAITH — X.Y.Z" \
  --notes-file .release-notes.md \
  nitro-wraith.user.js nitro-wraith.meta.js SHA256SUMS.txt
```

4. Check the author and the downloaded hashes.

```bash
gh release view vX.Y.Z --repo ezurinho/nitro-wraith --json author,assets
gh release download vX.Y.Z --repo ezurinho/nitro-wraith --dir /tmp/nitro-check
cd /tmp/nitro-check && sha256sum -c SHA256SUMS.txt
```

The API must return `ezurinho` as the release author.

## CI role

`release.yml` runs after `check` and waits for the Windows job. It uploads
assets only to an existing release. If the release is missing, it prints a
notice and stops. It never calls `gh release create`.

It also takes an optional `version` input, so the documented manual run picks
the version explicitly:

```bash
gh workflow run release.yml --repo ezurinho/nitro-wraith -f version=X.Y.Z
```

The input defaults to the version in `src/00-header.js`. When it is ahead of
the source, `tools/release.js prepare` bumps the version markers to it and the
tag, the release title and the notes use it; when it matches the source, the
normal publish/sync decision runs. A malformed value or one behind the source
fails the prepare step before any tag is created.

Do not put the owner token in a workflow, a repository secret or a commit.

## Release ownership

Only `ezurinho` creates a release. Run this step from a local shell with the
owner token. A workflow may build files and attach them to a release that
already exists. A workflow must not create a release with `GITHUB_TOKEN`,
because that author is `github-actions[bot]`.

```bash
gh release create vX.Y.Z --verify-tag --title "PRODUCT X.Y.Z" \
  --notes-file RELEASE_NOTES.txt
```

Then upload the checked assets with `gh release upload`. Verify the author and
every file before you announce the release.
