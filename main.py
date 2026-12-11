"""
Voice RX V2 - FastAPI Application Entry Point.

Production-ready async FastAPI backend for voice-to-prescription pipeline
with FHIR R4 compliance, Groq AI integration, and Supabase persistence.
"""

import asyncio
import logging
import re
import time
import uuid
from datetime import datetime
from contextlib import asynccontextmanager
from typing import Any, AsyncGenerator

from fastapi import (
    Depends,
    FastAPI,
    File,
    Form,
    HTTPException,
    Request,
    UploadFile,
    status,
)
from fastapi.encoders import jsonable_encoder
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, Response
from pydantic import ValidationError
from starlette.exceptions import HTTPException as StarletteHTTPException

from config import get_settings
from schemas import (
    Bundle,
    ClinicalExtraction,
    DraftClinicalNote,
    HealthCheckResponse,
    LLMExtractionResponse,
    MedicationRequest,
    MedicationRequestExtracted,
    Observation,
    Patient,
    PatientDemographics,
    ProcessDictationResponse,
)
from services.ai_service import AIService, AIServiceError
from services.supabase_service import (
    SupabaseService,
    RLSError,
    SupabaseError,
    get_supabase_service,
    close_supabase_service,
    is_uuid,
)

# =============================================================================
# Logging Configuration
# =============================================================================

def setup_logging() -> logging.Logger:
    """Configure structured JSON logging."""
    logger = logging.getLogger("voice_rx_v2")
    logger.setLevel(logging.INFO)
    
    handler = logging.StreamHandler()
    formatter = logging.Formatter(
        '{"timestamp": "%(asctime)s", "level": "%(levelname)s", "logger": "%(name)s", "message": "%(message)s", "module": "%(module)s", "function": "%(funcName)s", "line": %(lineno)d}'
    )
    handler.setFormatter(formatter)
    logger.addHandler(handler)
    logger.propagate = False
    return logger


logger = setup_logging()

# =============================================================================
# Global Service Instances
# =============================================================================

_ai_service: AIService | None = None
_settings = get_settings()


# =============================================================================
# Lifespan Management
# =============================================================================

@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncGenerator[None, None]:
    """Application lifespan manager for startup/shutdown."""
    global _ai_service
    
    logger.info("Starting Voice RX V2 backend", extra={"version": _settings.app_version})
    
    # Initialize AI Service (stays disabled without GROQ_API_KEY; never raises)
    _ai_service = AIService(_settings)
    await _ai_service.initialize()
    if not _ai_service.is_configured:
        logger.warning("GROQ_API_KEY not set: /api/v2/process-dictation will return 503")

    # Initialize Supabase Service (stays disabled when not configured)
    await get_supabase_service()

    logger.info("Services initialized")

    yield

    # Shutdown
    logger.info("Shutting down Voice RX V2 backend")
    if _ai_service:
        await _ai_service.close()
        _ai_service = None
    await close_supabase_service()
    logger.info("Shutdown complete")


# =============================================================================
# FastAPI Application
# =============================================================================

app = FastAPI(
    title="Voice RX V2",
    description="Voice-to-Prescription AI Pipeline with FHIR R4 Compliance",
    version=_settings.app_version,
    docs_url="/docs" if _settings.environment != "production" else None,
    redoc_url="/redoc" if _settings.environment != "production" else None,
    lifespan=lifespan,
)

# CORS Middleware
app.add_middleware(
    CORSMiddleware,
    allow_origins=_settings.cors_origins,
    allow_credentials=_settings.cors_allow_credentials,
    allow_methods=_settings.cors_allow_methods,
    allow_headers=_settings.cors_allow_headers,
)


# =============================================================================
# Request/Response Middleware
# =============================================================================

@app.middleware("http")
async def add_process_time_header(request: Request, call_next: Any) -> Response:
    """Add processing time and request ID headers."""
    start_time = time.perf_counter()
    request_id = request.headers.get("X-Request-ID", str(uuid.uuid4()))
    
    response = await call_next(request)
    
    process_time = (time.perf_counter() - start_time) * 1000
    response.headers["X-Process-Time-MS"] = f"{process_time:.2f}"
    response.headers["X-Request-ID"] = request_id
    
    logger.info(
        "Request processed",
        extra={
            "method": request.method,
            "path": request.url.path,
            "status_code": response.status_code,
            "process_time_ms": process_time,
            "request_id": request_id,
        }
    )
    return response


