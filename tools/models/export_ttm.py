"""Exports IBM Granite TinyTimeMixer r2 (512 -> 96, Apache-2.0) to ONNX for KellyOS's forecast.

Runs in GitHub Actions (.github/workflows/export-models.yml), so no Python is needed on the owner's PC.
Two exports are tried; each is kept only if onnxruntime matches PyTorch within 1e-4:
  - dynamo: the new exporter (opset 18).
  - legacy: the old exporter (opset 17). TTM's patches do not overlap, so Tensor.unfold is swapped for a
    plain reshape first, because the old exporter mistranslates unfold.
reference.json holds fixed inputs and PyTorch's outputs, so the Rust and web runners can be tested.
"""
import json
import math
import sys
from pathlib import Path

import numpy as np
import onnxruntime as ort
import torch
from tsfm_public.models.tinytimemixer import TinyTimeMixerForPrediction

REPO = "ibm-granite/granite-timeseries-ttm-r2"
REVISION = "main"  # the 512-96 model
OUT = Path(sys.argv[1] if len(sys.argv) > 1 else "out")
OUT.mkdir(parents=True, exist_ok=True)

model = TinyTimeMixerForPrediction.from_pretrained(REPO, revision=REVISION).eval()
cfg = model.config
CONTEXT, HORIZON = cfg.context_length, cfg.prediction_length
print("config:", CONTEXT, HORIZON, "patch", cfg.patch_length, "stride", cfg.patch_stride, "scaling", cfg.scaling)


class Wrapper(torch.nn.Module):
    """past_values [batch, CONTEXT, 1] -> forecast [batch, HORIZON, 1]."""

    def __init__(self, inner):
        super().__init__()
        self.inner = inner

    def forward(self, past_values):
        return self.inner(past_values=past_values).prediction_outputs


wrapped = Wrapper(model).eval()


def series(kind: str, n: int) -> np.ndarray:
    t = np.arange(n, dtype=np.float64)
    rng = np.random.default_rng(7)
    if kind == "walk":
        return 1000.0 * np.exp(np.cumsum(rng.normal(0.0003, 0.015, n)))
    if kind == "wave":
        return 100.0 + 10.0 * np.sin(t / 12.0) + 0.05 * t
    return 50.0 + 0.0 * t  # flat


inputs = {k: series(k, CONTEXT).astype(np.float32) for k in ("walk", "wave", "flat")}
with torch.no_grad():
    expected = {k: wrapped(torch.from_numpy(v).reshape(1, CONTEXT, 1)).numpy().reshape(-1) for k, v in inputs.items()}
for k, v in expected.items():
    assert np.all(np.isfinite(v)), k

example = torch.from_numpy(inputs["walk"]).reshape(1, CONTEXT, 1)


def check(path: Path) -> float:
    session = ort.InferenceSession(str(path), providers=["CPUExecutionProvider"])
    name = session.get_inputs()[0].name
    worst = 0.0
    for k, v in inputs.items():
        got = session.run(None, {name: v.reshape(1, CONTEXT, 1)})[0].reshape(-1)
        worst = max(worst, float(np.max(np.abs(got - expected[k]) / (np.abs(expected[k]) + 1e-6))))
    return worst


kept = []
try:
    path = OUT / "ttm-r2-512-96.dynamo.onnx"
    torch.onnx.export(wrapped, (example,), str(path), input_names=["past_values"], output_names=["forecast"],
                      dynamo=True, opset_version=18, external_data=False)
    err = check(path)
    print("dynamo relative error", err)
    if err < 1e-4:
        kept.append(path.name)
    else:
        path.unlink()
except Exception as e:  # noqa: BLE001
    print("dynamo export failed:", e)

original_unfold = torch.Tensor.unfold


def reshape_unfold(self, dimension, size, step):
    if step != size or dimension not in (-2, self.dim() - 2):
        return original_unfold(self, dimension, size, step)
    # unfold(-2) on [..., L, C] gives [..., count, C, size] with out[..., i, c, j] = x[..., i*size + j, c].
    *lead, length, channels = self.shape
    count = (length - size) // step + 1
    return self[..., : count * size, :].reshape(*lead, count, size, channels).transpose(-1, -2)


try:
    torch.Tensor.unfold = reshape_unfold
    with torch.no_grad():
        same = all(np.allclose(wrapped(torch.from_numpy(v).reshape(1, CONTEXT, 1)).numpy().reshape(-1), expected[k], rtol=1e-5, atol=1e-5)
                   for k, v in inputs.items())
    print("reshape unfold matches PyTorch:", same)
    if same:
        path = OUT / "ttm-r2-512-96.legacy.onnx"
        torch.onnx.export(wrapped, (example,), str(path), input_names=["past_values"], output_names=["forecast"],
                          dynamo=False, opset_version=17, do_constant_folding=True)
        err = check(path)
        print("legacy relative error", err)
        if err < 1e-4:
            kept.append(path.name)
        else:
            path.unlink()
except Exception as e:  # noqa: BLE001
    print("legacy export failed:", e)
finally:
    torch.Tensor.unfold = original_unfold

if not kept:
    sys.exit("no export matched PyTorch")

(OUT / "reference.json").write_text(json.dumps({
    "model": REPO, "revision": REVISION, "context": CONTEXT, "horizon": HORIZON,
    "scaling": str(cfg.scaling), "files": kept,
    "cases": {k: {"input": [float(x) for x in inputs[k]], "output": [float(x) for x in expected[k]]} for k in inputs},
}))
(OUT / "NOTICE.txt").write_text(
    f"{REPO} (revision {REVISION}) by IBM, licensed under the Apache License 2.0.\n"
    "https://huggingface.co/ibm-granite/granite-timeseries-ttm-r2\n"
    "Converted to ONNX for KellyOS; weights unchanged.\n")
print("kept:", kept)
