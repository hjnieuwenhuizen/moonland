# MoonLand &nbsp; / &nbsp; Depth lab

**[Open the local comparison](http://127.0.0.1:4194/)** · [Sharivka](http://127.0.0.1:4194/#sharivka/1/out) · [Ballycorus](http://127.0.0.1:4194/#ballycorus/2/out) · [Lythwood](http://127.0.0.1:4194/#lythwood/1/out)

Choose **Play walk**. Pause near the threshold and drag either image. Both sides share a clock, field of view and gaze. Choose **Maps** to see the relative depth of the two original panoramas. Each color scale is local to its image.

| A · Previous walk | B · AI depth |
| --- | --- |
| Meridian’s previous camera path and walking shader | Same shader with a new path calculated from the two depth maps, original hotspot bearings and headings |
| Hand-fitted geometry where available | Automatic floor normalization, opening detection and per-pixel parallax from compact depth grids |

For an isolated comparison on the same camera path, switch between **Walk through · Parallax** and **Walk without parallax** in the [live demos](https://moonland-prod.web.app/meridian/explore). The lab also varies the path and uses higher-resolution input maps. It does not reconstruct hidden surfaces. The estimates assume level ground beneath the camera. Two depth maps alone cannot establish the true distance, yaw or exposure between captures. The unaligned guest room retains the saved arrival jump on both sides.

## Start again

Run `node depth-lab/serve.ts` from the repository root with Node 24 and the existing project dependencies. The preview binds to loopback and reads cached depth tensors. It has no Firebase dependency, cloud inference or upload endpoint.

## Reproduce the estimates

The [DA360 project](https://github.com/antigravity-tech/DA360) supplies the model architecture. Its [Small checkpoint](https://huggingface.co/hljiang/DA360/tree/main) is about 100 MB. Run these commands once on a fresh checkout with Git, curl and uv. All downloads are local dependencies. Only the ten [public demo photographs](../README.md#credits) enter inference.

```sh
mkdir -p .depth.local
git clone https://github.com/antigravity-tech/DA360.git .depth.local/DA360
git -C .depth.local/DA360 checkout --detach a0e9d33d9bcfabd6842b255e4ce0ba728db52853
curl -fL https://huggingface.co/hljiang/DA360/resolve/main/DA360_small.pth -o .depth.local/DA360_small.pth
uv venv --python 3.12 .depth.local/venv
uv pip install --python .depth.local/venv/bin/python --only-binary :all: torch==2.8.0 torchvision==0.23.0 numpy==2.2.6 opencv-python-headless==4.12.0.88
node depth-lab/prepare.ts
node depth-lab/serve.ts
```

The TypeScript preparation script checks the weight digest and resizes the panoramas to 1036 × 518. A small PyTorch adapter runs inference sequentially on CPU. Checkpoints, environment and raw predictions stay under the ignored `.depth.local/` directory. To refresh the maps after changing the source photos, repeat the final two commands with the server stopped.

## Browser export

Studio ships the [converted model and notices](../depth/NOTICE.txt). Regular edits and CI use this file directly. The comparison above uses higher-resolution PyTorch predictions, so a fine doorway may produce a different result in Studio.

To regenerate the browser model after preparing the pinned environment above, run the following from the project root.

```sh
uv pip install --python .depth.local/venv/bin/python onnx==1.17.0
.depth.local/venv/bin/python depth-lab/export.py
```

The export fixes the input at 504 × 252, stores large weights in half precision and runs in float32. When changing the model or runtime, update the [cache version](../web/depth-url.ts) and matching headers in [Hosting](../firebase.meridian.json).
