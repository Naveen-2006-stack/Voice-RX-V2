"""
Async Groq AI Service for Voice RX V2.

Provides ultra-low-latency clinical entity extraction and transcription
using Groq's Llama 3.1/3.3 and Whisper models with structured output,
self-correction loops, and comprehensive error handling.
"""

import asyncio
import json
import logging
import time
from contextlib import asynccontextmanager
from dataclasses import dataclass
from typing import Any, AsyncGenerator, Optional

from groq import AsyncGroq
from pydantic import ValidationError

from config import get_settings
from schemas import (
    ClinicalExtraction,
    FHIRDecimal,
    FHIRString,
    LLMExtractionResponse,
)

logger = logging.getLogger(__name__)

# =============================================================================
# System Prompts
# =============================================================================

SYSTEM_PROMPT_CLINICAL_EXTRACTION_V2 = """
You are a board-certified clinical informatics specialist extracting structured clinical data
from physician dictations for FHIR-compliant prescription generation.

CRITICAL RULES:
1. Output ONLY valid JSON matching the exact schema provided. NO prose, NO markdown, NO explanations.
2. Extract ONLY what is explicitly stated or clearly implied. Do NOT hallucinate medications, dosages, or patient data.
3. If information is not mentioned, use null/empty arrays. NEVER invent data.
4. Expand ALL clinical shorthand to patient-friendly instructions in `patient_instructions` field.
5. Confidence score must reflect actual certainty (0.0-1.0). Be honest about ambiguity.

CLINICAL SHORTHAND EXPANSIONS (MANDATORY):
- Frequency: QD=Once daily, BID=Twice daily, TID=Three times daily, QID=Four times daily
- QOD=Every other day, QHS=At bedtime, PRN=As needed, AC=Before meals, PC=After meals
- Q4H=Every 4 hours, Q6H=Every 6 hours, Q8H=Every 8 hours, Q12H=Every 12 hours
- Routes: PO=By mouth, IV=Intravenous, IM=Intramuscular, SC/SubQ=Subcutaneous
- TOP=Topical, INH=Inhalation, SL=Sublingual, PR=Rectal, PV=Vaginal
- Forms: TAB=Tablet, CAP=Capsule, LIQ=Liquid, SUSP=Suspension, CREAM=Cream, OINT=Ointment
- INJ=Injection, INH=Inhaler, NEB=Nebulizer, SUPP=Suppository, PATCH=Patch

OUTPUT SCHEMA (JSON):
{
  "patient": {
    "name": "string|null",
    "dateOfBirth": "YYYY-MM-DD|null",
    "age": "integer|null",
    "gender": "male|female|other|unknown|null",
    "phone": "string|null",
    "email": "string|null",
    "address": "string|null"
  },
  "symptoms": [
    {
      "name": "string",
      "severity": "mild|moderate|severe|critical|null",
      "onset": "string|null",
      "duration": "string|null",
      "notes": "string|null"
    }
  ],
  "vitals": {
    "bloodPressureSystolic": "integer|null",
    "bloodPressureDiastolic": "integer|null",
    "heartRate": "integer|null",
    "respiratoryRate": "integer|null",
    "temperature": "number|null",
    "temperatureUnit": "C|F",
    "oxygenSaturation": "integer|null",
    "weight": "number|null",
    "height": "number|null",
    "bmi": "number|null"
  },
  "medications": [
    {
      "medicationName": "string",
      "dosageValue": "number|null",
      "dosageUnit": "string|null",
      "frequencyCode": "QD|BID|TID|QID|QOD|QHS|PRN|AC|PC|Q4H|Q6H|Q8H|Q12H|null",
      "frequencyText": "string|null",
      "route": "string|null",
      "routeText": "string|null",
      "durationValue": "integer|null",
      "durationUnit": "days|weeks|months|null",
      "prnReason": "string|null",
      "patientInstructions": "string (MANDATORY - expanded patient-friendly instructions)",
      "notes": "string|null",
      "quantity": "integer|null",
      "refills": "integer|null"
    }
  ],
  "clinicalNotes": "string|null",
  "allergies": ["string"],
  "diagnosis": ["string"],
  "plan": "string|null",
  "followUp": "string|null"
}

EXAMPLE PATIENT INSTRUCTIONS:
- "Take 1 tablet by mouth twice daily for 10 days."
- "Take 5 mL by mouth three times daily as needed for pain."
- "Apply a thin layer to affected area twice daily for 2 weeks."
- "Inject 1 mL subcutaneously once weekly."
"""

