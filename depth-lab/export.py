"""Export the pinned DA360 Small checkpoint for single-threaded browser inference."""
from hashlib import sha256
from pathlib import Path

import numpy as np
import onnx
from onnx import helper, numpy_helper
import torch

from estimate import DA360, cache, state_dict_from_checkpoint


class Disparity(torch.nn.Module):
    def __init__(self):
        super().__init__()
        self.model = DA360(252, 504, dinov2_encoder="vits")
        weights = torch.load(cache / "DA360_small.pth", map_location="cpu", weights_only=True)
        self.model.load_state_dict(state_dict_from_checkpoint(weights, self.model.state_dict()))

    def forward(self, rgb):
        return self.model(rgb)["pred_disp"]


digest = sha256((cache / "DA360_small.pth").read_bytes()).hexdigest()
if digest != "cba5dfeeb2199b4a7089a98ce08c7506c1e5ea12b22c3e4ad51cbdb15150dd74":
    raise ValueError("Unexpected DA360 Small checkpoint")

torch.set_num_threads(2)
# The legacy tracer represents fixed padding shifts as scalar tensors.
roll = torch.roll
torch.roll = lambda x, shifts, dims: roll(x, int(shifts), dims)

raw = cache / "raw.onnx"
with torch.inference_mode():
    torch.onnx.export(Disparity().eval(), torch.zeros(1, 3, 252, 504), raw,
                      input_names=["rgb"], output_names=["disparity"],
                      opset_version=18, dynamo=False)

# Keep execution in float32 on WASM. Only large constants travel in half precision.
model = onnx.load(raw)
casts = []
for weight in model.graph.initializer:
    if weight.data_type != onnx.TensorProto.FLOAT or len(weight.raw_data) < 4096:
        continue
    name = weight.name
    values = numpy_helper.to_array(weight).astype(np.float16)
    assert np.isfinite(values).all()
    weight.CopyFrom(numpy_helper.from_array(values, name + ".half"))
    casts.append(helper.make_node("Cast", [weight.name], [name], to=onnx.TensorProto.FLOAT))
for op in reversed(casts):
    model.graph.node.insert(0, op)
onnx.checker.check_model(model)
onnx.save(model, Path(__file__).resolve().parents[1] / "depth" / "da360.onnx")
