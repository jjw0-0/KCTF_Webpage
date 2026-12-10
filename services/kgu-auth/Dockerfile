# syntax=docker/dockerfile:1

FROM ghcr.io/astral-sh/uv:0.11.2 AS uv
FROM python:3.12-alpine AS dependencies
WORKDIR /app
COPY --from=uv /uv /uvx /bin/
COPY kgu-openapi/pyproject.toml kgu-openapi/uv.lock ./
ARG TARGETARCH
RUN --mount=type=cache,id=kctf-uv-auth-${TARGETARCH},target=/root/.cache/uv,sharing=locked \
    uv sync --frozen --no-dev --no-install-project --link-mode=copy
COPY kgu-openapi/README.md ./
COPY kgu-openapi/src ./src
RUN --mount=type=cache,id=kctf-uv-auth-${TARGETARCH},target=/root/.cache/uv,sharing=locked \
    uv sync --frozen --no-dev --no-editable --link-mode=copy

FROM dependencies AS test
RUN --mount=type=cache,id=kctf-uv-auth-${TARGETARCH},target=/root/.cache/uv,sharing=locked \
    uv sync --frozen --group dev --no-editable --link-mode=copy
COPY kgu-openapi/tests ./tests
COPY tests/prepare-kgu-tests.py /tmp/prepare-kgu-tests.py
RUN python /tmp/prepare-kgu-tests.py
CMD ["/app/.venv/bin/python", "-m", "pytest", "-q", "-o", "pythonpath="]

FROM python:3.12-alpine AS runtime
LABEL org.opencontainers.image.title="kgu-openapi"
WORKDIR /app
COPY --from=dependencies /app/.venv ./.venv
ENV PATH="/app/.venv/bin:$PATH"
EXPOSE 8000
CMD ["python", "-m", "uvicorn", "kgu_openapi.app:app", "--host", "0.0.0.0", "--port", "8000", "--no-access-log", "--log-level", "warning"]
