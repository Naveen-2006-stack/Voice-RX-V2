import json

import pytest
from fastapi.testclient import TestClient

import main
from main import app, get_ai_service, get_supabase_service
from schemas import (
    ClinicalExtraction,
    FrequencyCode,
    LLMExtractionResponse,
    MedicationRequestExtracted,
    PatientDemographics,
    Quantity,
    VitalSigns,
)
from services.ai_service import AIService, AIServiceError

TRANSCRIPT = (
    "Patient John Smith, 45 year old male. Blood pressure 130 over 85, heart rate 72. "
    "Prescribe amoxicillin 500 mg by mouth twice daily for 7 days."
)


def make_extraction() -> LLMExtractionResponse:
    return LLMExtractionResponse(
        extraction=ClinicalExtraction.model_validate(
            {
                "patient": {"name": "John Smith", "age": 45, "gender": "male"},
                "symptoms": [{"name": "sore throat", "severity": "mild"}],
                "vitals": {
                    "bloodPressureSystolic": 130,
                    "bloodPressureDiastolic": 85,
                    "heartRate": 72,
                    "temperature": 37.2,
                },
                "medications": [
                    {
                        "medicationName": "Amoxicillin",
                        "dosageValue": 500,
                        "dosageUnit": "mg",
                        "frequencyCode": "BID",
                        "route": "PO",
                        "durationValue": 7,
                        "durationUnit": "days",
                        "quantity": 14,
                        "patientInstructions": "Take 1 tablet by mouth twice daily for 7 days.",
                    }
                ],
            }
        ),
        confidence="0.85",
        warnings=[],
    )


class FakeAI:
    is_configured = True

    async def extract_clinical_entities(self, transcript, patient_context=None, enable_self_correction=None):
        self.last_transcript = transcript
        return make_extraction()

    async def transcribe_audio(self, audio_bytes, filename="x.wav", language="en"):
        return TRANSCRIPT


class FakeSupabaseOff:
    enabled = False


@pytest.fixture
def client():
    app.dependency_overrides[get_ai_service] = lambda: FakeAI()
    app.dependency_overrides[get_supabase_service] = lambda: FakeSupabaseOff()
    yield TestClient(app)
    app.dependency_overrides.clear()


@pytest.fixture
def bare_client():
    app.dependency_overrides.clear()
    return TestClient(app)


# ---------------------------------------------------------------- FHIR builders

def test_medication_request_builder_handles_enum_values_as_str():
    med = MedicationRequestExtracted.model_validate(
        {"medicationName": "Ibuprofen", "dosageValue": 200, "dosageUnit": "mg", "frequencyCode": "TID", "route": "PO"}
    )
    # use_enum_values=True means this is a plain str, which has no `.value`
    assert isinstance(med.frequency_code, str)
    assert not hasattr(med.frequency_code, "value") or isinstance(med.frequency_code, FrequencyCode)
    mr = main._build_fhir_medication_request(med, "pat-1", "doc-1")
    dumped = mr.to_fhir_json()
    timing = dumped["dosageInstruction"][0]["timing"]
    assert timing["repeat"]["frequency"] == 3
    assert timing["code"]["coding"][0]["code"] == "TID"
    assert dumped["subject"] == {"reference": "Patient/pat-1"}


def test_enum_value_helper_accepts_enum_and_str():
    assert main._enum_value(FrequencyCode.BID) == "BID"
    assert main._enum_value("BID") == "BID"


def test_patient_builder():
    p = main._build_fhir_patient(PatientDemographics(name="John Q Smith", gender="male"), "d", None)
    dumped = p.to_fhir_json()
    assert dumped["resourceType"] == "Patient"
    assert dumped["name"][0]["family"] == "Smith"
    assert dumped["name"][0]["given"] == ["John", "Q"]
    assert dumped["gender"] == "male"


def test_vitals_observations():
    vitals = VitalSigns.model_validate({"bloodPressureSystolic": 130, "bloodPressureDiastolic": 85, "heartRate": 72})
    obs = main._build_fhir_vitals_observations(vitals, "pat-1", "doc-1")
    assert len(obs) == 3
    codes = {o.to_fhir_json()["code"]["coding"][0]["code"] for o in obs}
    assert codes == {"8480-6", "8462-4", "8867-4"}


# ------------------------------------------------------------ decimal as number

def test_fhir_decimal_serializes_as_json_number():
    q = Quantity(value="2.5", unit="mg")
    raw = q.to_fhir_json_string()
    assert json.loads(raw)["value"] == 2.5
    assert '"value":2.5' in raw.replace(" ", "")
    assert isinstance(q.to_fhir_json()["value"], float)


# --------------------------------------------------------------------- endpoint