SYSTEM_PROMPT_SELF_CORRECTION = """
You previously generated JSON that failed schema validation.
The validation error is provided below.
Fix ONLY the specific validation errors. Do NOT change valid fields.
Output the CORRECTED JSON only. No explanations.
"""

WHISPER_TRANSCRIPTION_PROMPT = """
Medical dictation transcription. Include all medications, dosages, frequencies, 
patient demographics, vitals, and clinical observations verbatim.
Speaker: Physician dictating clinical note/prescription.
"""


# =============================================================================
# Data Classes
# =============================================================================

@dataclass(slots=True)
class AIServiceMetrics:
    """Performance metrics for AI service calls."""
    total_requests: int = 0
    successful_extractions: int = 0
    failed_extractions: int = 0
    self_corrections: int = 0
    total_latency_ms: float = 0.0
    llm_latency_ms: float = 0.0
    validation_latency_ms: float = 0.0
    last_error: Optional[str] = None
    last_error_time: Optional[float] = None

    def record_success(self, latency_ms: float, llm_latency_ms: float, validation_latency_ms: float) -> None:
        self.total_requests += 1
        self.successful_extractions += 1
        self.total_latency_ms += latency_ms
        self.llm_latency_ms += llm_latency_ms
        self.validation_latency_ms += validation_latency_ms

    def record_failure(self, error: str) -> None:
        self.total_requests += 1
        self.failed_extractions += 1
        self.last_error = error
        self.last_error_time = time.time()

    def record_self_correction(self) -> None:
        self.self_corrections += 1

    def get_avg_latency(self) -> float:
        return self.total_latency_ms / self.total_requests if self.total_requests > 0 else 0.0


# =============================================================================
# AI Service Class
# =============================================================================

