FROM python:3.12-slim
ENV PYTHONUNBUFFERED=1
# Virtual address space in bytes; larger than the container's memory limit on purpose.
ENV HIRELING_IMPORTER_MEMORY_LIMIT=4294967296
WORKDIR /app
COPY pyproject.toml ./
COPY src ./src
RUN pip install --no-cache-dir .
RUN useradd --system importer && mkdir /work && chown importer /work
USER importer
EXPOSE 8000
CMD ["uvicorn", "hireling_importer.app:app", "--host", "0.0.0.0", "--port", "8000"]
