# Google Play "What's new"

Each release needs one folder named after its version, with one plain-text file per Play Store language:

```text
distribution/whatsnew/X.Y.Z/en-US.txt
distribution/whatsnew/X.Y.Z/fr-FR.txt
```

`en-US.txt` and `fr-FR.txt` are required. Other Play languages may be added with the same `<language>.txt` naming. Each text is at most 500 characters, the Google Play limit; keep it to what users notice, and leave the full list to `CHANGELOG.md`.

Check a version with:

```sh
node scripts/google-play.mjs check-whats-new X.Y.Z
```

The release tag workflow runs the same check before building, then sends these texts with the bundle to the internal testing track.
