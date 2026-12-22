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
| Walk under the balcony. Turn left in the sun gallery to find the bay window. | Follow the hill path through the arch. Choose **Look up** to see a circle of sky. | Cross the lawn into the lodge. The guest room is a separate space linked from the lounge. |

[Explore the collection](https://moonland-prod.web.app/meridian/explore) with the arrow keys or select a photograph. Each tour opens without sign-in. The [routes](hosting/showcase.ts) and photographs ship with the website. The maps show the order of the stops. Distances and headings are approximate.

### Compare two walks

All 12 public panoramas, including [Sundowner](https://moonland-prod.web.app/meridian/), use the same DA360 Small model as Studio. The [release packager](hosting/demo-depth.ts) fits all 16 directional links from the public images. Each scene carries a compact depth grid. The viewer runs the walk on the GPU and never loads the AI model.

1. Open a tour and choose **Movement → Walk through · Auto**. This is the default unless your device requests reduced motion.
2. Walk to the next view and return. Choose **Movement → Parallax only** and repeat the route.
3. Watch the window bars through the first doorway at [Sharivka](https://moonland-prod.web.app/meridian/demo/sharivka) or the tower against the sky at [Ballycorus](https://moonland-prod.web.app/meridian/demo/ballycorus). Both modes use the same timing, stride and field of view.

## The movement study

**Try it in a WebGL 2 browser.** Look toward the sea, walk from the shade onto the lawn, then turn around to see where you started.

| 01 &nbsp; Sun Deck | 02 &nbsp; Overlook |
| --- | --- |
| ![Sun Deck panorama detail](prototype/assets/deck-thumb.jpg) | ![Overlook panorama detail](prototype/assets/overlook-thumb.jpg) |
| [Start here](https://moonland-prod.web.app/meridian/). Drag until the marker sits off center. Click **Overlook** and watch the horizon. | Choose **Face Sun Deck**, then take the return marker. Compare **Walk through · Auto**, **Directional glide** and **Terrace depth study** under **Movement**. |

Drag or use the arrow keys to look around. Pinch or scroll to zoom. The heading strip lets you scrub through a full turn. The small map shows links between scenes, with a wedge for your field of view.

## Build a route

1. Sign in to [Studio](https://moonland-prod.firebaseapp.com/meridian/studio) with an existing Google or email account registered with MoonLand. Create a tour or start with Sundowner. Use upright 2∶1 equirectangular images or 1∶1 top/bottom pairs. JPEG, PNG and WebP are supported up to 16 MiB and 90 megapixels each in the cloud studio.
2. Depth estimation starts on this device as you add images. For precise compass alignment, face a distant landmark in each view. Under **Align heading**, set the current bearing to 0° and apply. Existing pins stay attached to the same pixels. Use **Save arrival view** for a scene without a reliable common heading.
3. Select **Add hotspot** and point at the destination. Drag to reposition it. Link to a scene, another tour or a website. Add a return marker for a two-way path. The pair also establishes relative heading automatically.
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

**Try [Sharivka](https://moonland-prod.web.app/meridian/demo/sharivka).** Look slightly to the left of the doorway and click **Sun gallery**. Watch the far window grow inside the frame as the columns pass on either side. Turn around for the return trip.

| Movement | What you see |
| --- | --- |
| **Walk through · Auto** · default | Nearby objects slide past distant surfaces. The viewer lines up shared features during the blend. Aligned views keep yaw, pitch and zoom. |
| **Parallax only** | Keep depth and the camera path. Disable feature matching and adaptive blending. |
| **Walk without parallax** | Follow the same fitted path using only the floor, walls, ceiling and openings. Available on tours with depth grids. |
| **Directional glide** | The original 680 ms directional blend. Compare it on the same doorway. |
| **Terrace depth study** | A separate experiment fitted to Sundowner’s two viewpoints. |
| **Reduced motion** | An immediate change once the next image is ready. Selected automatically when your system requests reduced motion. |

The [WebGL renderer](web/renderer.ts) keeps the current image visible while it loads and decodes one neighbor. The [walking shader](web/walking-shader.ts) starts with the fitted surfaces, then uses the measured range in each photograph to reproject the view from the moving eye. It limits corrections around doorframes, grazing angles and long steps. In **Previous walk**, [hand-fitted paths](web/walk.ts) add doorways in Sharivka and a rounded arch in Ballycorus. Each shape reveals the next photograph through the opening. The camera adapts to the darker chimney as you enter.

### Where the two views meet

Before the first step on a fitted link, the [viewer](web/registration.ts) renders both sides of the overlap at 128 × 96 in each direction. The [matcher](web/features.ts) compares edge direction at different positions and scales, then checks brightness patterns across the overlap. It keeps only the small corrections in memory. No additional model, upload or saved tour data is required.

A reliable match shifts the distant image into place and fades away before arrival. Weak matches keep the original projection. Where colors disagree strongly, Auto shortens the blend to reduce double images. A first step may take a little longer on devices with slow GPU readback.

### Automatic depth &nbsp; / &nbsp; Inside the editor

| 01 &nbsp; Read the room | 02 &nbsp; Fit the step | 03 &nbsp; Share the walk |
| --- | --- | --- |
| [DA360 Small](https://huggingface.co/hljiang/DA360) reads a 504 × 252 copy of each panorama in a [browser worker](web/depth-worker.ts). | [Geometry fitting](web/geometry.ts) uses relative depth, floor height and hotspot directions. A skyline helps estimate the approach to a tower or low roof. | [Link parameters](web/depth.ts) travel with the revision. Each [96 × 48 grid](web/parallax.ts) adds 6 KiB per scene, shared by all its links. Full predictions stay in editor memory. |

**Narrow passages** &nbsp; Place a hotspot inside the opening on each side. Meridian [checks the frame](web/openings.ts) against relative depth and brightness edges, traces the top of the opening, and eases the camera through the crossing. The hotspot editor shows **Doorway**, **Arch** or **Open walk**. Use **Save and refit walk** on an existing link to refresh both directions, then preview before republishing. Strong reflections, a blocked view or a missing return marker can prevent detection.

**First edit** &nbsp; The model and WebAssembly runtime total about 66 MB before compression. They load from this site when depth is needed and can be cached. Inference uses the editor’s CPU, with no AI account, tokens or paid inference requests. Normal hosting traffic and cloud image reads still count toward Firebase quotas.

**Try it** &nbsp; Add two views. Set a hotspot in each pointing toward the other. Select **Preview** and walk both ways, then compare **Walk through** with **Directional glide** under **Movement**. For a closer look, open the [local comparison lab](depth-lab/README.md).

**Fallback** &nbsp; Older publications keep their existing paths. Use **Save and refit walk** in Studio and republish to add parallax. If the cloud manifest would exceed 500,000 bytes, authored edits and fitted paths take priority over grids. Publishing retries missing paths. If the device cannot run the model or you select **Use standard movement**, aligned links use a standard step. Unaligned one-way links land on the saved arrival view. Two photos cannot recover hidden surfaces. Nearby edges can stretch or double, especially across large gaps. Touch devices use up to 2K textures and desktop up to 4K. Stereo originals retain both eyes and the browser displays the left eye.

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

Firebase Hosting serves Meridian under `/meridian/`. The homepage redirects to the collection. Legacy tour URLs stay in [maintenance](maintenance/). The [release workflow](.github/workflows/meridian.yml) packages the browser app, local inference runtime, licensed assets and maintenance files. The [Hosting configuration](firebase.meridian.json) has no database, storage or functions deploy targets.

The [Firestore policy](firestore.meridian.rules) permits authenticated authoring only in new Meridian paths. Shared links resolve an exact publication key. Anonymous listing, draft reads, original downloads and legacy access stay denied. [Cloud Storage](storage.maintenance.rules) stays closed. The pilot stores media as immutable 512 KiB parts in Firestore. Reads scale with bytes and visit count. Removed assets and interrupted uploads can still consume storage. Use dedicated object storage and a retention policy before expanding beyond the pilot.

CI exercises both policies in [Firebase emulators](https://firebase.google.com/docs/rules/unit-tests) using synthetic data. These tests cover client access. Legacy download tokens, server permissions and authenticated ownership need separate review before any customer cutover.

### Credits

The collection uses [CC0 photography from Poly Haven](https://polyhaven.com/license). The gallery serves perspective covers and 2K or 4K WebP panoramas derived from the original tone-mapped images.

- **Sergej Majboroda** · [Old Hall](https://polyhaven.com/a/old_hall) / [Large Corridor](https://polyhaven.com/a/large_corridor) / [Old Room](https://polyhaven.com/a/old_room)
- **Savva Zakharov** · [Smelting Tower 02](https://polyhaven.com/a/smelting_tower_02) / [01](https://polyhaven.com/a/smelting_tower_01) / [Interior](https://polyhaven.com/a/smelting_tower_interior)
- **Greg Zaal** · [Lythwood Field](https://polyhaven.com/a/lythwood_field) / [Terrace](https://polyhaven.com/a/lythwood_terrace) / [Lounge](https://polyhaven.com/a/lythwood_lounge) / [Room](https://polyhaven.com/a/lythwood_room)

Dario Barresi photographed [Sundowner Deck](https://polyhaven.com/a/sundowner_deck) and [Sundowner Overlook](https://polyhaven.com/a/sundowner_overlook). The local previews use tone-mapped derivatives under [CC0](https://polyhaven.com/license). The [asset directory](prototype/assets/) includes the font licenses for Manrope, Space Grotesk, Anton and Bodoni Moda.
