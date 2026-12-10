# RAYIP — Workshop CV Monitoring Dashboard

Dashboard pemantauan aktivitas workshop repair berbasis Computer Vision (`Next.js 16` + `Prisma` + `PostgreSQL` + `Better Auth`) dengan dukungan integrasi backend inferensi FastAPI (`cv-engine/`) dan telemetri mobile.

## Arsitektur Utama

- **Frontend & API (`src/`)**: Next.js 16 App Router, Tailwind CSS v4, Better Auth (email/password + lockout 3x gagal login + persetujuan admin), RBAC berbasis database (`RbacRole`).
- **Database (`prisma/schema.prisma`)**: PostgreSQL (Neon) melalui Prisma (`User`, `Session`, `Camera`, `Zone`, `DetectionEvent`, `ShiftDuration`, `AIModelConfig`, `MobileTelemetry`, `LoginAttempt`, `RbacRole`).
- **Inference Engine (`cv-engine/`)**: Backend FastAPI untuk deteksi YOLO (`.pt`, `.onnx`, `.tflite`) dan filter OpenCV (`/api/v1/cv/detect`, `/api/v1/cv/filter`), dihubungkan melalui proxy `/api/cv-engine`.
- **Ekstraksi Track Offline (`scripts/extract_cctv_tracks.py`)**: Utilitas Python untuk mengekstrak timeline deteksi `mod2.pt` + ByteTrack dari video CCTV ke JSON di `public/`.

## Persiapan Environment

1. Salin `.env.example` ke `.env` dan isi nilainya:
   - `DATABASE_URL`: Connection string PostgreSQL / Neon.
   - `BETTER_AUTH_SECRET`: Secret signing key untuk sesi Better Auth.
   - `BETTER_AUTH_URL` & `NEXT_PUBLIC_APP_URL`: URL aplikasi (mis. `http://localhost:3000`).
   - `AFI_VISION_WEBHOOK_SECRET`: Secret untuk header `X-Webhook-Secret` / `X-API-Key` / `Authorization: Bearer` pada endpoint `/api/events`.
   - `MOBILE_TELEMETRY_SECRET`: Secret untuk integrasi client mobile pada `/api/mobile-telemetry` (atau gunakan `AFI_VISION_WEBHOOK_SECRET`).
   - `CV_ENGINE_URL` & `CV_ENGINE_API_KEY` *(opsional)*: Default URL (`http://127.0.0.1:8000`) dan API key untuk backend `cv-engine`.

2. Install dependencies dan siapkan database:
   ```bash
   npm install
   npx prisma generate
   npx prisma db push
   ```
   Untuk mengisi data awal kamera, zona, shift, dan model ke database:
   ```bash
   npx tsx prisma/seed.ts
   ```

## Menjalankan Aplikasi

```bash
# Development server Next.js
npm run dev

# Unit tests
npm test

# Linting & TypeScript check
npm run lint
npx tsc --noEmit

# Production build
npm run build
```

Untuk menjalankan backend `cv-engine` secara lokal (opsional, digunakan oleh halaman `/cv-config`):

```bash
cd cv-engine
python main.py
```

## Endpoint API Utama

- `GET /api/zones`, `POST /api/zones` — baca/simpan polygon zona workshop ke PostgreSQL.
- `GET /api/cameras`, `PATCH /api/cameras` — daftar kamera workshop & status `online`/`offline`.
- `GET /api/models`, `POST /api/models`, `PATCH /api/models`, `DELETE /api/models` — manajemen model AI dan confidence threshold di PostgreSQL.
- `GET /api/reports` — rekap `ShiftDuration`, distribusi kelas `DetectionEvent`, dan log riwayat dengan filter tanggal, shift, dan kamera.
- `GET /api/events`, `POST /api/events` — webhook event deteksi Afi Vision (memerlukan sesi login terotorisasi atau header secret `X-Webhook-Secret` / `X-API-Key` / `Bearer`).
- `GET /api/mobile-telemetry`, `POST /api/mobile-telemetry` — streaming telemetri deteksi dari perangkat mobile (memerlukan sesi login terotorisasi atau header secret `X-Telemetry-Key` / `X-Webhook-Secret` / `X-API-Key` / `Bearer`).
- `GET /api/cv-engine`, `POST /api/cv-engine` — proxy aman ke `cv-engine` FastAPI untuk health check, deteksi YOLO, dan filter OpenCV.
