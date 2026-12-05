# Google Play "What's new"

A release may have a "What's new" text for the Play Store: one folder named after its version, with one plain-text file per Play Store language:

```text
distribution/whatsnew/X.Y.Z/en-US.txt
distribution/whatsnew/X.Y.Z/fr-FR.txt
```

The texts are optional. Without a folder, the bundle is uploaded without release notes; add them in the Play Console if needed. Each file is named `<language>.txt` with a Play language code and holds at most 500 characters, the Google Play limit; keep it to what users notice, and leave the full list to `CHANGELOG.md`.

Check a version with:

```sh
node scripts/google-play.mjs check-whats-new X.Y.Z
```

The release tag workflow runs the same check before building, then publishes these texts with the bundle to Google Play production. Develop builds on the internal track use the texts of the version in `package.json`, if any.