# =============================================================================
# Dependency Injection
# =============================================================================

async def get_ai_service() -> AIService:
    """FastAPI dependency for AI service."""
    global _ai_service
    if _ai_service is None:
        _ai_service = AIService(_settings)
        await _ai_service.initialize()
    return _ai_service


async def get_current_doctor_id(request: Request) -> str:
    """Extract doctor ID from JWT token (placeholder for auth integration)."""
    # In production, validate Supabase JWT and extract user_id
    auth_header = request.headers.get("Authorization", "")
    if auth_header.startswith("Bearer "):
        _token = auth_header[7:]
        # TODO: Validate JWT with Supabase and extract user_id
        # For now, return a placeholder
        return "doctor-dev-001"
    
    # For development, allow header override
    return request.headers.get("X-Doctor-ID", "doctor-dev-001")


# =============================================================================
# Exception Handlers
# =============================================================================

@app.exception_handler(ValidationError)
async def validation_exception_handler(request: Request, exc: ValidationError) -> JSONResponse:
    """Handle Pydantic validation errors with 422."""
    logger.warning("Validation error", extra={"errors": exc.errors(), "path": request.url.path})
    return JSONResponse(
        status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
        content={
            "success": False,
            "error": "Validation Failed",
            "status_code": 422,
            "details": jsonable_encoder(exc.errors()),
            "message": "Request data failed FHIR schema validation"
        },
    )


@app.exception_handler(AIServiceError)
async def ai_service_exception_handler(request: Request, exc: AIServiceError) -> JSONResponse:
    """Handle AI service errors with 503."""
    logger.error("AI service error", extra={"error": str(exc), "path": request.url.path})
    return JSONResponse(
        status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
        content={
            "success": False,
            "error": "AI Service Unavailable",
            "status_code": 503,
            "message": str(exc),
            "retry_after": 30
        },
    )


@app.exception_handler(RLSError)
async def rls_exception_handler(request: Request, exc: RLSError) -> JSONResponse:
    """Handle RLS policy violations with 403."""
    logger.warning("RLS policy violation", extra={"error": str(exc), "path": request.url.path})
    return JSONResponse(
        status_code=status.HTTP_403_FORBIDDEN,
        content={
            "success": False,
            "error": "Access Denied",
            "status_code": 403,
            "message": "Row Level Security policy violation: insufficient permissions"
        },
    )


@app.exception_handler(SupabaseError)
async def supabase_exception_handler(request: Request, exc: SupabaseError) -> JSONResponse:
    """Handle Supabase errors with 500."""
    logger.error("Supabase error", extra={"error": str(exc), "path": request.url.path})
    return JSONResponse(
        status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
        content={
            "success": False,
            "error": "Database Error",
            "status_code": 500,
            "message": "Failed to persist clinical data"
        },
    )


@app.exception_handler(RequestValidationError)
async def request_validation_handler(request: Request, exc: RequestValidationError) -> JSONResponse:
    """Standardize FastAPI request validation errors (422)."""
    return JSONResponse(
        status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
        content={
            "success": False,
            "error": "Invalid request",
            "status_code": 422,
            "details": jsonable_encoder(exc.errors()),
        },
    )


@app.exception_handler(StarletteHTTPException)
async def http_exception_handler(request: Request, exc: StarletteHTTPException) -> JSONResponse:
    """Standardize HTTP exception responses."""
    return JSONResponse(
        status_code=exc.status_code,
        content={
            "success": False,
            "error": exc.detail if isinstance(exc.detail, str) else "HTTP Error",
            "status_code": exc.status_code
        },
    )


# =============================================================================
# Health Check Endpoint
# =============================================================================

