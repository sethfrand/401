FROM python:3.13-slim

WORKDIR /app

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1

COPY offbrand_drive/ offbrand_drive/

# Default runtime config. Override via compose/env as needed.
ENV OFFBRAND_DRIVE_DATA_DIR=/data \
    OFFBRAND_DRIVE_HOST=0.0.0.0 \
    OFFBRAND_DRIVE_PORT=8080

VOLUME ["/data"]
EXPOSE 8080

CMD ["python", "-m", "offbrand_drive"]

