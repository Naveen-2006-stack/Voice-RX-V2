# Voice RX V2 – Voice-to-Prescription

Dictate a prescription by voice (or type it). Voice RX transcribes it with Groq Whisper, extracts medications, vitals, symptoms and allergies with an LLM, and turns them into an editable prescription draft plus an HL7 FHIR R4 bundle. A clinician reviews, confirms each medication, clears safety alerts and signs.

![Workspace](docs/screenshots/workspace-light.png)

| Dark | Mobile |
|---|---|
| ![Dark](docs/screenshots/desktop-dark.png) | ![Mobile](docs/screenshots/mobile.png) |

**Highlights:** real microphone recording with live waveform, pause/resume and playback before sending · "Type instead" text dictation · editable medication cards with confirm/remove/add · vitals with normal-range flags · allergy-class and duplicate-drug safety checks that block signing · searchable signed-prescription history · print-ready Rx, FHIR JSON download, copy transcript/summary · keyboard shortcuts (`R` record, `Ctrl/⌘+Enter` sign, `Ctrl/⌘+K` search, `?` help) · light/dark themes · Demo mode that works with no API keys.

> AI output is a draft. A clinician must verify every field before use.

## Run it in two terminals

```bash
# 1) Backend (Python 3.11+; works on 3.13)
python -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env      # add GROQ_API_KEY; Supabase is optional
uvicorn main:app --reload --port 8000

# 2) Frontend (Node 20+)
cd frontend && npm install && cp .env.example .env.local && npm run dev
# open http://localhost:3000
```

Without a Groq key the app still runs: turn on **Demo mode** in the header to use a local rule-based parser. Drafts, patients and history are stored in your browser; Supabase persistence only runs when Supabase is configured and a real (UUID) doctor id is sent. See [frontend/README.md](frontend/README.md) for UI details.

---

# Backend reference

Production-ready, fully asynchronous FastAPI backend for real-time physician dictation processing with HL7 FHIR R4 compliance.

## Architecture Overview

```
┌─────────────────┐     ┌──────────────────┐     ┌──────────────────┐
│  Audio / Text   │────▶│  Groq Whisper    │────▶│  Groq LLM        │
│  Ingestion      │     │  Transcription   │     │  Clinical NER    │
└─────────────────┘     └──────────────────┘     └────────┬─────────┘
                                                          │
                                                          ▼
┌─────────────────┐     ┌──────────────────┐     ┌──────────────────┐
│  Supabase       │◀────│  FHIR Validation │◀────│  Pydantic v2     │
│  (PostgreSQL +  │     │  & Self-Correct  │     │  Schema Mapping  │
│   RLS)          │     └──────────────────┘     └──────────────────┘
└─────────────────┘
```

## Features

- **Ultra-low latency AI inference** via Groq (`openai/gpt-oss-120b` + Whisper Large v3 Turbo)
- **Strict FHIR R4 compliance** with Pydantic v2 validation
- **Self-correcting LLM extraction** - auto-retry on validation failures
- **Row Level Security** - multi-tenant data isolation via Supabase RLS
- **Clinical shorthand expansion** - BID→"Twice daily", PRN→"As needed", etc.
- **Structured JSON logging** with request tracing
- **Production-ready** with health checks, metrics, and graceful shutdown

## Quick Start

### Prerequisites

