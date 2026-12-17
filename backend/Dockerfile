# KANAKKU server for AWS (ECS Fargate or App Runner) or any container host.
# Build:  docker build -t kanakku-server backend
# Run:    docker run --env-file backend/.env -e KANAKKU_DATABASE_URL=... -p 8000:8000 kanakku-server
FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    KANAKKU_FILES_DIR=/data/files

# The receipt reader (onnxruntime, OpenCV) needs these system libraries.
RUN apt-get update \
    && apt-get install -y --no-install-recommends libgl1 libglib2.0-0 libgomp1 \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /srv
COPY pyproject.toml ./
# Only the server's own packages from pyproject.toml, not the development tools.
RUN python -c "import tomllib; print('\\n'.join(tomllib.load(open('pyproject.toml','rb'))['project']['dependencies']))" > requirements.txt \
    && pip install -r requirements.txt
COPY app ./app
COPY migrations ./migrations

# Runs as a plain user, never as root. Receipt photos go to /data/files: mount a lasting volume
# there (EFS on AWS), or they are lost when the container is replaced.
RUN useradd --system --uid 10001 kanakku && mkdir -p /data/files && chown -R kanakku /data /srv
USER kanakku

EXPOSE 8000
HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --retries=3 \
  CMD python -c "import urllib.request,sys; sys.exit(urllib.request.urlopen('http://127.0.0.1:8000/api/v1/health', timeout=4).status != 200)"

# The load balancer ends HTTPS, so the forwarded headers are trusted.
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000", "--proxy-headers", "--forwarded-allow-ips", "*"]