@app.get("/health", response_model=HealthCheckResponse, tags=["Health"])
async def health_check() -> HealthCheckResponse:
    """Health check. Works with no keys configured; never depends on external services being set up."""
    services: dict[str, str] = {}

    # AI (Groq): configuration/initialization only, no network call
    if not _settings.ai_configured:
        services["ai"] = "not_configured"
        services["groq"] = "not_configured"
    else:
        ready = _ai_service is not None and _ai_service._initialized
        services["ai"] = "healthy" if ready else "degraded"
        services["groq"] = "healthy" if ready else "degraded"

    # Database (Supabase): optional
    if not _settings.supabase_configured:
        services["database"] = "not_configured"
    else:
        try:
            supabase = await get_supabase_service()
            if not supabase.enabled:
                services["database"] = "unhealthy"
            else:
                await asyncio.wait_for(
                    supabase._postgrest.from_("patients").select("id").limit(1).execute(),
                    timeout=3.0,
                )
                services["database"] = "healthy"
        except Exception:  # noqa: BLE001
            services["database"] = "unhealthy"

    if services["database"] == "unhealthy":
        overall_status = "unhealthy" if services["ai"] != "healthy" else "degraded"
    elif services["ai"] in ("not_configured", "degraded"):
        overall_status = "degraded"
    else:
        overall_status = "healthy"

    return HealthCheckResponse(
        status=overall_status,
        version=_settings.app_version,
        services=services,
    )


@app.get("/health/live", tags=["Health"])
async def liveness_check() -> dict[str, str]:
    """Kubernetes liveness probe."""
    return {"status": "alive"}


@app.get("/health/ready", tags=["Health"])
async def readiness_check() -> dict[str, str]:
    """Readiness probe: ready when the process is up (AI may be unconfigured)."""
    return {"status": "ready"}


# =============================================================================
# Core Dictation Processing Endpoint
# =============================================================================

