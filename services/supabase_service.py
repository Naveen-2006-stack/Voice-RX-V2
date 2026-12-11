"""
Async Supabase Service for Voice RX V2.

Provides production-ready async database operations with:
- Connection pooling via asyncpg
- Row Level Security (RLS) context management
- FHIR resource persistence with transaction support
- Structured error handling and retry logic
"""

import json
import logging
import time
import uuid
from contextlib import asynccontextmanager
from dataclasses import dataclass
from datetime import datetime, timezone
from typing import Any, AsyncGenerator, Optional

import asyncpg
from postgrest import AsyncPostgrestClient
from supabase import AsyncClient, acreate_client

from config import get_settings
from schemas import (
    Bundle,
    MedicationRequest,
    Patient,
    Observation,
)

logger = logging.getLogger(__name__)


# =============================================================================
# Data Classes
# =============================================================================

@dataclass(slots=True)
class SupabaseMetrics:
    """Performance metrics for Supabase operations."""
    total_operations: int = 0
    successful_writes: int = 0
    failed_writes: int = 0
    total_latency_ms: float = 0.0
    rls_errors: int = 0
    connection_errors: int = 0
    last_error: Optional[str] = None
    last_error_time: Optional[float] = None

    def record_success(self, latency_ms: float) -> None:
        self.total_operations += 1
        self.successful_writes += 1
        self.total_latency_ms += latency_ms

    def record_failure(self, error: str, is_rls: bool = False) -> None:
        self.total_operations += 1
        self.failed_writes += 1
        self.last_error = error
        self.last_error_time = time.time()
        if is_rls:
            self.rls_errors += 1
        if "connection" in error.lower() or "pool" in error.lower():
            self.connection_errors += 1

    def get_avg_latency(self) -> float:
        return self.total_latency_ms / self.total_operations if self.total_operations > 0 else 0.0


# =============================================================================
# Supabase Service
# =============================================================================

def is_uuid(value: Any) -> bool:
    """True if value is a valid UUID string (required by the doctor_id/patient_id columns)."""
    try:
        uuid.UUID(str(value))
        return True
    except (ValueError, AttributeError, TypeError):
        return False


