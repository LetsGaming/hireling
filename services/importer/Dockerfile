FROM python:3.12-slim
ENV PYTHONUNBUFFERED=1
# Ceiling of each parser process in bytes, below the container's memory limit so only the parser dies.
ENV HIRELING_IMPORTER_PARSE_MEMORY=1610612736
WORKDIR /app
COPY pyproject.toml ./
COPY src ./src
RUN pip install --no-cache-dir .
RUN useradd --system importer && mkdir /work && chown importer /work
USER importer
EXPOSE 8000
CMD ["uvicorn", "hireling_importer.app:app", "--host", "0.0.0.0", "--port", "8000"]
