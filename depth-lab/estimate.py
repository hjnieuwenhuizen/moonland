"""Offline DA360 Small inference on raw RGB tensors prepared by prepare.ts."""
from pathlib import Path
import sys
import time

import numpy as np
import torch

cache = Path(__file__).resolve().parents[1] / ".depth.local"
sys.path.insert(0, str(cache / "DA360"))
from checkpoint import state_dict_from_checkpoint
from networks import DA360


def main():
    torch.set_num_threads(2)
    checkpoint = torch.load(cache / "DA360_small.pth", map_location="cpu", weights_only=True)
    model = DA360(518, 1036, dinov2_encoder="vits")
    model.load_state_dict(state_dict_from_checkpoint(checkpoint, model.state_dict()), strict=True)
    model.eval()
    del checkpoint
    mean = torch.tensor([0.485, 0.456, 0.406])
    std = torch.tensor([0.229, 0.224, 0.225])
    for asset in sys.argv[1:]:
        started = time.monotonic()
        rgb = np.fromfile(cache / (asset + ".rgb"), dtype=np.uint8).reshape(518, 1036, 3)
        source = (torch.from_numpy(rgb).float() / 255.0 - mean) / std
        with torch.inference_mode():
            result = model(source.permute(2, 0, 1).unsqueeze(0).contiguous())
        disparity = result["pred_disp"][0, 0].numpy()
        if disparity.shape != (518, 1036) or not np.isfinite(disparity).all() or disparity.min() <= 0:
            raise ValueError(f"Invalid depth tensor for {asset}")
        disparity.astype("<f4").tofile(cache / (asset + ".disp"))
        print(f"{asset}  {time.monotonic() - started:.2f}s", flush=True)


if __name__ == "__main__":
    main()