- Python 3.11+
- Groq API key ([console.groq.com](https://console.groq.com))
- (Optional) Supabase project ([supabase.com](https://supabase.com))

### Installation

```bash
# Clone and setup
git clone <repo>
cd voice-rx-v2

# Create virtual environment
python -m venv .venv
source .venv/bin/activate  # Windows: .venv\Scripts\activate

# Install dependencies
pip install -r requirements.txt   # tests/lint: pip install -r requirements-dev.txt

# Configure environment
cp .env.example .env
# Edit .env with your API keys
```

### Database Setup (Supabase, optional)

Supabase is optional. Without it the API still works and returns the FHIR resources, with a
"Persistence skipped" warning in the response. To enable persistence, run
[`supabase/migrations/001_init.sql`](supabase/migrations/001_init.sql) (SQL editor, `supabase db push`
or `psql -f`). It creates `patients`, `medication_requests` and `observations` (full FHIR resource in a
`resource` JSONB column plus indexed columns) and RLS policies based on `auth.uid()`.

Then set `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY`. Persistence only happens when the doctor id
(`X-Doctor-ID` header, or the authenticated user) is a UUID of an existing `auth.users` row and the patient
id is a UUID; otherwise persistence is skipped with a warning (the dev default `doctor-dev-001` is not a UUID).

### Run Tests

```bash
pip install -r requirements-dev.txt && python -m pytest
```

### Run Development Server

```bash
uvicorn main:app --reload --host 0.0.0.0 --port 8000
```

Open http://localhost:8000/docs for interactive API documentation.

## API Reference

### Process Dictation

```http
POST /api/v2/process-dictation
Content-Type: multipart/form-data
Authorization: Bearer <supabase_jwt>
```

**Form Data:**
| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `audio_file` | File | No* | Audio file (WAV, MP3, M4A, OGG) |
| `text_transcript` | String | No* | Pre-transcribed text |
| `patient_id` | String | No | Existing patient UUID |
| `encounter_id` | String | No | Encounter UUID |
| `language` | String | No | Language code (default: en) |
| `enable_self_correction` | Boolean | No | Enable LLM self-correction (default: true) |

*Either `audio_file` or `text_transcript` required.

**Response:**
```json
{
  "success": true,
  "extraction": {
    "patient": {"name": "John Doe", "dateOfBirth": "1980-01-15", "gender": "male"},
    "medications": [
      {
        "medicationName": "Metformin",
        "dosageValue": 500,
        "dosageUnit": "mg",
        "frequencyCode": "BID",
        "route": "PO",
        "durationValue": 30,
        "durationUnit": "days",
        "patientInstructions": "Take 500 mg by mouth twice daily for 30 days."
      }
    ],
    "vitals": {"bloodPressureSystolic": 130, "bloodPressureDiastolic": 85, "heartRate": 72}
  },
  "fhirBundle": { "resourceType": "Bundle", "type": "transaction", ... },
  "patient": { "resourceType": "Patient", "id": "uuid", ... },
  "medicationRequests": [{ "resourceType": "MedicationRequest", ... }],
  "observations": [{ "resourceType": "Observation", ... }],
  "warnings": [],
  "processingTimeMs": 1250,
  "llmConfidence": 0.92,
  "errors": []
}
```

### Health Checks

```http
GET /health           # Full health check
GET /health/live      # Liveness probe
GET /health/ready     # Readiness probe
```

### Metrics

```http
GET /api/v2/metrics   # Service metrics
```

## Clinical Shorthand Expansions

| Code | Expansion |
|------|-----------|
| QD | Once daily |
| BID | Twice daily |
| TID | Three times daily |
| QID | Four times daily |
| QOD | Every other day |
| QHS | At bedtime |
| PRN | As needed |
| AC | Before meals |
| PC | After meals |
| PO | By mouth |
| IV | Intravenous |
| IM | Intramuscular |
| SC | Subcutaneous |
| TAB | Tablet |
| CAP | Capsule |

## Configuration

Key settings in `.env`:

| Variable | Description | Default |
|----------|-------------|---------|
| `GROQ_API_KEY` | Groq API key (without it `/health` works but dictation returns 503) | optional at startup |
| `SUPABASE_URL` | Supabase project URL | optional |
| `SUPABASE_SERVICE_ROLE_KEY` | Service role key (backend only) | optional |
| `GROQ_LLM_MODEL` | LLM model (JSON mode is used when supported, otherwise JSON is parsed from text) | `openai/gpt-oss-120b` |
| `GROQ_WHISPER_MODEL` | Whisper model | `whisper-large-v3-turbo` |
| `CORS_ORIGINS` | Allowed origins | `http://localhost:3000`, `http://127.0.0.1:3000`, `http://localhost:5173` |
| `FHIR_SELF_CORRECTION_ENABLED` | Enable auto-retry | `true` |
| `LOG_LEVEL` | Log level | `INFO` |

## Deployment

### Docker

```dockerfile
FROM python:3.11-slim
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY . .
CMD ["uvicorn", "main:app", "--host", "0.0.0.0", "--port", "8000"]
```

### Kubernetes

```yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: voice-rx-v2
spec:
  replicas: 3
  selector:
    matchLabels:
      app: voice-rx-v2
  template:
    spec:
      containers:
      - name: api
        image: voice-rx-v2:latest
        ports:
        - containerPort: 8000
        envFrom:
        - secretRef:
            name: voice-rx-secrets
        readinessProbe:
          httpGet:
            path: /health/ready
            port: 8000
        livenessProbe:
          httpGet:
            path: /health/live
            port: 8000
```

## Project Structure

```
voice-rx-v2/
├── main.py                 # FastAPI app, routes, middleware
├── config.py               # Pydantic Settings configuration
├── schemas.py              # FHIR R4 Pydantic v2 models
├── requirements.txt        # Runtime dependencies
├── requirements-dev.txt    # Test/lint dependencies
├── supabase/migrations/    # SQL schema + RLS (001_init.sql)
├── tests/                  # pytest suite (no network / .env needed)
├── .env.example           # Environment template
├── services/
│   ├── __init__.py
│   ├── ai_service.py      # Groq async client + extraction
│   └── supabase_service.py # Supabase async + RLS
└── tests/                 # Pytest tests
```

## Error Handling

| Status | Code | Description |
|--------|------|-------------|
| 200 | OK | Successful processing |
| 400 | Bad Request | Invalid input format |
| 401 | Unauthorized | Invalid/missing JWT |
| 403 | Forbidden | RLS policy violation |
| 422 | Unprocessable Entity | FHIR validation failed |
| 500 | Internal Server Error | Database/processing error |
| 503 | Service Unavailable | Groq API timeout/unavailable |

## Monitoring

- **Structured JSON logs** with request IDs and latency
- **Prometheus metrics** at `/api/v2/metrics`
- **Health endpoints** for Kubernetes probes
- **Request tracing** via `X-Request-ID` header

## License

Proprietary - Voice RX V2