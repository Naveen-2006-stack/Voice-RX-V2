# Voice RX V2 - Voice-to-Prescription AI Backend

Production-ready, fully asynchronous FastAPI backend for real-time physician dictation processing with HL7 FHIR R4 compliance.

## Architecture Overview

```
┌─────────────────┐     ┌──────────────────┐     ┌──────────────────┐
│  Audio / Text   │────▶│  Groq Whisper    │────▶│  Groq Llama 3.1  │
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

- **Ultra-low latency AI inference** via Groq (Llama 3.1 70B + Whisper Large v3)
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
- Supabase project ([supabase.com](https://supabase.com))

### Installation

```bash
# Clone and setup
git clone <repo>
cd voice-rx-v2

# Create virtual environment
python -m venv .venv
source .venv/bin/activate  # Windows: .venv\Scripts\activate

# Install dependencies
pip install -r requirements.txt

# Configure environment
cp .env.example .env
# Edit .env with your API keys
```

### Database Setup (Supabase)

Run the following SQL in Supabase SQL Editor:

```sql
-- Enable UUID extension
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- Patients table
CREATE TABLE patients (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    doctor_id UUID NOT NULL REFERENCES auth.users(id),
    resource JSONB NOT NULL,
    identifier JSONB,
    name JSONB,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Medication Requests table
CREATE TABLE medication_requests (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    doctor_id UUID NOT NULL REFERENCES auth.users(id),
    patient_id UUID NOT NULL REFERENCES patients(id),
    resource JSONB NOT NULL,
    status TEXT NOT NULL,
    medication JSONB,
    authored_on TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Observations table (vitals, symptoms)
CREATE TABLE observations (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    doctor_id UUID NOT NULL REFERENCES auth.users(id),
    patient_id UUID NOT NULL REFERENCES patients(id),
    resource JSONB NOT NULL,
    code JSONB NOT NULL,
    status TEXT NOT NULL,
    effective_date TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- RLS Policies
ALTER TABLE patients ENABLE ROW LEVEL SECURITY;
ALTER TABLE medication_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE observations ENABLE ROW LEVEL SECURITY;

-- Patients can only see their own
CREATE POLICY "doctor_isolation_patients" ON patients
    USING (doctor_id = (current_setting('request.jwt.claims', true))::jsonb->>'sub');

CREATE POLICY "doctor_isolation_meds" ON medication_requests
    USING (doctor_id = (current_setting('request.jwt.claims', true))::jsonb->>'sub');

CREATE POLICY "doctor_isolation_obs" ON observations
    USING (doctor_id = (current_setting('request.jwt.claims', true))::jsonb->>'sub');

-- Indexes for performance
CREATE INDEX idx_patients_doctor ON patients(doctor_id);
CREATE INDEX idx_meds_patient ON medication_requests(patient_id);
CREATE INDEX idx_obs_patient ON observations(patient_id);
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
| `GROQ_API_KEY` | Groq API key | Required |
| `SUPABASE_URL` | Supabase project URL | Required |
| `SUPABASE_SERVICE_ROLE_KEY` | Service role key for RLS bypass | Required |
| `GROQ_LLM_MODEL` | LLM model | `llama-3.1-70b-versatile` |
| `GROQ_WHISPER_MODEL` | Whisper model | `whisper-large-v3` |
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
├── requirements.txt        # Dependencies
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