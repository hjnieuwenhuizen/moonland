![MoonLand · Meridian — 360° tour studio](docs/meridian.svg)

<p align="center">
    <a href="https://moonland-prod.firebaseapp.com/meridian/studio"><strong>Open the editor</strong></a>
    &nbsp; · &nbsp;
    <a href="https://moonland-prod.web.app/meridian/explore"><strong>Explore the collection</strong></a>
    &nbsp; · &nbsp;
    <a href="./migration/README.md">Rehearse a migration</a>
</p>

MoonLand started in April 2018 with a simple interaction. Point at a door in a 360° photo and choose where it leads. **Meridian** adds the step through the door.

## Three places &nbsp; / &nbsp; Ten viewpoints

| 01 &nbsp; Ukraine | 02 &nbsp; Ireland | 03 &nbsp; South Africa |
| --- | --- | --- |
| [![Sunlight through the ballroom doors](hosting/gallery/old_hall-thumb.webp)](https://moonland-prod.web.app/meridian/demo/sharivka) | [![Ballycorus stone chimney](hosting/gallery/smelting_tower_01-thumb.webp)](https://moonland-prod.web.app/meridian/demo/ballycorus) | [![Lythwood terrace under the trees](hosting/gallery/lythwood_terrace-thumb.webp)](https://moonland-prod.web.app/meridian/demo/lythwood) |
| [**Sharivka ↗**](https://moonland-prod.web.app/meridian/demo/sharivka) · 3 stops | [**Ballycorus ↗**](https://moonland-prod.web.app/meridian/demo/ballycorus) · 3 stops | [**Lythwood ↗**](https://moonland-prod.web.app/meridian/demo/lythwood) · 4 stops |
| Walk under the balcony. Turn left in the sun gallery to find the bay window. | Follow the hill path through the arch. Choose **Look up** to see a circle of sky. | Cross the lawn into the lodge. The guest room is a separate jump from the lounge. |

[Explore the collection](https://moonland-prod.web.app/meridian/explore) with the arrow keys or select a photograph. Each tour opens without sign-in. The [routes](hosting/showcase.ts) and photographs ship with the website. The maps show the order of the stops. Distances and headings are approximate.

## The movement study

**Try it in a WebGL 2 browser.** Look toward the sea, walk from the shade onto the lawn, then turn around to see where you started.

| 01 &nbsp; Sun Deck | 02 &nbsp; Overlook |
| --- | --- |
| ![Sun Deck panorama detail](prototype/assets/deck-thumb.jpg) | ![Overlook panorama detail](prototype/assets/overlook-thumb.jpg) |
| [Start here](https://moonland-prod.web.app/meridian/). Drag until the marker sits off center. Click **Overlook** and watch the horizon. | Choose **Face Sun Deck**, then take the return marker. Compare **Directional glide** and **Terrace depth study** under **Movement**. |

Drag or use the arrow keys to look around. Pinch or scroll to zoom. The heading strip lets you scrub through a full turn. The small map shows links between scenes, with a wedge for your field of view.

## Build a route

1. Sign in to [Studio](https://moonland-prod.firebaseapp.com/meridian/studio) with an existing Google or email account registered with MoonLand. Create a tour or start with Sundowner. Use upright 2∶1 equirectangular images or 1∶1 top/bottom pairs. JPEG, PNG and WebP are supported up to 16 MiB and 90 megapixels each in the cloud studio.
2. Face a distant landmark in each view. Under **Align heading**, set the current bearing to 0° and apply. Existing pins stay attached to the same pixels. Use **Save arrival view** for a scene without a reliable common heading.
3. Select **Add hotspot** and point at the destination. Drag to reposition it. Link to a scene, another tour or a website. Add a return marker where you want a two-way path.
4. Set the opening view, **Preview** the walk, then **Publish tour**. The viewer follows the published revision. Further saves advance only the draft.

5. Copy the link and open it in a second browser. Select **Publish tour → Withdraw link** to take the tour offline. People who already downloaded a copy can keep it.

> [!IMPORTANT]
> **Anyone with the link can view a published tour.** Only the owner can edit it or read original uploads. Keep backups. Cloud storage is limited and every panorama fetch consumes quota.

### Where your tours live

| Workspace | Persistence | Who can open the link |
| --- | --- | --- |
| [Cloud studio](https://moonland-prod.firebaseapp.com/meridian/studio) | Firebase Authentication and Firestore | Anyone with a published URL |
| [Browser workspace](https://moonland-prod.web.app/meridian/edit/sundowner#edit) | IndexedDB in the original browser profile | This browser profile only |
| Desktop | Local SQLite and files | This computer while the servers run |

The browser workspace remains available for earlier experiments. Its images stay on the device. Clearing site data removes them. No browser or legacy projects are automatically uploaded.

## Run the desktop workspace

With Node.js 24, start both loopback servers from the repository root.

```sh
npm ci
npm start
```

| [Studio · 4190](http://127.0.0.1:4190/t/local/sundowner#edit) | [Viewer · 4191](http://127.0.0.1:4191/t/local/sundowner) |
| --- | --- |
| SQLite and local media in `~/.moonland/meridian` | Reads the selected publication and only its referenced media |

These ports are unauthenticated. Keep them private. Desktop data and the hosted browser library are independent.

## What moves between photographs

The [WebGL renderer](web/renderer.ts) holds the current panorama while it loads and decodes one neighbor. On a calibrated link, the camera keeps yaw, pitch and zoom. The shader reprojects both panoramas along the hotspot bearing over 680 ms. The destination appears first along that axis. A failed load leaves the current view available.

The terrace experiment adds approximate floor and wall distances fitted to those two photographs. Two panoramas cannot recover obscured surfaces. Nearby edges can double or stretch, particularly across large gaps. For unaligned scenes, the shorter transition lands on the saved camera pose. Reduced motion skips the animated step. Touch devices use textures up to 2K wide, desktop up to 4K. Stereo originals retain both eyes and the browser displays the left eye.

## Source map

| Area | Responsibility |
| --- | --- |
| [Domain](domain/tour.ts) | Camera bearings, scene graph, targets and revisions |
| [Studio and viewer](web/app.tsx) | Preact, TypeScript and a shared camera |
| [Cloud studio](hosting/cloud-store.ts) | Owner-scoped drafts, immutable media parts and transactional publication |
| [Browser workspace](hosting/device.ts) | IndexedDB, separate drafts and viewer copies |
| [Local service](server/store.ts) | SQLite transactions, revision conflicts, media processing and publication |
| [2018 import](migration/README.md) | Offline audit, verified restore, staging and visual review |
| [Design studies](prototype/NOTES.md) | The original interactive directions and their Meridian hybrid |

## How the release stays isolated

Firebase Hosting serves Meridian under `/meridian/`. The homepage redirects to the collection. Legacy tour URLs stay in [maintenance](maintenance/). The [release workflow](.github/workflows/meridian.yml) packages only the browser app, licensed assets and maintenance files. The [Hosting configuration](firebase.meridian.json) has no database, storage or functions deploy targets.

The [Firestore policy](firestore.meridian.rules) permits authenticated authoring only in new Meridian paths. Shared links resolve an exact publication key. Anonymous listing, draft reads, original downloads and legacy access stay denied. [Cloud Storage](storage.maintenance.rules) stays closed. The pilot stores media as immutable 512 KiB parts in Firestore. Reads scale with bytes and visit count. Removed assets and interrupted uploads can still consume storage. Use dedicated object storage and a retention policy before expanding beyond the pilot.

CI exercises both policies in [Firebase emulators](https://firebase.google.com/docs/rules/unit-tests) using synthetic data. These tests cover client access. Legacy download tokens, server permissions and authenticated ownership need separate review before any customer cutover.

### Credits

The collection uses [CC0 photography from Poly Haven](https://polyhaven.com/license). The gallery serves perspective covers and 2K or 4K WebP panoramas derived from the original tone-mapped images.

- **Sergej Majboroda** · [Old Hall](https://polyhaven.com/a/old_hall) / [Large Corridor](https://polyhaven.com/a/large_corridor) / [Old Room](https://polyhaven.com/a/old_room)
- **Savva Zakharov** · [Smelting Tower 02](https://polyhaven.com/a/smelting_tower_02) / [01](https://polyhaven.com/a/smelting_tower_01) / [Interior](https://polyhaven.com/a/smelting_tower_interior)
- **Greg Zaal** · [Lythwood Field](https://polyhaven.com/a/lythwood_field) / [Terrace](https://polyhaven.com/a/lythwood_terrace) / [Lounge](https://polyhaven.com/a/lythwood_lounge) / [Room](https://polyhaven.com/a/lythwood_room)

Dario Barresi photographed [Sundowner Deck](https://polyhaven.com/a/sundowner_deck) and [Sundowner Overlook](https://polyhaven.com/a/sundowner_overlook). The local previews use tone-mapped derivatives under [CC0](https://polyhaven.com/license). The [asset directory](prototype/assets/) includes the font licenses for Manrope, Space Grotesk, Anton and Bodoni Moda.
