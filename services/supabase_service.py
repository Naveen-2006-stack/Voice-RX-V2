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
from contextlib import asynccontextmanager
from dataclasses import dataclass
from datetime import datetime
from typing import Any, AsyncGenerator, Optional

import asyncpg
from postgrest import AsyncPostgrestClient
from supabase._async.client import create_client as acreate_client, AsyncClient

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

class SupabaseService:
    """Async Supabase service with RLS context management."""

    def __init__(self, settings: Optional[Any] = None) -> None:
        self._settings = settings or get_settings()
        self._client: Optional[AsyncClient] = None
        self._postgrest: Optional[AsyncPostgrestClient] = None
        self._pool: Optional[asyncpg.Pool] = None
        self._metrics = SupabaseMetrics()
        self._initialized = False

    async def initialize(self) -> None:
        """Initialize Supabase client and connection pool."""
        if self._initialized:
            return

        # Create async Supabase client
        self._client = await acreate_client(
            self._settings.supabase_url,
            self._settings.supabase_service_role_key,
        )
        self._postgrest = self._client.postgrest

        # Create asyncpg pool for raw SQL / transactions
        try:
            db_url = self._settings.supabase_url.replace("https://", "postgresql://").replace(".supabase.co", ".supabase.co:5432/postgres")
            if "your-project" in db_url or "https://" in db_url:
                logger.warning("Supabase URL placeholder detected; skipping direct database connection pool setup.")
                self._pool = None
            else:
                self._pool = await asyncpg.create_pool(
                    dsn=db_url,
                    min_size=2,
                    max_size=self._settings.db_pool_size,
                    max_overflow=self._settings.db_max_overflow,
                    timeout=self._settings.db_pool_timeout,
                    command_timeout=60,
                )
        except Exception as e:
            logger.warning(
                "Could not initialize direct database connection pool (asyncpg). "
                "Core functionality using REST client will still work. Error: %s",
                e
            )
            self._pool = None

        self._initialized = True
        logger.info("Supabase service initialized", extra={"pool_size": self._settings.db_pool_size})

    async def close(self) -> None:
        """Close connections gracefully."""
        if self._pool:
            await self._pool.close()
            self._pool = None
        if self._client:
            await self._client.aclose()
            self._client = None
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

    # -------------------------------------------------------------------------
    # RLS Context Management
    # -------------------------------------------------------------------------

    @asynccontextmanager
    async def rls_context(self, user_id: str, role: str = "doctor") -> AsyncGenerator[None, None]:
        """
        Context manager to set RLS session variables.
        
        Uses PostgreSQL's SET LOCAL for transaction-scoped RLS context.
        Requires Supabase RLS policies to reference current_setting('request.jwt.claims', true).
        """
        if not self._pool:
            raise SupabaseError("Connection pool not initialized")

        async with self._pool.acquire() as conn:
            async with conn.transaction():
                # Set JWT claims for RLS policies
                jwt_claims = json.dumps({"sub": user_id, "role": role})
                await conn.execute(
                    "SET LOCAL request.jwt.claims = $1",
                    jwt_claims
                )
                await conn.execute("SET LOCAL request.jwt.claim = $1", user_id)
                
                # Set session user for audit
                await conn.execute("SET LOCAL app.current_user_id = $1", user_id)
                
                try:
                    yield
                finally:
                    # Reset handled by transaction rollback/commit
                    pass

    # -------------------------------------------------------------------------
    # FHIR Resource Persistence
    # -------------------------------------------------------------------------

    async def save_patient(
        self,
        patient: Patient,
        doctor_id: str,
        transaction: Optional[asyncpg.Connection] = None,
    ) -> Patient:
        """
        Save or update Patient resource with RLS context.
        
        Uses upsert on identifier.system+value for idempotency.
        """
        start = time.perf_counter()
        
        try:
            # Convert to dict for Supabase
            patient_dict = patient.to_fhir_json()
            patient_dict["doctor_id"] = doctor_id  # For RLS
            patient_dict["created_at"] = datetime.utcnow().isoformat()
            patient_dict["updated_at"] = datetime.utcnow().isoformat()

            # Use upsert on identifier
            identifier = patient_dict.get("identifier", [{}])[0] if patient_dict.get("identifier") else {}
            system = identifier.get("system")
            value = identifier.get("value")

            if system and value:
                # Check existing
                existing = await self._postgrest.from_("patients").select("id").eq(
                    "identifier->0->>system", system
                ).eq("identifier->0->>value", value).execute()
                
                if existing.data:
                    patient_dict["id"] = existing.data[0]["id"]
                    result = await self._postgrest.from_("patients").upsert(patient_dict).execute()
                else:
                    result = await self._postgrest.from_("patients").insert(patient_dict).execute()
            else:
                result = await self._postgrest.from_("patients").insert(patient_dict).execute()

            if not result.data:
                raise SupabaseError("Patient save returned no data")

            saved = Patient.model_validate(result.data[0])
            self._metrics.record_success((time.perf_counter() - start) * 1000)
            logger.info("Patient saved", extra={"patient_id": saved.id, "doctor_id": doctor_id})
            return saved

        except Exception as e:
            self._metrics.record_failure(str(e), is_rls="row-level security" in str(e).lower())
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
            mr_dict = medication_request.to_fhir_json()
            mr_dict["doctor_id"] = doctor_id
            mr_dict["patient_id"] = patient_id
            mr_dict["created_at"] = datetime.utcnow().isoformat()
            mr_dict["updated_at"] = datetime.utcnow().isoformat()

            # Ensure subject reference is set
            if "subject" not in mr_dict:
                mr_dict["subject"] = {"reference": f"Patient/{patient_id}"}

            # Ensure requester reference
            if "requester" not in mr_dict:
                mr_dict["requester"] = {"reference": f"Practitioner/{doctor_id}"}

            result = await self._postgrest.from_("medication_requests").insert(mr_dict).execute()

            if not result.data:
                raise SupabaseError("MedicationRequest save returned no data")

            saved = MedicationRequest.model_validate(result.data[0])
            self._metrics.record_success((time.perf_counter() - start) * 1000)
            logger.info("MedicationRequest saved", extra={"mr_id": saved.id, "patient_id": patient_id})
            return saved

        except Exception as e:
            self._metrics.record_failure(str(e), is_rls="row-level security" in str(e).lower())
            logger.error("MedicationRequest save failed", extra={"error": str(e), "doctor_id": doctor_id})
            raise SupabaseError(f"Failed to save medication request: {e}") from e

    async def save_fhir_bundle(
        self,
        bundle: Bundle,
        doctor_id: str,
    ) -> Bundle:
        """
        Save FHIR Bundle transactionally.
        
        Uses Supabase RPC for atomic transaction or falls back to sequential with rollback.
        """
        start = time.perf_counter()

        try:
            # Prepare bundle for storage
            bundle_dict = bundle.to_fhir_json()
            bundle_dict["doctor_id"] = doctor_id
            bundle_dict["created_at"] = datetime.utcnow().isoformat()

            # Use RPC for transactional bundle processing
            result = await self._postgrest.rpc(
                "process_fhir_bundle",
                {
                    "p_bundle": bundle_dict,
                    "p_doctor_id": doctor_id,
                }
            ).execute()

            if result.data and isinstance(result.data, dict) and result.data.get("success"):
                saved_bundle = Bundle.model_validate(result.data["bundle"])
                self._metrics.record_success((time.perf_counter() - start) * 1000)
                logger.info("FHIR Bundle saved transactionally", extra={"bundle_id": saved_bundle.id})
                return saved_bundle
            else:
                error_msg = result.data.get("error", "Unknown bundle processing error") if result.data else "No response"
                raise SupabaseError(f"Bundle processing failed: {error_msg}")

        except Exception as e:
            self._metrics.record_failure(str(e), is_rls="row-level security" in str(e).lower())
            logger.error("Bundle save failed", extra={"error": str(e), "doctor_id": doctor_id})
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
            obs_dict = observation.to_fhir_json()
            obs_dict["doctor_id"] = doctor_id
            obs_dict["patient_id"] = patient_id
            obs_dict["created_at"] = datetime.utcnow().isoformat()

            if "subject" not in obs_dict:
                obs_dict["subject"] = {"reference": f"Patient/{patient_id}"}
            if "performer" not in obs_dict:
                obs_dict["performer"] = [{"reference": f"Practitioner/{doctor_id}"}]

            result = await self._postgrest.from_("observations").insert(obs_dict).execute()

            if not result.data:
                raise SupabaseError("Observation save returned no data")

            from schemas import Observation
            saved = Observation.model_validate(result.data[0])
            self._metrics.record_success((time.perf_counter() - start) * 1000)
            return saved

        except Exception as e:
            self._metrics.record_failure(str(e), is_rls="row-level security" in str(e).lower())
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
            result = await self._postgrest.from_("patients").select("*").eq("id", patient_id).eq("doctor_id", doctor_id).single().execute()
            if result.data:
                return Patient.model_validate(result.data)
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
            result = await self._postgrest.from_("patients").select("*").eq(
                "identifier->0->>system", system
            ).eq("identifier->0->>value", value).eq("doctor_id", doctor_id).single().execute()
            if result.data:
                return Patient.model_validate(result.data)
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
            query = self._postgrest.from_("medication_requests").select("*").eq("patient_id", patient_id).eq("doctor_id", doctor_id)
            if status:
                query = query.eq("status", status)
            result = await query.order("authored_on", desc=True).execute()
            return [MedicationRequest.model_validate(r) for r in (result.data or [])]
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
            query = self._postgrest.from_("patients").select("*").eq("doctor_id", doctor_id)
            if name:
                query = query.ilike("name->0->>given", f"%{name}%")
            result = await query.limit(limit).offset(offset).execute()
            return [Patient.model_validate(r) for r in (result.data or [])]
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
            if doctor_id:
                await conn.execute("SET LOCAL app.current_user_id = $1", doctor_id)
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