class AIService:
    """Async Groq AI service with structured extraction and self-correction."""

    def __init__(self, settings: Optional[Any] = None) -> None:
        self._settings = settings or get_settings()
        self._client: Optional[AsyncGroq] = None
        self._metrics = AIServiceMetrics()
        self._initialized = False
        self._json_mode_supported = True

    @property
    def is_configured(self) -> bool:
        """True when a usable Groq API key is present."""
        return bool(getattr(self._settings, "ai_configured", bool(self._settings.groq_api_key)))

    async def initialize(self) -> None:
        """Initialize the async Groq client with connection pooling."""
        if self._initialized:
            return
        if not self.is_configured:
            logger.warning("GROQ_API_KEY not configured; AI service disabled")
            return

        # AsyncGroq appends /openai/v1/* to base_url; strip it if configured in OpenAI-compat form.
        base_url = (self._settings.groq_api_base or "https://api.groq.com").rstrip("/")
        if base_url.endswith("/openai/v1"):
            base_url = base_url[: -len("/openai/v1")]

        self._client = AsyncGroq(
            api_key=self._settings.groq_api_key,
            base_url=base_url,
            timeout=self._settings.groq_llm_timeout,
            max_retries=self._settings.groq_max_retries,
        )
        self._initialized = True
        logger.info("AI Service initialized", extra={"model": self._settings.groq_llm_model})

    async def close(self) -> None:
        """Close the Groq client connection."""
        if self._client:
            await self._client.close()
            self._client = None
            self._initialized = False
            logger.info("AI Service closed")

    @asynccontextmanager
    async def lifespan(self) -> AsyncGenerator[None, None]:
        """Context manager for service lifecycle."""
        await self.initialize()
        try:
            yield
        finally:
            await self.close()

    @property
    def metrics(self) -> AIServiceMetrics:
        return self._metrics

    # -------------------------------------------------------------------------
    # Core Extraction Methods
    # -------------------------------------------------------------------------

    async def extract_clinical_entities(
        self,
        transcript: str,
        patient_context: Optional[dict[str, Any]] = None,
        enable_self_correction: Optional[bool] = None,
    ) -> LLMExtractionResponse:
        """
        Extract structured clinical entities from physician dictation transcript.
        
        Args:
            transcript: Raw physician dictation text
            patient_context: Optional known patient demographics for context
            enable_self_correction: Override settings for self-correction
            
        Returns:
            LLMExtractionResponse with validated extraction and confidence
            
        Raises:
            AIServiceError: On extraction failure after retries
        """
        start_time = time.perf_counter()
        llm_start = 0.0
        validation_start = 0.0

        if not self._initialized:
            await self.initialize()
        if self._client is None:
            raise AIServiceError("AI service not configured: set GROQ_API_KEY")

        use_self_correction = (
            enable_self_correction 
            if enable_self_correction is not None 
            else self._settings.fhir_self_correction_enabled
        )

        # Build context-aware prompt
        system_prompt = self._build_system_prompt(patient_context)
        user_prompt = self._build_user_prompt(transcript)

        last_error: Optional[Exception] = None
        last_invalid_json: Optional[str] = None
        attempts = 0
        max_attempts = 1 + (self._settings.fhir_self_correction_max_attempts if use_self_correction else 0)

        while attempts < max_attempts:
            attempts += 1
            llm_start = time.perf_counter()

            try:
                # Call Groq with structured JSON output
                response = await self._chat_completion(system_prompt, user_prompt)

                llm_latency = (time.perf_counter() - llm_start) * 1000
                raw_content = response.choices[0].message.content

                if not raw_content:
                    raise AIServiceError("Empty response from Groq LLM")

                # Parse and validate
                validation_start = time.perf_counter()
                extraction = self._parse_and_validate_extraction(raw_content)
                validation_latency = (time.perf_counter() - validation_start) * 1000

                # Build response
                confidence = self._calculate_confidence(extraction, transcript)
                total_latency = (time.perf_counter() - start_time) * 1000

                self._metrics.record_success(total_latency, llm_latency, validation_latency)

                return LLMExtractionResponse(
                    extraction=extraction,
                    confidence=FHIRDecimal(str(confidence)),
                    warnings=self._generate_warnings(extraction, transcript),
                    raw_text=FHIRString(transcript[:10000]) if transcript else None,
                )

            except ValidationError as ve:
                validation_latency = (time.perf_counter() - validation_start) * 1000
                last_error = ve
                last_invalid_json = raw_content if 'raw_content' in locals() else None
                
                logger.warning(
                    "LLM extraction validation failed",
                    extra={
                        "attempt": attempts,
                        "max_attempts": max_attempts,
                        "errors": ve.errors(),
                    }
                )

                if attempts < max_attempts and use_self_correction:
                    # Self-correction attempt
                    self._metrics.record_self_correction()
                    system_prompt = (
                        self._build_system_prompt(patient_context)
                        + "\n\n"
                        + self._build_self_correction_prompt(ve, last_invalid_json)
                    )
                    continue
                
                break

            except Exception as e:
                llm_latency = (time.perf_counter() - llm_start) * 1000 if llm_start else 0
                last_error = e
                logger.error(
                    "Groq LLM call failed",
                    extra={"attempt": attempts, "error": str(e), "latency_ms": llm_latency}
                )
                if attempts < max_attempts:
                    await asyncio.sleep(self._calculate_backoff(attempts))
                    continue
                break

        # All attempts failed
        total_latency = (time.perf_counter() - start_time) * 1000
        self._metrics.record_failure(str(last_error))
        
        # Return fallback draft extraction
        return self._create_fallback_extraction(transcript, str(last_error))

    async def _chat_completion(self, system_prompt: str, user_prompt: str) -> Any:
        """Call Groq chat completions in JSON mode; fall back to plain text if rejected."""
        kwargs: dict[str, Any] = dict(
            model=self._settings.groq_llm_model,
            messages=[
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": user_prompt},
            ],
            temperature=self._settings.groq_temperature,
            max_tokens=self._settings.groq_max_tokens,
            top_p=self._settings.groq_top_p,
        )
        if self._json_mode_supported:
            try:
                return await self._client.chat.completions.create(
                    response_format={"type": "json_object"}, **kwargs
                )
            except Exception as e:  # noqa: BLE001
                msg = str(e).lower()
                status = getattr(e, "status_code", None)
                if status == 400 or "response_format" in msg or "json" in msg:
                    logger.warning(
                        "Model rejected json_object response_format; falling back to plain text: %s", e
                    )
                    self._json_mode_supported = False
                else:
                    raise
        return await self._client.chat.completions.create(**kwargs)

    async def transcribe_audio(
        self,
        audio_bytes: bytes,
        filename: str = "dictation.wav",
        language: str = "en",
    ) -> str:
        """
        Transcribe audio using Groq Whisper model.
        
        Args:
            audio_bytes: Raw audio file bytes
            filename: Original filename (for format detection)
            language: Language code (default: en)
            
        Returns:
            Transcribed text
            
        Raises:
            AIServiceError: On transcription failure
        """
        if not self._initialized:
            await self.initialize()
        if self._client is None:
            raise AIServiceError("AI service not configured: set GROQ_API_KEY")

        start_time = time.perf_counter()
        
        try:
            # Create file-like object for Groq
            import io
            audio_file = io.BytesIO(audio_bytes)
            audio_file.name = filename

            response = await self._client.audio.transcriptions.create(
                file=(filename, audio_file, self._get_mime_type(filename)),
                model=self._settings.groq_whisper_model,
                language=language,
                prompt=WHISPER_TRANSCRIPTION_PROMPT,
                response_format="text",
                temperature=0.0,
            )

            text = response if isinstance(response, str) else getattr(response, "text", str(response))
            latency = (time.perf_counter() - start_time) * 1000
            logger.info("Audio transcription completed", extra={"latency_ms": latency, "chars": len(text)})

            return text.strip()

        except Exception as e:
            latency = (time.perf_counter() - start_time) * 1000
            logger.error("Audio transcription failed", extra={"latency_ms": latency, "error": str(e)})
            raise AIServiceError(f"Transcription failed: {e}") from e

    # -------------------------------------------------------------------------
    # Internal Methods
    # -------------------------------------------------------------------------

    def _build_system_prompt(self, patient_context: Optional[dict[str, Any]]) -> str:
        """Build system prompt with optional patient context."""
        prompt = SYSTEM_PROMPT_CLINICAL_EXTRACTION_V2
        
        if patient_context:
            ctx = json.dumps(patient_context, default=str)
            prompt += f"\n\nKNOWN PATIENT CONTEXT (for reference only - do not hallucinate):\n{ctx}"
            
        return prompt

    def _build_user_prompt(self, transcript: str) -> str:
        """Build user prompt with transcript."""
        return f"PHYSICIAN DICTATION:\n{transcript}\n\nExtract structured clinical data per schema."

    def _build_self_correction_prompt(self, error: ValidationError, invalid_json: Optional[str]) -> str:
        """Build self-correction prompt with validation errors."""
        error_details = json.dumps(error.errors(), indent=2)
        context = f"VALIDATION ERRORS:\n{error_details}\n"
        
        if invalid_json:
            context += f"\nYOUR PREVIOUS INVALID OUTPUT:\n{invalid_json[:5000]}\n"
            
        return SYSTEM_PROMPT_SELF_CORRECTION + "\n" + context

    def _parse_and_validate_extraction(self, raw_json: str) -> ClinicalExtraction:
        """Parse JSON and validate against ClinicalExtraction schema."""
        # Clean potential markdown code fences
        cleaned = raw_json.strip()
        if cleaned.startswith("```json"):
            cleaned = cleaned[7:]
        if cleaned.startswith("```"):
            cleaned = cleaned[3:]
        if cleaned.endswith("```"):
            cleaned = cleaned[:-3]
        cleaned = cleaned.strip()

        try:
            data = json.loads(cleaned)
        except json.JSONDecodeError:
            start, end = cleaned.find("{"), cleaned.rfind("}")
            if start == -1 or end <= start:
                raise
            data = json.loads(cleaned[start : end + 1])
        return ClinicalExtraction.model_validate(data)

    def _calculate_confidence(self, extraction: ClinicalExtraction, transcript: str) -> float:
        """Calculate extraction confidence based on completeness and transcript length."""
        confidence = 0.5  # Base
        
        # Completeness factors
        if extraction.patient and extraction.patient.name:
            confidence += 0.1
        if extraction.medications:
            confidence += 0.2
            # Bonus for complete medication details
            complete_meds = sum(
                1 for m in extraction.medications 
                if m.dosage_value and m.frequency_code and m.route
            )
            confidence += min(0.15, complete_meds * 0.05)
        if extraction.symptoms:
            confidence += 0.1
        if extraction.vitals and any(v is not None for v in extraction.vitals.model_dump().values()):
            confidence += 0.05
            
        # Transcript length factor (longer = more context)
        if len(transcript) > 500:
            confidence += 0.05
            
        return min(1.0, max(0.0, confidence))

    def _generate_warnings(self, extraction: ClinicalExtraction, transcript: str) -> list[FHIRString]:
        """Generate validation warnings."""
        warnings = []
        
        if not extraction.patient or not extraction.patient.name:
            warnings.append(FHIRString("Patient name not found in dictation"))
            
        if not extraction.medications:
            warnings.append(FHIRString("No medications extracted - verify dictation includes prescriptions"))
        else:
            for i, med in enumerate(extraction.medications):
                if not med.dosage_value:
                    warnings.append(FHIRString(f"Medication {i+1} ({med.medication_name}): Missing dosage"))
                if not med.frequency_code and not med.frequency_text:
                    warnings.append(FHIRString(f"Medication {i+1} ({med.medication_name}): Missing frequency"))
                if not med.route and not med.route_text:
                    warnings.append(FHIRString(f"Medication {i+1} ({med.medication_name}): Missing route"))
                    
        if len(transcript) < 100:
            warnings.append(FHIRString("Short dictation - may be incomplete"))
            
        return warnings

    def _create_fallback_extraction(self, transcript: str, error: str) -> LLMExtractionResponse:
        """Create a minimal fallback extraction when all attempts fail."""
        logger.warning("Using fallback extraction", extra={"error": error})
        
        return LLMExtractionResponse(
            extraction=ClinicalExtraction(
                clinical_notes=FHIRString(f"EXTRACTION FAILED - MANUAL REVIEW REQUIRED. Error: {error}. Transcript: {transcript[:500]}"),
            ),
            confidence=FHIRDecimal("0.0"),
            warnings=[FHIRString(f"Auto-extraction failed: {error}")],
            raw_text=FHIRString(transcript[:10000]) if transcript else None,
        )

    def _calculate_backoff(self, attempt: int) -> float:
        """Calculate exponential backoff with jitter."""
        import random
        base = self._settings.groq_retry_base_delay
        max_delay = self._settings.groq_retry_max_delay
        delay = min(base * (2 ** (attempt - 1)), max_delay)
        jitter = random.uniform(0, delay * 0.1)
        return delay + jitter

    def _get_mime_type(self, filename: str) -> str:
        """Get MIME type from filename."""
        ext = filename.lower().split(".")[-1]
        mime_map = {
            "wav": "audio/wav",
            "mp3": "audio/mpeg",
            "m4a": "audio/mp4",
            "flac": "audio/flac",
            "ogg": "audio/ogg",
            "webm": "audio/webm",
            "mp4": "audio/mp4",
            "mpeg": "audio/mpeg",
            "mpga": "audio/mpeg",
            "oga": "audio/ogg",
        }
        return mime_map.get(ext, "audio/wav")


# =============================================================================
# Exceptions
# =============================================================================

class AIServiceError(Exception):
    """Base exception for AI service errors."""
    pass


class TranscriptionError(AIServiceError):
    """Transcription-specific error."""
    pass


class ExtractionError(AIServiceError):
    """Extraction-specific error."""
    pass


class ExtractionValidationError(AIServiceError):
    """Schema validation error with details (distinct from pydantic.ValidationError)."""
    def __init__(self, message: str, errors: list[dict]) -> None:
        super().__init__(message)
        self.errors = errors


# =============================================================================
# Dependency Injection
# =============================================================================

_ai_service_instance: Optional[AIService] = None


async def get_ai_service() -> AIService:
    """FastAPI dependency for AI service."""
    global _ai_service_instance
    if _ai_service_instance is None:
        _ai_service_instance = AIService()
        await _ai_service_instance.initialize()
    return _ai_service_instance


async def close_ai_service() -> None:
    """Close AI service on shutdown."""
    global _ai_service_instance
    if _ai_service_instance:
        await _ai_service_instance.close()
        _ai_service_instance = None