@app.post(
    "/api/v2/process-dictation",
    response_model=ProcessDictationResponse,
    status_code=status.HTTP_200_OK,
    tags=["Dictation"],
    summary="Process physician dictation into FHIR-compliant prescriptions",
    description="""
    Process either audio or text dictation from a physician and extract structured 
    clinical entities mapped to FHIR R4 resources (Patient, MedicationRequest, Observation).
    
    **Input Options:**
    - `audio_file`: Upload audio file (WAV, MP3, M4A, OGG) for Whisper transcription
    - `text_transcript`: Pre-transcribed text from external ASR
    
    **Output:**
    - Structured clinical extraction with confidence scoring
    - FHIR Bundle for transactional persistence
    - Individual FHIR resources (Patient, MedicationRequest[], Observation[])
    - Validation warnings and processing metrics
    """,
)
async def process_dictation(
    request: Request,
    audio_file: UploadFile | None = File(default=None, description="Audio file (WAV, MP3, M4A, OGG)"),
    text_transcript: str | None = Form(default=None, description="Pre-transcribed text"),
    patient_id: str | None = Form(default=None, description="Existing patient ID"),
    encounter_id: str | None = Form(default=None, description="Existing encounter ID"),
    language: str = Form(default="en", description="Language code"),
    enable_self_correction: bool = Form(default=True, description="Enable LLM self-correction"),
    ai_service: AIService = Depends(get_ai_service),
    supabase: SupabaseService = Depends(get_supabase_service),
    doctor_id: str = Depends(get_current_doctor_id),
) -> ProcessDictationResponse:
    """
    Process physician dictation through the full AI pipeline.
    
    Pipeline:
    1. Transcribe audio (if provided) using Groq Whisper
    2. Extract clinical entities using Groq Llama 3.1 with structured output
    3. Validate against FHIR R4 schemas (Pydantic v2)
    4. Self-correct on validation failure (configurable)
    5. Persist to Supabase with RLS context
    6. Return structured response with FHIR resources
    """
    start_time = time.perf_counter()
    if patient_id:
        # FHIR ids allow only [A-Za-z0-9-.]{1,64}; normalise client ids (e.g. 'pt_123').
        patient_id = re.sub(r"[^A-Za-z0-9\-.]", "-", patient_id.strip())[:64] or None
    request_id = request.headers.get("X-Request-ID", str(uuid.uuid4()))
    
    logger.info(
        "Processing dictation request",
        extra={
            "request_id": request_id,
            "doctor_id": doctor_id,
            "has_audio": audio_file is not None,
            "has_text": text_transcript is not None,
            "patient_id": patient_id,
        }
    )
    
    # Validate input
    if not audio_file and not (text_transcript and text_transcript.strip()):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Either audio_file or text_transcript must be provided"
        )

    if not getattr(ai_service, "is_configured", True):
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="AI service is not configured: set GROQ_API_KEY in the backend environment",
        )
    
    transcript = text_transcript
    
    # Step 1: Transcribe audio if provided
    if audio_file:
        logger.info("Transcribing audio", extra={"request_id": request_id, "audio_filename": audio_file.filename})
        try:
            audio_bytes = await audio_file.read()
            if not audio_bytes:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="Uploaded audio file is empty",
                )
            transcript = await ai_service.transcribe_audio(
                audio_bytes=audio_bytes,
                filename=audio_file.filename or "dictation.wav",
                language=language,
            )
            logger.info("Transcription completed", extra={"request_id": request_id, "length": len(transcript)})
        except AIServiceError as e:
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail=f"Transcription failed: {e}"
            )
    
    if not transcript or not transcript.strip():
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="No transcript available for processing"
        )
    
    # Step 2: Extract clinical entities with LLM
    logger.info("Extracting clinical entities", extra={"request_id": request_id})
    try:
        extraction_response: LLMExtractionResponse = await ai_service.extract_clinical_entities(
            transcript=transcript,
            patient_context={"patient_id": patient_id} if patient_id else None,
            enable_self_correction=enable_self_correction,
        )
    except AIServiceError as e:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=f"Clinical extraction failed: {e}"
        )
    
    extraction = extraction_response.extraction
    warnings = list(extraction_response.warnings)
    
    # Step 3: Build FHIR Resources
    fhir_patient: Patient | None = None
    fhir_medication_requests: list[MedicationRequest] = []
    fhir_observations: list[Observation] = []
    
    try:
        # Build Patient resource (always, so MedicationRequest/Observation have a subject)
        fhir_patient = _build_fhir_patient(
            extraction.patient or PatientDemographics(), doctor_id, patient_id
        )
        
        # Build MedicationRequest resources
        for med_extracted in extraction.medications:
            med_request = _build_fhir_medication_request(
                med_extracted, 
                fhir_patient.id if fhir_patient else patient_id or "unknown",
                doctor_id,
            )
            fhir_medication_requests.append(med_request)
        
        # Build Observation resources (vitals + symptoms)
        if extraction.vitals:
            vitals_obs = _build_fhir_vitals_observations(
                extraction.vitals,
                fhir_patient.id if fhir_patient else patient_id or "unknown",
                doctor_id,
            )
            fhir_observations.extend(vitals_obs)
        
        for symptom in extraction.symptoms:
            symptom_obs = _build_fhir_symptom_observation(
                symptom,
                fhir_patient.id if fhir_patient else patient_id or "unknown",
                doctor_id,
            )
            fhir_observations.append(symptom_obs)
            
    except ValidationError as ve:
        warnings.append(f"FHIR resource construction validation error: {ve}")
        logger.warning("FHIR resource validation error", extra={"errors": ve.errors()})
    
    # Step 4: Create FHIR Transaction Bundle
    fhir_bundle = _create_transaction_bundle(
        patient=fhir_patient,
        medication_requests=fhir_medication_requests,
        observations=fhir_observations,
        doctor_id=doctor_id,
    )
    
    # Step 5: Persist to Supabase (optional; never fails the request)
    subject_id = fhir_patient.id if fhir_patient else patient_id
    if not getattr(supabase, "enabled", False):
        warnings.append("Persistence skipped: Supabase is not configured")
    elif not is_uuid(doctor_id):
        warnings.append(
            f"Persistence skipped: doctor id {doctor_id!r} is not a UUID (send a valid Supabase user id in X-Doctor-ID)"
        )
    elif not is_uuid(subject_id):
        warnings.append(f"Persistence skipped: patient id {subject_id!r} is not a UUID")
    else:
        try:
            if fhir_patient:
                await supabase.save_patient(fhir_patient, doctor_id)

            for med_req in fhir_medication_requests:
                await supabase.save_medication_request(med_req, doctor_id, subject_id)

            for obs in fhir_observations:
                await supabase.save_observation(obs, doctor_id, subject_id)

        except (RLSError, SupabaseError) as e:
            # Don't fail the request - return resources for manual retry
            warnings.append(f"Persistence warning: {e}")
            logger.warning("Persistence failed, returning resources for retry", extra={"error": str(e)})
    
    # Build response
    processing_time_ms = max(1, int((time.perf_counter() - start_time) * 1000))
    
    response = ProcessDictationResponse(
        success=True,
        extraction=extraction,
        fhir_bundle=fhir_bundle,
        patient=fhir_patient,
        medication_requests=fhir_medication_requests,
        observations=fhir_observations,
        transcript=transcript,
        warnings=warnings,
        processing_time_ms=processing_time_ms,
        llm_confidence=extraction_response.confidence,
        errors=[],
    )
    
    logger.info(
        "Dictation processing completed",
        extra={
            "request_id": request_id,
            "processing_time_ms": processing_time_ms,
            "medications_count": len(fhir_medication_requests),
            "observations_count": len(fhir_observations),
            "confidence": float(extraction_response.confidence),
        }
    )
    
    return response


