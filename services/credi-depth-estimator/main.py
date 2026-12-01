import io
import os
from functools import lru_cache

import numpy as np
import torch
from fastapi import FastAPI, Header, HTTPException, Request
from fastapi.responses import Response
from PIL import Image, ImageFile
from transformers import pipeline

MODEL_ID = os.getenv("DEPTH_MODEL_ID", "depth-anything/Depth-Anything-V2-Small-hf")
SERVICE_TOKEN = os.getenv("DEPTH_SERVICE_TOKEN", "").strip()
MAX_BYTES = 20 * 1024 * 1024
MAX_PIXELS = 40_000_000
Image.MAX_IMAGE_PIXELS = MAX_PIXELS
ImageFile.LOAD_TRUNCATED_IMAGES = False

app = FastAPI(title="Credi Depth Estimator", version="1.0.0")


@lru_cache(maxsize=1)
def get_estimator():
    device = 0 if torch.cuda.is_available() else -1
    return pipeline("depth-estimation", model=MODEL_ID, device=device)


@app.on_event("startup")
def warm_depth_model():
    # Download and initialize weights before accepting inference traffic.
    get_estimator()


@app.get("/health")
def health():
    return {"ok": True, "model": MODEL_ID, "ready": True}


@app.post("/depth")
async def create_depth_map(request: Request, authorization: str | None = Header(default=None)):
    if not SERVICE_TOKEN:
        raise HTTPException(status_code=503, detail="DEPTH_SERVICE_TOKEN is not configured")
    if authorization != f"Bearer {SERVICE_TOKEN}":
        raise HTTPException(status_code=401, detail="Unauthorized")
    if not request.headers.get("content-type", "").startswith("image/"):
        raise HTTPException(status_code=415, detail="Send a JPEG, PNG or WebP image")

    body = await request.body()
    if not body or len(body) > MAX_BYTES:
        raise HTTPException(status_code=413, detail="Image must be between 1 byte and 20 MB")

    try:
        image = Image.open(io.BytesIO(body)).convert("RGB")
        if image.width * image.height > MAX_PIXELS:
            raise HTTPException(status_code=413, detail="Image dimensions are too large")
        image.thumbnail((1536, 1536), Image.Resampling.LANCZOS)
        result = get_estimator()(image)
        depth_image = result["depth"].convert("L").resize(image.size, Image.Resampling.BILINEAR)
        depth = np.asarray(depth_image, dtype=np.float32)
        low, high = float(depth.min()), float(depth.max())
        if high - low < 1e-6:
            normalized = np.zeros_like(depth, dtype=np.uint8)
        else:
            normalized = np.clip((depth - low) * (255.0 / (high - low)), 0, 255).astype(np.uint8)

        output = io.BytesIO()
        Image.fromarray(normalized, mode="L").save(output, format="PNG", optimize=True)
        return Response(
            content=output.getvalue(),
            media_type="image/png",
            headers={"Cache-Control": "no-store"},
        )
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=500, detail="Depth estimation failed") from exc
