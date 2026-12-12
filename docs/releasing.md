# Publish a release as ezurinho

The release workflow uses `${{ github.token }}`. GitHub treats that token as
`github-actions[bot]`. The bot can upload the userscript, but it cannot own the
release as `ezurinho`.

Do this to publish as `ezurinho`:

```bash
gh auth login --hostname github.com --git-protocol https
gh auth status
gh api user --jq .login        # must print ezurinho
```

The classic token needs the `repo` scope. A fine-grained token needs
`Contents: Read and write` and `Metadata: Read`.

Build the userscript first. Create the release from `main`. This command creates
the tag too:

```bash
gh release create v8.14.254 \
  --repo ezurinho/nitro-wraith \
  --target main \
  --title "nitro-wraith 8.14.254" \
  --notes-file RELEASE_NOTES.md \
  nitro-wraith.user.js nitro-wraith.meta.js SHA256SUMS.txt
```

Check the author and the hashes:

```bash
gh release view v8.14.254 --repo ezurinho/nitro-wraith --json author,assets
gh release download v8.14.254 --repo ezurinho/nitro-wraith --dir /tmp/nitro-check
cd /tmp/nitro-check && sha256sum -c SHA256SUMS.txt
```

Do not change the workflow token.
