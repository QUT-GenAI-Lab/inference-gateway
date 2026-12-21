"""Download weights into the container cache and serve the mounted model hooks."""

import os

from huggingface_hub import snapshot_download

patterns = ["*.json", "*.safetensors", "merges.txt", "tokenizer.model", "chat_template.jinja"]
if os.path.isfile("/app/image_download.py"):
    from image_download import ALLOW_PATTERNS

    patterns = ALLOW_PATTERNS

os.environ["MODEL_PATH"] = snapshot_download(
    repo_id=os.environ["MODEL_REPO"],
    allow_patterns=patterns,
)
os.execvp(
    "uvicorn",
    ["uvicorn", "server:app", "--host", "0.0.0.0", "--port", "8000"],
)