def test_process_dictation_text_success(client):
    r = client.post(
        "/api/v2/process-dictation",
        data={"text_transcript": TRANSCRIPT},
        headers={"X-Doctor-ID": "doctor-dev-001"},
    )
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["success"] is True
    assert body["transcript"] == TRANSCRIPT
    assert len(body["medicationRequests"]) == 1
    assert len(body["observations"]) >= 3  # BP sys/dia, HR, temp, symptom
    assert isinstance(body["llmConfidence"], float)
    assert body["llmConfidence"] == 0.85
    assert body["extraction"]["medications"][0]["dosageValue"] == 500
    assert isinstance(body["extraction"]["medications"][0]["dosageValue"], (int, float))
    assert body["fhirBundle"]["type"] == "transaction"
    assert any("Persistence skipped" in w for w in body["warnings"])
    # Quantity.value inside the bundle is a number
    mr = body["medicationRequests"][0]
    dose = mr["dosageInstruction"][0]["doseAndRate"][0]["doseQuantity"]["value"]
    assert isinstance(dose, (int, float))
    # bundle entries keep full resource content (not just the base FHIRResource fields)
    entries = {e["resource"]["resourceType"]: e["resource"] for e in body["fhirBundle"]["entry"]}
    assert {"Patient", "MedicationRequest", "Observation"} <= set(entries)
    bundle_dose = entries["MedicationRequest"]["dosageInstruction"][0]["doseAndRate"][0]["doseQuantity"]["value"]
    assert isinstance(bundle_dose, (int, float)) and bundle_dose == 500
    # every observation subject points at the patient
    pid = body["patient"]["id"]
    assert all(o["subject"]["reference"] == f"Patient/{pid}" for o in body["observations"])


def test_process_dictation_audio_echoes_transcript(client):
    r = client.post(
        "/api/v2/process-dictation",
        files={"audio_file": ("take.webm", b"fake-audio", "audio/webm")},
    )
    assert r.status_code == 200, r.text
    assert r.json()["transcript"] == TRANSCRIPT


def test_process_dictation_no_input_400(client):
    r = client.post("/api/v2/process-dictation", data={})
    assert r.status_code == 400
    body = r.json()
    assert body["success"] is False and "error" in body and body["status_code"] == 400


def test_process_dictation_ai_not_configured_503(bare_client):
    r = bare_client.post("/api/v2/process-dictation", data={"text_transcript": "hello"})
    assert r.status_code == 503
    body = r.json()
    assert body["success"] is False
    assert "GROQ_API_KEY" in body["error"]


# ----------------------------------------------------------------------- health

def test_health_without_keys(bare_client):
    r = bare_client.get("/health")
    assert r.status_code == 200
    body = r.json()
    assert body["status"] in {"healthy", "degraded", "unhealthy"}
    assert body["services"]["ai"] == "not_configured"
    assert body["services"]["database"] == "not_configured"
    assert body["version"]


def test_cors_allows_frontend_origin(bare_client):
    r = bare_client.options(
        "/api/v2/process-dictation",
        headers={
            "Origin": "http://localhost:3000",
            "Access-Control-Request-Method": "POST",
            "Access-Control-Request-Headers": "x-doctor-id,content-type,authorization",
        },
    )
    assert r.status_code == 200
    assert r.headers["access-control-allow-origin"] == "http://localhost:3000"
    allowed = r.headers["access-control-allow-headers"].lower()
    assert "x-doctor-id" in allowed


# ------------------------------------------------------------------- AI service

class _Msg:
    def __init__(self, content):
        self.message = type("M", (), {"content": content})()


class _Resp:
    def __init__(self, content):
        self.choices = [_Msg(content)]


class _FakeCompletions:
    def __init__(self, outputs):
        self.outputs = list(outputs)
        self.calls = []

    async def create(self, **kwargs):
        self.calls.append(kwargs)
        out = self.outputs.pop(0)
        if isinstance(out, Exception):
            raise out
        return _Resp(out)


def _service_with(outputs):
    svc = AIService()
    svc._initialized = True
    comps = _FakeCompletions(outputs)
    svc._client = type("C", (), {"chat": type("Ch", (), {"completions": comps})()})()
    return svc, comps


async def test_self_correction_path_works():
    bad = json.dumps({"medications": [{"medicationName": "X", "frequencyCode": "NOPE"}]})
    good = json.dumps({"medications": [{"medicationName": "X", "frequencyCode": "BID"}]})
    svc, comps = _service_with([bad, good])
    res = await svc.extract_clinical_entities("take X twice daily", enable_self_correction=True)
    assert len(comps.calls) == 2
    assert svc.metrics.self_corrections == 1
    assert res.extraction.medications[0].medication_name == "X"


async def test_json_mode_fallback_and_fenced_json():
    svc, comps = _service_with([RuntimeError("400 response_format json_object is not supported"), "```json\n{\"medications\": []}\n```"])
    res = await svc.extract_clinical_entities("nothing", enable_self_correction=False)
    assert "response_format" in comps.calls[0]
    assert "response_format" not in comps.calls[1]
    assert res.extraction.medications == []


async def test_unconfigured_ai_service_raises():
    svc = AIService()
    with pytest.raises(AIServiceError):
        await svc.extract_clinical_entities("x")


def test_process_dictation_normalises_client_patient_id(client):
    resp = client.post(
        "/api/v2/process-dictation",
        data={"text_transcript": "Amoxicillin 500 mg TID", "patient_id": "pt_seed_1"},
    )
    assert resp.status_code == 200
    body = resp.json()
    assert body["patient"]["id"] == "pt-seed-1"
    assert not any("validation error" in w for w in body["warnings"])
