FROM python:3.14.10-slim-bookworm@sha256:e60ad028afdcdd14772a3d46decf0eaf616720f9102aeb4397a2045ff6718c3d AS builder

ENV PYTHONUNBUFFERED=1 \
    PYTHONDONTWRITEBYTECODE=1 \
    PIP_NO_CACHE_DIR=1 \
    PIP_DISABLE_PIP_VERSION_CHECK=1

RUN apt-get update && apt-get install -y --no-install-recommends build-essential && apt-get clean && rm -rf /var/lib/apt/lists/* /var/cache/apt/archives/*
RUN pip install uv

WORKDIR /workspace

# copy workspace root files
COPY pyproject.toml uv.lock ./

# copy lib dependencies (required by tool.uv.sources)
COPY lib/store lib/store
COPY lib/proto lib/proto
COPY lib/log lib/log
COPY lib/runtime lib/runtime
COPY lib/core lib/core

# copy service
COPY svc/proxy svc/proxy

# install dependencies
RUN uv sync --frozen --no-dev --no-editable --package proxysvc --extra ee --extra resend

FROM python:3.14.10-slim-bookworm@sha256:e60ad028afdcdd14772a3d46decf0eaf616720f9102aeb4397a2045ff6718c3d

ENV PYTHONUNBUFFERED=1 \
    PYTHONDONTWRITEBYTECODE=1

RUN python -m pip uninstall --yes pip setuptools wheel
# the pinned base trails debian's openssl, apt and pam security fixes; drop once its digest carries them
RUN apt-get update && apt-get install -y --no-install-recommends --only-upgrade libssl3 openssl apt libapt-pkg6.0 libpam0g libpam-modules libpam-modules-bin libpam-runtime libzstd1 zlib1g libc6 libc-bin util-linux bsdutils mount libmount1 libblkid1 libsmartcols1 libuuid1 login passwd && apt-get clean && rm -rf /var/lib/apt/lists/* /var/cache/apt/archives/*
RUN groupadd -r appuser && useradd -r -g appuser appuser

WORKDIR /app

COPY --from=builder /workspace/.venv /app/.venv

COPY svc/proxy/src ./src
COPY docs ./docs/docs
COPY docs-next ./docs/docs-next

ENV PATH="/app/.venv/bin:$PATH"

RUN chown -R appuser:appuser /app
USER appuser

EXPOSE 50050 8080

HEALTHCHECK --interval=30s --timeout=10s --start-period=5s --retries=3 \
    CMD ["python", "-c", "import urllib.request; urllib.request.urlopen('http://localhost:8080/health', timeout=5)"]

CMD ["python", "-m", "proxysvc.cli", "serve"]
