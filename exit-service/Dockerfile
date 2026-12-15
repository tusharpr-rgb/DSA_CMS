FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1

WORKDIR /app
COPY exit-service/requirements.txt ./requirements.txt
RUN pip install --no-cache-dir -r requirements.txt
COPY exit-service/app ./app
COPY public/brand/variation-2a.png ./static/msi-logo.png
RUN mkdir -p /var/lib/dsa-exit/uploads

EXPOSE 8000
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]
