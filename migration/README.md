# Meridian / Offline migration

**Source → Audit → Backup → Restore → Stage → Visual review**

The CLI accepts a normalized local export. There is no production connector, login transfer, remote fetch or traffic switch. The original database export, user records and object metadata still need an independent protected backup before any real migration.

## Walk the example

After `npm ci`, run this from the repository root with Node 24. The example uses the licensed terrace photographs and fictional documents.

```sh
work=$(mktemp -d)
mkdir -m 700 "$work/vault"
node migration/cli.ts sample "$work/source"
node migration/cli.ts plan "$work/source"
run=$(node migration/cli.ts stage "$work/source" "$work/vault" 1,1,3)
node migration/cli.ts verify "$work/vault/$run"
node migration/cli.ts review "$work/vault/$run"
```

Open the [draft](http://127.0.0.1:4192/t/example/sundowner), [legacy share](http://127.0.0.1:4193/showcase?token=example&item=publishedTours&id=sundowner) and [saved current view](http://127.0.0.1:4193/t/example/sundowner?view=view-1). The published route starts at Sun Deck. The saved current view opens Sea Lookout at 342°. The draft calls the second scene Overlook.

Both review ports reject writes. External navigation controls are disabled. Stop with Ctrl+C. To roll back the review, start it with a previously verified stage directory. The studio library stays separate.

## Input contract

Use private directories on encrypted storage outside any Git checkout. Keep the vault at mode 0700. Only run review on a trusted single-user machine. Local processes can access the loopback ports. Normal shutdown removes the temporary SQLite copy, a crash may leave one behind. Treat the inventory, backup, review report and browser history as confidential.

| Input | Contents |
| --- | --- |
| `inventory.json` | One bucket, an array of `documents` and an array of `objects`. See the [executable schema](inventory.ts) and the generated example. |
| `documents[]` | Owner, original ID, branch (`draft` or `published`), title, description, exit settings and ordered legacy `tourData`. Retain each snapshot independently. Include the original views, transforms and actions. |
| `views[].start` | Verified texture yaw and pitch in degrees. Explicitly record zero for a confirmed neutral start. Record the evidence used to establish it alongside the private export. |
| `objects[]` | Exact decoded path, generation string and lowercase SHA-256 digest. For referenced files, supply a verified layout and heading. Heading is the texture longitude in degrees at world yaw zero. |
| `<digest>` | Original bytes directly alongside the inventory. Multiple path records may reference identical bytes. Preserve unreferenced objects too. |

The adapter accepts the known Firebase download URI form, checks the bucket and owner/tour path, discards the query and never requests the URI. Preserve raw token-bearing records only in restricted backups. Review all outbound links before release. The URL filter catches common token parameters and cannot establish that an arbitrary URL is safe to publish.

## What each command proves

- **plan** reads each listed file, checks its hash, checks declared image metadata and resolves the graph. Diagnostics use zero-based inventory positions. Reconcile the list independently against the source capture. Unknown files absent from the manifest cannot be discovered from counts.
- **stage** takes an independently established `drafts,published,objects` count triple. Any mismatch or audit blocker stops the run. It copies the bundle, restores it into a second directory, checks both copies, decodes panoramas, verifies original hashes and reads back every imported version. Unreferenced objects remain in the backup. Keep enough disk space for both copies, originals and derivatives.
- **verify** checks the staged file set and SHA-256 digests. A completed directory is identified by the converter version and inventory digest. Replay verifies the existing stage. A changed inventory creates a new one. Incomplete work never becomes a selectable stage. Checksums detect corruption. Keep an authenticated copy of the manifest independently to detect deliberate replacement.
- **review** opens a read-only database copy. Private `review.json` contains links for each branch, entry, current viewpoint, individual scene and valid publication alias. Only the published branch resolves through `/showcase`. The legacy query's owner field grants no draft access.

## Release gates

1. Reconcile identities, branch counts, per-path generations and hashes with an independent export. Prove restore from a separate encrypted backup. Resolve every orphan, unsupported image, empty view, missing publication target and conflicting index/ID mapping explicitly. Never infer eye order from `3DTB` or image dimensions.
2. Compare every scene against reference captures in both branches. Check landmarks at the seam, horizon, initial pitch, heading, both eyes where applicable, marker position and scale, return paths, linked tours and exit links. The flat viewer presents one eye. Raw transforms survive in the backup. Review conversion accuracy independently.
3. Map ownership to authenticated identities and test isolation before enabling edits. Audit existing storage tokens and rotate or revoke them safely before restoring access. Confirm control of each legacy domain separately. Validate existing shared links against publications and all draft variants against denial.
4. Only after approval, freeze writes, capture the final delta, repeat reconciliation and switch a small reviewed cohort with its dependencies. Retain the previous release and an immediate maintenance fallback. On any privacy leak, missing media or incorrect route, stop traffic, revert the route pointer and reconcile writes before resuming. No cutover action is implemented here.

See the [synthetic rehearsal](../rehearsal/README.md) for fault injection and the [integration spec](meridian.spec.ts) for branch and file access checks.

### Metadata-only review

When object downloads are blocked, a separate report can still examine a protected Firestore REST capture and object metadata. Run `node migration/metadata.ts <private-directory>` with a restored `restore.json` and independently recorded `source.sha256`. The capture contains a bucket name, timestamp, raw document array and object metadata array. The output is a private offline HTML report. It compares branches, checks route keys, resolves hotspot destinations and records provisional directions. All image, stereo and orientation checks remain blocked. This command has no promotion path.
