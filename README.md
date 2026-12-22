![MoonLand · Meridian — 360° tour studio](docs/meridian.svg)

<p align="center">
    <a href="https://moonland-prod.web.app/meridian/edit/sundowner#edit"><strong>Open the editor</strong></a>
    &nbsp; · &nbsp;
    <a href="https://moonland-prod.web.app/meridian/"><strong>Walk the tour</strong></a>
    &nbsp; · &nbsp;
    <a href="./migration/README.md">Rehearse a migration</a>
</p>

MoonLand started in April 2018 with a simple interaction. Point at a door in a 360° photo and choose where it leads. **Meridian** adds the step through the door.

## First walk

**Try it in a WebGL 2 browser.** Look toward the sea, walk from the shade onto the lawn, then turn around to see where you started.

| 01 &nbsp; Sun Deck | 02 &nbsp; Overlook |
| --- | --- |
| ![Sun Deck panorama detail](prototype/assets/deck-thumb.jpg) | ![Overlook panorama detail](prototype/assets/overlook-thumb.jpg) |
| [Start here](https://moonland-prod.web.app/meridian/). Drag until the marker sits off center. Click **Overlook** and watch the horizon. | Choose **Face Sun Deck**, then take the return marker. Compare **Directional glide** and **Terrace depth study** under **Movement**. |

Drag or use the arrow keys to look around. Pinch or scroll to zoom. The heading strip lets you scrub through a full turn. The small map shows links between scenes, with a wedge for your field of view.

## Build a route

1. In [Studio](https://moonland-prod.web.app/meridian/edit/sundowner), open **Tours**, create a tour and select panoramas. Use upright 2∶1 equirectangular images or 1∶1 top/bottom pairs. JPEG, PNG and WebP are supported up to 64 MiB and 90 megapixels each.
2. Face a distant landmark in each view. Under **Align heading**, set the current bearing to 0° and apply. Existing pins stay attached to the same pixels. Use **Save arrival view** for a scene without a reliable common heading.
3. Select **Add hotspot** and point at the destination. Drag to reposition it. Link to a scene, another tour or a website. Add a return marker where you want a two-way path.
4. Set the opening view, **Preview** the walk, then **Publish tour**. The viewer follows the published revision. Further saves advance only the draft.

> [!IMPORTANT]
> **The hosted studio saves only in this browser.** Uploaded images, drafts and viewer copies stay in IndexedDB on this device. Viewer links to your edits work in the same browser profile. Clearing site data removes them. Keep your original images. The [public walk](https://moonland-prod.web.app/meridian/) always starts from the licensed example.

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
| [Hosted studio](hosting/device.ts) | Browser storage, separate drafts and viewer copies |
| [Local service](server/store.ts) | SQLite transactions, revision conflicts, media processing and publication |
| [2018 import](migration/README.md) | Offline audit, verified restore, staging and visual review |
| [Design studies](prototype/NOTES.md) | The original interactive directions and their Meridian hybrid |

## How the release stays isolated

Firebase Hosting serves Meridian under `/meridian/`. The root and legacy tour URLs stay in [maintenance](maintenance/). The [release workflow](.github/workflows/meridian.yml) packages only the browser app, licensed assets and maintenance files. The [Hosting configuration](firebase.meridian.json) has no database, storage or functions deploy targets.

The [Firestore](firestore.maintenance.rules) and [Storage](storage.maintenance.rules) policies deny every client operation, including signed-in requests. CI exercises both policies in [Firebase emulators](https://firebase.google.com/docs/rules/unit-tests) using synthetic data. These tests cover client access. Legacy download tokens, server permissions and authenticated ownership need separate review before any customer cutover.

### Credits

Dario Barresi photographed [Sundowner Deck](https://polyhaven.com/a/sundowner_deck) and [Sundowner Overlook](https://polyhaven.com/a/sundowner_overlook). The local previews use tone-mapped derivatives under [CC0](https://polyhaven.com/license). The [asset directory](prototype/assets/) includes the font licenses for Manrope, Space Grotesk, Anton and Bodoni Moda.