# =============================================================================
# Helper Functions for FHIR Resource Construction
# =============================================================================

def _build_fhir_patient(
    demographics: PatientDemographics,
    doctor_id: str,
    existing_id: str | None = None,
) -> Patient:
    """Build FHIR Patient resource from demographics."""
    from schemas import HumanName, ContactPoint, Address, Identifier
    
    name_parts = demographics.name.split() if demographics.name else []
    given = name_parts[:-1] if len(name_parts) > 1 else name_parts
    family = name_parts[-1] if name_parts else "Unknown"
    
    patient_id = existing_id or str(uuid.uuid4())
    
    return Patient(
        id=patient_id,
        identifier=[
            Identifier(
                system="https://voice-rx.example.org/patient-id",
                value=patient_id,
            )
        ],
        active=True,
        name=[HumanName(family=family, given=given, use="official")],
        telecom=[
            ContactPoint(system="phone", value=demographics.phone, use="mobile")
        ] if demographics.phone else None,
        gender=demographics.gender,
        birthDate=demographics.date_of_birth,
        address=[
            Address(text=demographics.address, use="home")
        ] if demographics.address else None,
    )


def _enum_value(v: Any) -> str:
    """Return the string value of an Enum member or plain str (models use use_enum_values=True)."""
    return str(getattr(v, "value", v))


def _build_fhir_medication_request(
    med: MedicationRequestExtracted,
    patient_id: str,
    doctor_id: str,
) -> MedicationRequest:
    """Build FHIR MedicationRequest from extracted medication."""
    from schemas import CodeableConcept, Coding, Dosage, Timing, TimingRepeat, Quantity, DispenseRequest, Duration
    
    # Build dosage instruction
    timing = None
    if med.frequency_code:
        freq_code = _enum_value(med.frequency_code)
        freq_map = {
            "QD": 1, "BID": 2, "TID": 3, "QID": 4,
            "QOD": 0.5, "Q4H": 6, "Q6H": 4, "Q8H": 3, "Q12H": 2,
        }
        freq = freq_map.get(freq_code, 1)
        
        timing = Timing(
            repeat=TimingRepeat(
                frequency=freq,
                period=1,
                periodUnit="d",
            ),
            code=CodeableConcept(
                coding=[Coding(
                    system="http://hl7.org/fhir/v3/GTSAbbreviation",
                    code=freq_code,
                    display=freq_code,
                )]
            )
        )
    
    route_coding = None
    if med.route:
        route_map = {
            "PO": ("26643006", "Oral route", "http://snomed.info/sct"),
            "IV": ("47625008", "Intravenous route", "http://snomed.info/sct"),
            "IM": ("78421000", "Intramuscular route", "http://snomed.info/sct"),
            "SC": ("34206005", "Subcutaneous route", "http://snomed.info/sct"),
        }
        code, display, system = route_map.get(med.route.upper(), (med.route, med.route, "http://snomed.info/sct"))
        route_coding = Coding(system=system, code=code, display=display)
    
    dosage = Dosage(
        text=med.patient_instructions or "As directed",
        timing=timing,
        route=CodeableConcept(coding=[route_coding]) if route_coding else None,
        doseAndRate=[{
            "type": CodeableConcept(coding=[Coding(
                system="http://terminology.hl7.org/CodeSystem/dose-rate-type",
                code="ordered",
                display="Ordered"
            )]),
            "doseQuantity": Quantity(
                value=med.dosage_value,
                unit=med.dosage_unit,
                system="http://unitsofmeasure.org",
                code=med.dosage_unit,
            ) if med.dosage_value and med.dosage_unit else None,
        }] if med.dosage_value else None,
    )
    
    # Build dispense request
    dispense_request = None
    if med.quantity or med.duration_value:
        dispense_request = DispenseRequest(
            quantity=Quantity(
                value=med.quantity,
                unit="tablets" if not med.dosage_unit else med.dosage_unit,
                system="http://unitsofmeasure.org",
            ) if med.quantity else None,
            numberOfRepeatsAllowed=med.refills,
            expectedSupplyDuration=Duration(
                value=med.duration_value,
                unit=med.duration_unit or "d",
                system="http://unitsofmeasure.org",
                code=med.duration_unit or "d",
            ) if med.duration_value else None,
        )
    
    return MedicationRequest(
        id=str(uuid.uuid4()),
        status="active",
        intent="order",
        medicationCodeableConcept=CodeableConcept(
            text=med.medication_name,
            coding=[Coding(
                system="http://www.nlm.nih.gov/research/umls/rxnorm",
                display=med.medication_name,
            )]
        ),
        subject={"reference": f"Patient/{patient_id}"},
        authoredOn=datetime.utcnow(),
        requester={"reference": f"Practitioner/{doctor_id}"},
        dosageInstruction=[dosage] if dosage else None,
        dispenseRequest=dispense_request,
        note=[{"text": med.notes}] if med.notes else None,
    )


