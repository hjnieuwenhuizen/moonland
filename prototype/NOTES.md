# MoonLand · Sundowner

**Selected · B+C, Meridian.** The Atlas route and editor sit beside Reel’s panorama and heading scrubber. Use the **2018** control to compare two synthetic versions from the [offline rehearsal](../rehearsal/README.md). Switching versions keeps the camera in place. This is a disposable local comparison. No Firebase connection, production route, analytics, or persistence.

From the repository root with Node 24 run `node prototype/serve.mjs`. Open the links in a browser with WebGL 2. The server only listens on loopback. No package install or build.

| Direction | Viewer | Editor | Phone frame |
| --- | --- | --- | --- |
| **B+C · Meridian** | [Walk the route](http://127.0.0.1:4188/?variant=BC) | [Edit](http://127.0.0.1:4188/?variant=BC&mode=edit) | [Phone](http://127.0.0.1:4188/?variant=BC&phone=1) |
| A · Solstice | [Full bleed](http://127.0.0.1:4188/?variant=A) | [Floating inspector](http://127.0.0.1:4188/?variant=A&mode=edit) | [Phone](http://127.0.0.1:4188/?variant=A&phone=1) |
| B · Atlas | [Route map](http://127.0.0.1:4188/?variant=B) | [Docked inspector](http://127.0.0.1:4188/?variant=B&mode=edit) | [Phone](http://127.0.0.1:4188/?variant=B&phone=1) |
| C · Reel | [Heading scrubber](http://127.0.0.1:4188/?variant=C) | [Editing strip](http://127.0.0.1:4188/?variant=C&mode=edit) | [Phone](http://127.0.0.1:4188/?variant=C&phone=1) |

Drag or use WASD. Walk to Overlook. Choose **Face Sun Deck** to turn, then press the marker to walk back. The compass faces the link. Its bearing is relative to the deck. The Atlas diagram is schematic. Click the motion icon at bottom right for Glide, Ground plane, Instant or slow playback. Use left and right arrows to compare designs without losing the current pose. Escape restores hidden controls.

In Edit tour, drag the marker or add another link anywhere on the panorama. With two scenes the other scene is always the destination. Rename a scene, set the entry, preview, or open a simulated local publication. Reload resets all edits. No file uploads, live sharing, external destinations or measured depth. Phone mode tests layout only. Small or touch viewports at initial load get 2K textures.

## Media

Dario Barresi's [Sundowner Deck](https://polyhaven.com/a/sundowner_deck) and [Sundowner Overlook](https://polyhaven.com/a/sundowner_overlook) from Poly Haven, [CC0](https://polyhaven.com/license). Locally tone-mapped 4K HDR panoramas, 2K copies and perspective thumbnails. Scene labels are illustrative. Manrope, Bodoni Moda, Anton and Space Grotesk from Fontsource with their OFL licenses in assets.