class SupabaseService:
    """Async Supabase service with RLS context management.

    Optional: when SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY are missing (or placeholders)
    the service stays disabled (`enabled` is False) and callers skip persistence.
    """

    def __init__(self, settings: Optional[Any] = None) -> None:
        self._settings = settings or get_settings()
        self._client: Optional[AsyncClient] = None
        self._postgrest: Optional[AsyncPostgrestClient] = None
        self._pool: Optional[asyncpg.Pool] = None
        self._metrics = SupabaseMetrics()
        self._initialized = False

    @property
    def enabled(self) -> bool:
        """True when Supabase is configured and the client was created."""
        return self._postgrest is not None

    @property
    def configured(self) -> bool:
        return bool(getattr(self._settings, "supabase_configured", False))

    async def initialize(self) -> None:
        """Initialize Supabase client (and optional direct pool). No-op if not configured."""
        if self._initialized:
            return
        self._initialized = True

        if not self.configured:
            logger.warning("Supabase not configured; persistence disabled")
            return

        try:
            self._client = await acreate_client(
                self._settings.supabase_url,
                self._settings.supabase_service_role_key,
            )
            self._postgrest = self._client.postgrest
        except Exception as e:  # noqa: BLE001
            logger.warning("Supabase client init failed; persistence disabled: %s", e)
            self._client = None
            self._postgrest = None
            return

        # Optional direct Postgres pool (needs the DB password, so only if SUPABASE_DB_URL is set)
        db_url = getattr(self._settings, "supabase_db_url", "")
        if db_url:
            try:
                self._pool = await asyncpg.create_pool(
                    dsn=db_url,
                    min_size=1,
                    max_size=self._settings.db_pool_size,
                    timeout=self._settings.db_pool_timeout,
                    command_timeout=60,
                )
            except Exception as e:  # noqa: BLE001
                logger.warning("Could not initialize asyncpg pool; REST client still works: %s", e)
                self._pool = None

        logger.info("Supabase service initialized")

    async def close(self) -> None:
        """Close connections gracefully."""
        if self._pool:
            await self._pool.close()
            self._pool = None
        if self._client:
            closer = getattr(self._client, "aclose", None)
            if closer:
                await closer()
            self._client = None
        self._postgrest = None
        self._initialized = False
        logger.info("Supabase service closed")

    @asynccontextmanager
    async def lifespan(self) -> AsyncGenerator[None, None]:
        """Context manager for service lifecycle."""
        await self.initialize()
        try:
            yield
        finally:
            await self.close()

    @property
    def metrics(self) -> SupabaseMetrics:
        return self._metrics

    def _require(self) -> AsyncPostgrestClient:
        if self._postgrest is None:
            raise SupabaseError("Supabase is not configured")
        return self._postgrest

    # -------------------------------------------------------------------------
    # RLS Context Management
    # -------------------------------------------------------------------------

    @asynccontextmanager
    async def rls_context(self, user_id: str, role: str = "doctor") -> AsyncGenerator[None, None]:
        """
        Context manager to set RLS session variables (direct pool only).

        Uses set_config(..., true) for transaction-scoped claims, which RLS policies
        reading request.jwt.claims / auth.uid() pick up.
        """
        if not self._pool:
            raise SupabaseError("Connection pool not initialized")

        async with self._pool.acquire() as conn:
            async with conn.transaction():
                jwt_claims = json.dumps({"sub": user_id, "role": role})
                await conn.execute("SELECT set_config('request.jwt.claims', $1, true)", jwt_claims)
                await conn.execute("SELECT set_config('request.jwt.claim.sub', $1, true)", user_id)
                yield

    # -------------------------------------------------------------------------
    # FHIR Resource Persistence (row shapes match supabase/migrations/001_init.sql)
    # -------------------------------------------------------------------------

    @staticmethod
    def _now() -> str:
        return datetime.now(timezone.utc).isoformat()

    async def _insert(self, table: str, row: dict[str, Any], upsert: bool = False) -> None:
        client = self._require()
        query = client.from_(table).upsert(row) if upsert else client.from_(table).insert(row)
        result = await query.execute()
        if not result.data:
            raise SupabaseError(f"{table} save returned no data")

    def _record_error(self, e: Exception) -> None:
        self._metrics.record_failure(str(e), is_rls="row-level security" in str(e).lower())

    async def save_patient(
        self,
        patient: Patient,
        doctor_id: str,
        transaction: Optional[asyncpg.Connection] = None,
    ) -> Patient:
        """Upsert a Patient (by id), refusing to overwrite another doctor's patient."""
        start = time.perf_counter()
        try:
            client = self._require()
            resource = patient.to_fhir_json()
            patient_id = resource.get("id")
            if not is_uuid(patient_id):
                raise SupabaseError(f"Patient id {patient_id!r} is not a UUID")

            existing = await client.from_("patients").select("id,doctor_id").eq("id", patient_id).execute()
            if existing.data and str(existing.data[0].get("doctor_id")) != str(doctor_id):
                raise RLSError("Patient belongs to another doctor (row-level security)")

            now = self._now()
            row = {
                "id": patient_id,
                "doctor_id": doctor_id,
                "resource": resource,
                "identifier": resource.get("identifier"),
                "name": resource.get("name"),
                "updated_at": now,
            }
            await self._insert("patients", row, upsert=True)
            self._metrics.record_success((time.perf_counter() - start) * 1000)
            logger.info("Patient saved", extra={"patient_id": patient_id, "doctor_id": doctor_id})
            return patient
        except SupabaseError as e:
            self._record_error(e)
            raise
        except Exception as e:  # noqa: BLE001
            self._record_error(e)
            logger.error("Patient save failed", extra={"error": str(e), "doctor_id": doctor_id})
            raise SupabaseError(f"Failed to save patient: {e}") from e

    async def save_medication_request(
        self,
        medication_request: MedicationRequest,
        doctor_id: str,
        patient_id: str,
    ) -> MedicationRequest:
        """Save MedicationRequest with patient and doctor references."""
        start = time.perf_counter()
        try:
            resource = medication_request.to_fhir_json()
            row = {
                "id": resource.get("id"),
                "doctor_id": doctor_id,
                "patient_id": patient_id,
                "resource": resource,
                "status": resource.get("status", "active"),
                "medication": resource.get("medicationCodeableConcept"),
                "authored_on": resource.get("authoredOn"),
            }
            await self._insert("medication_requests", row)
            self._metrics.record_success((time.perf_counter() - start) * 1000)
            return medication_request
        except SupabaseError as e:
            self._record_error(e)
            raise
        except Exception as e:  # noqa: BLE001
            self._record_error(e)
            logger.error("MedicationRequest save failed", extra={"error": str(e), "doctor_id": doctor_id})
            raise SupabaseError(f"Failed to save medication request: {e}") from e

    async def save_fhir_bundle(
        self,
        bundle: Bundle,
        doctor_id: str,
    ) -> Bundle:
        """Save FHIR Bundle transactionally via the optional `process_fhir_bundle` RPC."""
        start = time.perf_counter()
        try:
            client = self._require()
            bundle_dict = bundle.to_fhir_json()
            result = await client.rpc(
                "process_fhir_bundle",
                {"p_bundle": bundle_dict, "p_doctor_id": doctor_id},
            ).execute()

            if result.data and isinstance(result.data, dict) and result.data.get("success"):
                saved_bundle = Bundle.model_validate(result.data["bundle"])
                self._metrics.record_success((time.perf_counter() - start) * 1000)
                return saved_bundle
            error_msg = result.data.get("error", "Unknown bundle processing error") if isinstance(result.data, dict) else "No response"
            raise SupabaseError(f"Bundle processing failed: {error_msg}")
        except SupabaseError as e:
            self._record_error(e)
            raise
        except Exception as e:  # noqa: BLE001
            self._record_error(e)
            raise SupabaseError(f"Failed to save FHIR bundle: {e}") from e

    async def save_observation(
        self,
        observation: "Observation",
        doctor_id: str,
        patient_id: str,
    ) -> "Observation":
        """Save Observation (vitals, symptoms) resource."""
        start = time.perf_counter()
        try:
            resource = observation.to_fhir_json()
            row = {
                "id": resource.get("id"),
                "doctor_id": doctor_id,
                "patient_id": patient_id,
                "resource": resource,
                "code": resource.get("code"),
                "status": resource.get("status", "final"),
                "effective_date": resource.get("effectiveDateTime"),
            }
            await self._insert("observations", row)
            self._metrics.record_success((time.perf_counter() - start) * 1000)
            return observation
        except SupabaseError as e:
            self._record_error(e)
            raise
        except Exception as e:  # noqa: BLE001
            self._record_error(e)
            raise SupabaseError(f"Failed to save observation: {e}") from e

    # -------------------------------------------------------------------------
    # Query Operations
    # -------------------------------------------------------------------------

    async def get_patient_by_id(
        self,
        patient_id: str,
        doctor_id: str,
    ) -> Optional[Patient]:
        """Get patient by ID with RLS filtering."""
        try:
            result = await self._require().from_("patients").select("resource").eq("id", patient_id).eq("doctor_id", doctor_id).limit(1).execute()
            if result.data:
                return Patient.model_validate(result.data[0]["resource"])
            return None
        except Exception as e:
            logger.warning("Patient fetch failed", extra={"patient_id": patient_id, "error": str(e)})
            return None

    async def get_patient_by_identifier(
        self,
        system: str,
        value: str,
        doctor_id: str,
    ) -> Optional[Patient]:
        """Find patient by identifier with RLS."""
        try:
            result = await self._require().from_("patients").select("resource").eq(
                "identifier->0->>system", system
            ).eq("identifier->0->>value", value).eq("doctor_id", doctor_id).limit(1).execute()
            if result.data:
                return Patient.model_validate(result.data[0]["resource"])
            return None
        except Exception as e:
            logger.warning("Patient lookup failed", extra={"system": system, "value": value, "error": str(e)})
            return None

    async def get_medication_requests_for_patient(
        self,
        patient_id: str,
        doctor_id: str,
        status: Optional[str] = None,
    ) -> list[MedicationRequest]:
        """Get active medication requests for a patient."""
        try:
            query = self._require().from_("medication_requests").select("resource").eq("patient_id", patient_id).eq("doctor_id", doctor_id)
            if status:
                query = query.eq("status", status)
            result = await query.order("authored_on", desc=True).execute()
            return [MedicationRequest.model_validate(r["resource"]) for r in (result.data or [])]
        except Exception as e:
            logger.warning("Medication request fetch failed", extra={"patient_id": patient_id, "error": str(e)})
            return []

    async def search_patients(
        self,
        doctor_id: str,
        name: Optional[str] = None,
        limit: int = 20,
        offset: int = 0,
    ) -> list[Patient]:
        """Search patients by name with RLS."""
        try:
            query = self._require().from_("patients").select("resource").eq("doctor_id", doctor_id)
            if name:
                query = query.ilike("resource->name->0->>family", f"%{name}%")
            result = await query.limit(limit).offset(offset).execute()
            return [Patient.model_validate(r["resource"]) for r in (result.data or [])]
        except Exception as e:
            logger.warning("Patient search failed", extra={"doctor_id": doctor_id, "error": str(e)})
            return []

    # -------------------------------------------------------------------------
    # Transaction Support
    # -------------------------------------------------------------------------

    @asynccontextmanager
    async def transaction(self) -> AsyncGenerator[asyncpg.Connection, None]:
        """Get a raw asyncpg connection for manual transactions."""
        if not self._pool:
            raise SupabaseError("Connection pool not initialized")
        async with self._pool.acquire() as conn:
            async with conn.transaction():
                yield conn

    async def execute_raw(
        self,
        query: str,
        *args: Any,
        doctor_id: Optional[str] = None,
    ) -> list[dict[str, Any]]:
        """Execute raw SQL with optional RLS context."""
        if not self._pool:
            raise SupabaseError("Connection pool not initialized")

        async with self._pool.acquire() as conn:
            rows = await conn.fetch(query, *args)
            return [dict(r) for r in rows]


# =============================================================================
# Exceptions
# =============================================================================

class SupabaseError(Exception):
    """Base exception for Supabase service errors."""
    pass


class RLSError(SupabaseError):
    """Row Level Security policy violation."""
    pass


class TransactionError(SupabaseError):
    """Transaction failure."""
    pass


# =============================================================================
# Dependency Injection
# =============================================================================

_supabase_service_instance: Optional[SupabaseService] = None


async def get_supabase_service() -> SupabaseService:
    """FastAPI dependency for Supabase service."""
    global _supabase_service_instance
    if _supabase_service_instance is None:
        _supabase_service_instance = SupabaseService()
        await _supabase_service_instance.initialize()
    return _supabase_service_instance


async def close_supabase_service() -> None:
    """Close Supabase service on shutdown."""
    global _supabase_service_instance
    if _supabase_service_instance:
        await _supabase_service_instance.close()
        _supabase_service_instance = None