def _build_fhir_vitals_observations(
    vitals: Any,
    patient_id: str,
    doctor_id: str,
) -> list[Observation]:
    """Build FHIR Observation resources for vital signs."""
    from schemas import CodeableConcept, Coding, Quantity
    observations = []
    now = datetime.utcnow()
    
    vital_mappings = [
        ("blood_pressure_systolic", "8480-6", "Systolic blood pressure", "mmHg", "http://unitsofmeasure.org", "mm[Hg]"),
        ("blood_pressure_diastolic", "8462-4", "Diastolic blood pressure", "mmHg", "http://unitsofmeasure.org", "mm[Hg]"),
        ("heart_rate", "8867-4", "Heart rate", "beats/min", "http://unitsofmeasure.org", "/min"),
        ("respiratory_rate", "9279-1", "Respiratory rate", "breaths/min", "http://unitsofmeasure.org", "/min"),
        ("temperature", "8310-5", "Body temperature", "degC", "http://unitsofmeasure.org", "Cel"),
        ("oxygen_saturation", "2708-6", "Oxygen saturation", "%", "http://unitsofmeasure.org", "%"),
        ("weight", "29463-7", "Body weight", "kg", "http://unitsofmeasure.org", "kg"),
        ("height", "8302-2", "Body height", "cm", "http://unitsofmeasure.org", "cm"),
    ]
    
    for attr, loinc_code, display, unit, unit_system, unit_code in vital_mappings:
        value = getattr(vitals, attr, None)
        if value is not None:
            obs = Observation(
                id=str(uuid.uuid4()),
                status="final",
                category=[CodeableConcept(coding=[Coding(
                    system="http://terminology.hl7.org/CodeSystem/observation-category",
                    code="vital-signs",
                    display="Vital Signs"
                )])],
                code=CodeableConcept(coding=[Coding(
                    system="http://loinc.org",
                    code=loinc_code,
                    display=display,
                )]),
                subject={"reference": f"Patient/{patient_id}"},
                effectiveDateTime=now,
                performer=[{"reference": f"Practitioner/{doctor_id}"}],
                valueQuantity=Quantity(
                    value=value,
                    unit=unit,
                    system=unit_system,
                    code=unit_code,
                ),
            )
            observations.append(obs)
    
    return observations


def _build_fhir_symptom_observation(
    symptom: Any,
    patient_id: str,
    doctor_id: str,
) -> Observation:
    """Build FHIR Observation for symptom."""
    from schemas import CodeableConcept, Coding
    
    return Observation(
        id=str(uuid.uuid4()),
        status="final",
        category=[CodeableConcept(coding=[Coding(
            system="http://terminology.hl7.org/CodeSystem/observation-category",
            code="exam",
            display="Exam"
        )])],
        code=CodeableConcept(text=symptom.name),
        subject={"reference": f"Patient/{patient_id}"},
        effectiveDateTime=datetime.utcnow(),
        performer=[{"reference": f"Practitioner/{doctor_id}"}],
        valueCodeableConcept=CodeableConcept(text=symptom.name),
        note=[{"text": f"Severity: {symptom.severity}"}] if symptom.severity else None,
    )


