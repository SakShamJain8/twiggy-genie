FROM node:24-slim AS web
WORKDIR /web
COPY frontend/package*.json ./
RUN npm ci --legacy-peer-deps
COPY frontend/public public
COPY frontend/src src
RUN npm run build

FROM python:3.14-slim
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt && useradd -m twiggy && mkdir /data && chown twiggy /data
COPY backend backend
COPY dataset dataset
COPY --from=web /web/build frontend/build
ENV TWIGGY_DB=/data/twiggy.db PORT=8000
USER twiggy
EXPOSE 8000
CMD ["sh","-c","exec python -m uvicorn backend.main:app --host 0.0.0.0 --port $PORT"]

