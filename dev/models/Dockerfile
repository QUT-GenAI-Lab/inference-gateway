# Shared CPU image for serving the local models with their existing hooks.
FROM python:3.12-slim AS text

RUN pip install --no-cache-dir torch==2.8.0 --index-url https://download.pytorch.org/whl/cpu \
    && pip install --no-cache-dir transformers==5.5.3 fastapi uvicorn codecarbon

ENV HF_HOME=/cache PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
WORKDIR /app
COPY start.py .
CMD ["python", "start.py"]

FROM text AS image
RUN pip install --no-cache-dir diffusers==0.36.0 accelerate Pillow