def _create_transaction_bundle(
    patient: Patient | None,
    medication_requests: list[MedicationRequest],
    observations: list[Observation],
    doctor_id: str,
) -> Bundle:
    """Create FHIR Transaction Bundle for atomic persistence."""
    from schemas import Bundle, BundleEntry, BundleEntryRequest
    
    entries = []
    
    if patient:
        entries.append(BundleEntry(
            fullUrl=f"urn:uuid:{patient.id or uuid.uuid4()}",
            resource=patient,
            request=BundleEntryRequest(method="POST", url="Patient"),
        ))
    
    for med in medication_requests:
        entries.append(BundleEntry(
            fullUrl=f"urn:uuid:{med.id}",
            resource=med,
            request=BundleEntryRequest(method="POST", url="MedicationRequest"),
        ))
    
    for obs in observations:
        entries.append(BundleEntry(
            fullUrl=f"urn:uuid:{obs.id}",
            resource=obs,
            request=BundleEntryRequest(method="POST", url="Observation"),
        ))
    
    return Bundle(
        id=str(uuid.uuid4()),
        type="transaction",
        timestamp=datetime.utcnow(),
        entry=entries,
    )


# =============================================================================
# Additional Endpoints
# =============================================================================

def _require_persistence(supabase: SupabaseService) -> None:
    if not supabase.enabled:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Persistence is not configured: set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY",
        )


@app.get("/api/v2/patients/{patient_id}", response_model=Patient, tags=["Patients"])
async def get_patient(
    patient_id: str,
    supabase: SupabaseService = Depends(get_supabase_service),
    doctor_id: str = Depends(get_current_doctor_id),
) -> Patient:
    """Get patient by ID with RLS filtering."""
    _require_persistence(supabase)
    patient = await supabase.get_patient_by_id(patient_id, doctor_id)
    if not patient:
        raise HTTPException(status_code=404, detail="Patient not found")
    return patient


@app.get("/api/v2/patients/{patient_id}/medications", response_model=list[MedicationRequest], tags=["Medications"])
async def get_patient_medications(
    patient_id: str,
    status: str | None = None,
    supabase: SupabaseService = Depends(get_supabase_service),
    doctor_id: str = Depends(get_current_doctor_id),
) -> list[MedicationRequest]:
    """Get active medications for a patient."""
    _require_persistence(supabase)
    return await supabase.get_medication_requests_for_patient(patient_id, doctor_id, status)


@app.post("/api/v2/draft-clinical-note", response_model=DraftClinicalNote, tags=["Clinical Notes"])
async def create_draft_clinical_note(
    extraction: ClinicalExtraction,
    validation_errors: list[str],
    doctor_id: str = Depends(get_current_doctor_id),
) -> DraftClinicalNote:
    """Create a draft clinical note when FHIR validation fails (fallback)."""
    from schemas import DraftClinicalNote
    
    return DraftClinicalNote(
        id=str(uuid.uuid4()),
        subject={"reference": f"Practitioner/{doctor_id}"},
        author={"reference": f"Practitioner/{doctor_id}"},
        text=f"Dictation draft with validation errors: {', '.join(validation_errors)}",
        clinicalExtraction=extraction,
        validationErrors=validation_errors,
        llmConfidence=0.5,
    )


# =============================================================================
# Metrics Endpoint
# =============================================================================

@app.get("/api/v2/metrics", tags=["Monitoring"])
async def get_metrics(
    ai_service: AIService = Depends(get_ai_service),
    supabase: SupabaseService = Depends(get_supabase_service),
) -> dict[str, Any]:
    """Get service metrics for monitoring."""
    return {
        "ai_service": {
            "total_requests": ai_service.metrics.total_requests,
            "successful_extractions": ai_service.metrics.successful_extractions,
            "failed_extractions": ai_service.metrics.failed_extractions,
            "self_corrections": ai_service.metrics.self_corrections,
            "avg_latency_ms": ai_service.metrics.get_avg_latency(),
        },
        "supabase": {
            "total_operations": supabase.metrics.total_operations,
            "successful_writes": supabase.metrics.successful_writes,
            "failed_writes": supabase.metrics.failed_writes,
            "rls_violations": supabase.metrics.rls_errors,
            "avg_write_latency_ms": supabase.metrics.get_avg_latency(),
        },
    }


# =============================================================================
# Application Entry Point
# =============================================================================

if __name__ == "__main__":
    import uvicorn
    
    uvicorn.run(
        "main:app",
        host=_settings.host,
        port=_settings.port,
        workers=_settings.workers,
        reload=_settings.environment == "development",
        log_config=None,  # Use our custom logging
    )