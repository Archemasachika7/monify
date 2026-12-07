"""Custom handler for a Hugging Face Inference Endpoint that serves KellyOS's simulated forecast.

Model: amazon/chronos-bolt-base (205M parameters, Apache-2.0), used zero-shot: no training on KellyOS users' data.
Deploy (owner's steps, see LAUNCH-PLAN.md): create a model repo with this file and requirements.txt, then create
an Inference Endpoint from it. Put the endpoint URL in MONIFY_FORECAST_URL and a Hugging Face access token that
can call it in MONIFY_FORECAST_KEY.

Contract (server/forecastApi.ts):
  in:  {"inputs": [closes, oldest first], "parameters": {"prediction_length": 5 or 21, "quantile_levels": [0.1, 0.5, 0.9]}}
  out: {"low": [...], "median": [...], "high": [...]}  each prediction_length long

Not run on the owner's PC: it needs Python and a model download, which need the owner's go-ahead.
"""
from typing import Any

import torch
from chronos import BaseChronosPipeline

MODEL = "amazon/chronos-bolt-base"
MAX_CONTEXT = 2048
MAX_STEPS = 64


class EndpointHandler:
    def __init__(self, path: str = "") -> None:
        self.pipeline = BaseChronosPipeline.from_pretrained(MODEL, device_map="cpu", torch_dtype=torch.float32)

    def __call__(self, data: dict[str, Any]) -> dict[str, Any]:
        closes = [float(v) for v in data.get("inputs", [])][-MAX_CONTEXT:]
        params = data.get("parameters", {}) or {}
        steps = int(params.get("prediction_length", 5))
        if len(closes) < 32 or not 1 <= steps <= MAX_STEPS or any(v <= 0 for v in closes):
            return {"error": "Send at least 32 positive closing prices and a prediction_length from 1 to 64."}
        quantiles, _mean = self.pipeline.predict_quantiles(
            context=torch.tensor(closes), prediction_length=steps, quantile_levels=[0.1, 0.5, 0.9]
        )
        q = quantiles[0].tolist()  # [steps][3]
        return {"low": [r[0] for r in q], "median": [r[1] for r in q], "high": [r[2] for r in q]}
