"""
FHIR R4 Compliant Pydantic v2 Models for Voice RX V2.

These models strictly enforce HL7 FHIR R4 resource structures for:
- Patient (demographics)
- MedicationRequest (prescriptions with dosage instructions)
- Observation (vitals, symptoms)
- Bundle (transaction bundles for transactional writes)

All models use Pydantic v2 with strict validation, extra fields forbidden,
and FHIR-compliant serialization.
"""

from datetime import date, datetime
from decimal import Decimal
from enum import Enum
from typing import Any, Literal, Optional
from uuid import uuid4

from pydantic import (
    SerializeAsAny,
    BaseModel,
    ConfigDict,
    Field,
    field_validator,
)
from pydantic.types import JsonValue


# =============================================================================
# FHIR Primitive Types & Primitive Wrappers
# =============================================================================

class FHIRString(str):
    """FHIR string primitive - max 1MB, no leading/trailing whitespace."""
    @classmethod
    def _validate(cls, v: str) -> str:
        if not isinstance(v, str):
            raise TypeError("FHIR string must be a string")
        if len(v) > 1_000_000:
            raise ValueError("FHIR string exceeds 1MB limit")
        return v.strip()

    @classmethod
    def __get_pydantic_core_schema__(cls, source_type, handler):
        from pydantic_core import core_schema
        return core_schema.no_info_before_validator_function(
            cls._validate,
            core_schema.str_schema(),
        )


class FHIRId(str):
    """FHIR id primitive - alphanumeric, hyphen, dot, max 64 chars."""
    @classmethod
    def _validate(cls, v: str) -> str:
        if not isinstance(v, str):
            raise TypeError("FHIR id must be a string")
        if len(v) > 64:
            raise ValueError("FHIR id exceeds 64 characters")
        if not all(c.isalnum() or c in "-." for c in v):
            raise ValueError("FHIR id contains invalid characters")
        return v

    @classmethod
    def __get_pydantic_core_schema__(cls, source_type, handler):
        from pydantic_core import core_schema
        return core_schema.no_info_before_validator_function(
            cls._validate,
            core_schema.str_schema(),
        )


class FHIRUri(str):
    """FHIR uri primitive - valid URI."""
    @classmethod
    def _validate(cls, v: str) -> str:
        if not isinstance(v, str):
            raise TypeError("FHIR uri must be a string")
        if not v.startswith(("http://", "https://", "urn:", "tel:", "mailto:")):
            raise ValueError("FHIR uri must be a valid URI")
        return v

    @classmethod
    def __get_pydantic_core_schema__(cls, source_type, handler):
        from pydantic_core import core_schema
        return core_schema.no_info_before_validator_function(
            cls._validate,
            core_schema.str_schema(),
        )


class FHIRCanonical(FHIRUri):
    """FHIR canonical - URI that references a canonical resource."""
    pass


class FHIRCode(str):
    """FHIR code primitive - token, max 64 chars."""
    @classmethod
    def _validate(cls, v: str) -> str:
        if not isinstance(v, str):
            raise TypeError("FHIR code must be a string")
        if len(v) > 64:
            raise ValueError("FHIR code exceeds 64 characters")
        return v

    @classmethod
    def __get_pydantic_core_schema__(cls, source_type, handler):
        from pydantic_core import core_schema
        return core_schema.no_info_before_validator_function(
            cls._validate,
            core_schema.str_schema(),
        )


class FHIRDateTime(datetime):
    """FHIR dateTime primitive - ISO 8601 with timezone."""
    @classmethod
    def _validate(cls, v: str | datetime) -> datetime:
        if isinstance(v, datetime):
            return v
        if isinstance(v, str):
            return datetime.fromisoformat(v.replace("Z", "+00:00"))
        raise TypeError("FHIR dateTime must be ISO 8601 string or datetime")

    @classmethod
    def __get_pydantic_core_schema__(cls, source_type, handler):
        from pydantic_core import core_schema
        return core_schema.no_info_before_validator_function(
            cls._validate,
            core_schema.datetime_schema(),
        )


class FHIRDate(date):
    """FHIR date primitive - YYYY-MM-DD."""
    @classmethod
    def _validate(cls, v: str | date) -> date:
        if isinstance(v, date) and not isinstance(v, datetime):
            return v
        if isinstance(v, str):
            return date.fromisoformat(v)
        if isinstance(v, datetime):
            return v.date()
        raise TypeError("FHIR date must be YYYY-MM-DD string or date object")

    @classmethod
    def __get_pydantic_core_schema__(cls, source_type, handler):
        from pydantic_core import core_schema
        return core_schema.no_info_before_validator_function(
            cls._validate,
            core_schema.date_schema(),
        )


class FHIRInstant(FHIRDateTime):
    """FHIR instant primitive - instant in time with timezone."""
    pass


# FHIR boolean primitive
FHIRBoolean = bool


class FHIRInteger(int):
    """FHIR integer primitive - 32-bit signed."""
    @classmethod
    def _validate(cls, v: int) -> int:
        if not isinstance(v, int):
            raise TypeError("FHIR integer must be an integer")
        if v < -2147483648 or v > 2147483647:
            raise ValueError("FHIR integer exceeds 32-bit signed range")
        return v

    @classmethod
    def __get_pydantic_core_schema__(cls, source_type, handler):
        from pydantic_core import core_schema
        return core_schema.no_info_before_validator_function(
            cls._validate,
            core_schema.int_schema(),
        )


class FHIRPositiveInt(FHIRInteger):
    """FHIR positiveInt primitive - positive integer."""
    @classmethod
    def _validate(cls, v: int) -> int:
        v = super()._validate(v)
        if v <= 0:
            raise ValueError("FHIR positiveInt must be > 0")
        return v


class FHIRUnsignedInt(FHIRInteger):
    """FHIR unsignedInt primitive - 0 to 2^31-1."""
    @classmethod
    def _validate(cls, v: int) -> int:
        v = super()._validate(v)
        if v < 0:
            raise ValueError("FHIR unsignedInt must be >= 0")
        return v


class FHIRDecimal(Decimal):
    """FHIR decimal primitive - arbitrary precision decimal."""
    @classmethod
    def _validate(cls, v: str | Decimal | float) -> Decimal:
        if isinstance(v, Decimal):
            return v
        if isinstance(v, (str, float, int)):
            return Decimal(str(v))
        raise TypeError("FHIR decimal must be a number or string")

    @classmethod
    def __get_pydantic_core_schema__(cls, source_type, handler):
        from pydantic_core import core_schema
        return core_schema.no_info_before_validator_function(
            cls._validate,
            core_schema.decimal_schema(),
            serialization=core_schema.plain_serializer_function_ser_schema(
                float, when_used="json"
            ),
        )


# =============================================================================
# FHIR Base Types
# =============================================================================

class FHIRBaseModel(BaseModel):
    """Base model with FHIR configuration."""
    model_config = ConfigDict(
        extra="forbid",
        validate_assignment=True,
        use_enum_values=True,
        populate_by_name=True,
        ser_mode="json",
        json_schema_mode="validation",
    )

    def to_fhir_json(self) -> dict[str, Any]:
        """Serialize to FHIR-compliant JSON (snake_case to camelCase)."""
        return self.model_dump(
            mode="json",
            by_alias=True,
            exclude_none=True,
        )

    def to_fhir_json_string(self) -> str:
        """Serialize to FHIR JSON string."""
        return self.model_dump_json(
            by_alias=True,
            exclude_none=True,
        )


class Element(FHIRBaseModel):
    """FHIR Element base - allows extensions."""
    id: Optional[FHIRString] = Field(default=None, alias="id")
    extension: Optional[list["Extension"]] = Field(default=None, alias="extension")


class Extension(FHIRBaseModel):
    """FHIR Extension."""
    url: FHIRUri = Field(..., alias="url")
    valueString: Optional[FHIRString] = Field(default=None, alias="valueString")
    valueCode: Optional[FHIRCode] = Field(default=None, alias="valueCode")
    valueBoolean: Optional[FHIRBoolean] = Field(default=None, alias="valueBoolean")
    valueInteger: Optional[FHIRInteger] = Field(default=None, alias="valueInteger")
    valueDecimal: Optional[FHIRDecimal] = Field(default=None, alias="valueDecimal")
    valueDateTime: Optional[FHIRDateTime] = Field(default=None, alias="valueDateTime")
    valueReference: Optional["Reference"] = Field(default=None, alias="valueReference")


class Reference(FHIRBaseModel):
    """FHIR Reference - reference to another resource."""
    reference: Optional[FHIRString] = Field(default=None, alias="reference")
    type: Optional[FHIRCode] = Field(default=None, alias="type")
    identifier: Optional["Identifier"] = Field(default=None, alias="identifier")
    display: Optional[FHIRString] = Field(default=None, alias="display")


class Identifier(FHIRBaseModel):
    """FHIR Identifier."""
    use: Optional[Literal["usual", "official", "temp", "secondary", "old"]] = Field(default=None, alias="use")
    type: Optional["CodeableConcept"] = Field(default=None, alias="type")
    system: Optional[FHIRUri] = Field(default=None, alias="system")
    value: Optional[FHIRString] = Field(default=None, alias="value")
    period: Optional["Period"] = Field(default=None, alias="period")
    assigner: Optional[Reference] = Field(default=None, alias="assigner")


class Period(FHIRBaseModel):
    """FHIR Period - time range."""
    start: Optional[FHIRDateTime] = Field(default=None, alias="start")
    end: Optional[FHIRDateTime] = Field(default=None, alias="end")


class Coding(FHIRBaseModel):
    """FHIR Coding - a reference to a code in a terminology system."""
    system: Optional[FHIRUri] = Field(default=None, alias="system")
    version: Optional[FHIRString] = Field(default=None, alias="version")
    code: Optional[FHIRCode] = Field(default=None, alias="code")
    display: Optional[FHIRString] = Field(default=None, alias="display")
    userSelected: Optional[FHIRBoolean] = Field(default=None, alias="userSelected")


class CodeableConcept(FHIRBaseModel):
    """FHIR CodeableConcept - a concept that may be defined by a code."""
    coding: Optional[list[Coding]] = Field(default=None, alias="coding")
    text: Optional[FHIRString] = Field(default=None, alias="text")


class Quantity(FHIRBaseModel):
    """FHIR Quantity - a measured amount."""
    value: Optional[FHIRDecimal] = Field(default=None, alias="value")
    comparator: Optional[Literal["<", "<=", ">=", ">"]] = Field(default=None, alias="comparator")
    unit: Optional[FHIRString] = Field(default=None, alias="unit")
    system: Optional[FHIRUri] = Field(default=None, alias="system")
    code: Optional[FHIRCode] = Field(default=None, alias="code")


class Ratio(FHIRBaseModel):
    """FHIR Ratio - a ratio of two quantities."""
    numerator: Optional[Quantity] = Field(default=None, alias="numerator")
    denominator: Optional[Quantity] = Field(default=None, alias="denominator")


class Dosage(FHIRBaseModel):
    """FHIR Dosage - how medication is taken."""
    sequence: Optional[FHIRPositiveInt] = Field(default=None, alias="sequence")
    text: Optional[FHIRString] = Field(default=None, alias="text")
    additionalInstruction: Optional[list[CodeableConcept]] = Field(default=None, alias="additionalInstruction")
    patientInstruction: Optional[FHIRString] = Field(default=None, alias="patientInstruction")
    timing: Optional["Timing"] = Field(default=None, alias="timing")
    asNeededBoolean: Optional[FHIRBoolean] = Field(default=None, alias="asNeededBoolean")
    asNeededCodeableConcept: Optional[CodeableConcept] = Field(default=None, alias="asNeededCodeableConcept")
    site: Optional[CodeableConcept] = Field(default=None, alias="site")
    route: Optional[CodeableConcept] = Field(default=None, alias="route")
    method: Optional[CodeableConcept] = Field(default=None, alias="method")
    doseAndRate: Optional[list["DoseAndRate"]] = Field(default=None, alias="doseAndRate")
    maxDosePerPeriod: Optional[Ratio] = Field(default=None, alias="maxDosePerPeriod")
    maxDosePerAdministration: Optional[Quantity] = Field(default=None, alias="maxDosePerAdministration")
    maxDosePerLifetime: Optional[Quantity] = Field(default=None, alias="maxDosePerLifetime")


class DoseAndRate(FHIRBaseModel):
    """FHIR DoseAndRate."""
    type: Optional[CodeableConcept] = Field(default=None, alias="type")
    doseQuantity: Optional[Quantity] = Field(default=None, alias="doseQuantity")
    doseRange: Optional["Range"] = Field(default=None, alias="doseRange")
    rateQuantity: Optional[Quantity] = Field(default=None, alias="rateQuantity")
    rateRange: Optional["Range"] = Field(default=None, alias="rateRange")
    rateRatio: Optional[Ratio] = Field(default=None, alias="rateRatio")


class Range(FHIRBaseModel):
    """FHIR Range."""
    low: Optional[Quantity] = Field(default=None, alias="low")
    high: Optional[Quantity] = Field(default=None, alias="high")


class Timing(FHIRBaseModel):
    """FHIR Timing - when medication is administered."""
    event: Optional[list[FHIRDateTime]] = Field(default=None, alias="event")
    repeat: Optional["TimingRepeat"] = Field(default=None, alias="repeat")
    code: Optional[CodeableConcept] = Field(default=None, alias="code")


class TimingRepeat(FHIRBaseModel):
    """FHIR Timing.Repeat."""
    boundsDuration: Optional["Duration"] = Field(default=None, alias="boundsDuration")
    boundsRange: Optional[Range] = Field(default=None, alias="boundsRange")
    boundsPeriod: Optional[Period] = Field(default=None, alias="boundsPeriod")
    count: Optional[FHIRPositiveInt] = Field(default=None, alias="count")
    countMax: Optional[FHIRPositiveInt] = Field(default=None, alias="countMax")
    duration: Optional[FHIRDecimal] = Field(default=None, alias="duration")
    durationMax: Optional[FHIRDecimal] = Field(default=None, alias="durationMax")
    durationUnit: Optional[Literal["s", "min", "h", "d", "wk", "mo", "a"]] = Field(default=None, alias="durationUnit")
    frequency: Optional[FHIRPositiveInt] = Field(default=None, alias="frequency")
    frequencyMax: Optional[FHIRPositiveInt] = Field(default=None, alias="frequencyMax")
    period: Optional[FHIRDecimal] = Field(default=None, alias="period")
    periodMax: Optional[FHIRDecimal] = Field(default=None, alias="periodMax")
    periodUnit: Optional[Literal["s", "min", "h", "d", "wk", "mo", "a"]] = Field(default=None, alias="periodUnit")
    dayOfWeek: Optional[list[Literal["mon", "tue", "wed", "thu", "fri", "sat", "sun"]]] = Field(default=None, alias="dayOfWeek")
    timeOfDay: Optional[list[str]] = Field(default=None, alias="timeOfDay")
    when: Optional[list[Literal["MORN", "MORN.early", "MORN.late", "NOON", "AFT", "AFT.early", "AFT.late", "EVE", "EVE.early", "EVE.late", "NIGHT", "PHS", "HS", "WAKE", "C", "CM", "CD", "CV", "AC", "ACM", "ACD", "ACV", "PC", "PCM", "PCD", "PCV"]]] = Field(default=None, alias="when")
    offset: Optional[FHIRUnsignedInt] = Field(default=None, alias="offset")


class Duration(FHIRBaseModel):
    """FHIR Duration."""
    value: Optional[FHIRDecimal] = Field(default=None, alias="value")
    comparator: Optional[Literal["<", "<=", ">=", ">"]] = Field(default=None, alias="comparator")
    unit: Optional[FHIRString] = Field(default=None, alias="unit")
    system: Optional[FHIRUri] = Field(default=None, alias="system")
    code: Optional[FHIRCode] = Field(default=None, alias="code")


class Annotation(FHIRBaseModel):
    """FHIR Annotation."""
    authorReference: Optional[Reference] = Field(default=None, alias="authorReference")
    authorString: Optional[FHIRString] = Field(default=None, alias="authorString")
    time: Optional[FHIRDateTime] = Field(default=None, alias="time")
    text: FHIRString = Field(..., alias="text")


class HumanName(FHIRBaseModel):
    """FHIR HumanName."""
    use: Optional[Literal["usual", "official", "temp", "nickname", "anonymous", "old", "maiden"]] = Field(default=None, alias="use")
    text: Optional[FHIRString] = Field(default=None, alias="text")
    family: Optional[FHIRString] = Field(default=None, alias="family")
    given: Optional[list[FHIRString]] = Field(default=None, alias="given")
    prefix: Optional[list[FHIRString]] = Field(default=None, alias="prefix")
    suffix: Optional[list[FHIRString]] = Field(default=None, alias="suffix")
    period: Optional[Period] = Field(default=None, alias="period")


class ContactPoint(FHIRBaseModel):
    """FHIR ContactPoint."""
    system: Optional[Literal["phone", "fax", "email", "pager", "url", "sms", "other"]] = Field(default=None, alias="system")
    value: Optional[FHIRString] = Field(default=None, alias="value")
    use: Optional[Literal["home", "work", "temp", "old", "mobile"]] = Field(default=None, alias="use")
    rank: Optional[FHIRPositiveInt] = Field(default=None, alias="rank")
    period: Optional[Period] = Field(default=None, alias="period")


class Address(FHIRBaseModel):
    """FHIR Address."""
    use: Optional[Literal["home", "work", "temp", "old", "billing"]] = Field(default=None, alias="use")
    type: Optional[Literal["postal", "physical", "both"]] = Field(default=None, alias="type")
    text: Optional[FHIRString] = Field(default=None, alias="text")
    line: Optional[list[FHIRString]] = Field(default=None, alias="line")
    city: Optional[FHIRString] = Field(default=None, alias="city")
    district: Optional[FHIRString] = Field(default=None, alias="district")
    state: Optional[FHIRString] = Field(default=None, alias="state")
    postalCode: Optional[FHIRString] = Field(default=None, alias="postalCode")
    country: Optional[FHIRString] = Field(default=None, alias="country")
    period: Optional[Period] = Field(default=None, alias="period")


class Attachment(FHIRBaseModel):
    """FHIR Attachment."""
    contentType: Optional[FHIRCode] = Field(default=None, alias="contentType")
    language: Optional[FHIRCode] = Field(default=None, alias="language")
    data: Optional[FHIRString] = Field(default=None, alias="data")
    url: Optional[FHIRUri] = Field(default=None, alias="url")
    size: Optional[FHIRUnsignedInt] = Field(default=None, alias="size")
    hash: Optional[FHIRString] = Field(default=None, alias="hash")
    title: Optional[FHIRString] = Field(default=None, alias="title")
    creation: Optional[FHIRDateTime] = Field(default=None, alias="creation")


# =============================================================================
# Domain Enums
# =============================================================================

class AdministrativeGender(str, Enum):
    """FHIR AdministrativeGender."""
    MALE = "male"
    FEMALE = "female"
    OTHER = "other"
    UNKNOWN = "unknown"


class MedicationRequestStatus(str, Enum):
    """FHIR MedicationRequestStatus."""
    ACTIVE = "active"
    ON_HOLD = "on-hold"
    CANCELLED = "cancelled"
    COMPLETED = "completed"
    ENTERED_IN_ERROR = "entered-in-error"
    STOPPED = "stopped"
    DRAFT = "draft"
    UNKNOWN = "unknown"


class MedicationRequestIntent(str, Enum):
    """FHIR MedicationRequestIntent."""
    PROPOSAL = "proposal"
    PLAN = "plan"
    ORDER = "order"
    ORIGINAL_ORDER = "original-order"
    REFLEX_ORDER = "reflex-order"
    FILLER_ORDER = "filler-order"
    INSTANCE_ORDER = "instance-order"
    OPTION = "option"


class MedicationRequestCategory(str, Enum):
    """MedicationRequest category codes."""
    INPATIENT = "inpatient"
    OUTPATIENT = "outpatient"
    COMMUNITY = "community"
    DISCHARGE = "discharge"


class ObservationStatus(str, Enum):
    """FHIR ObservationStatus."""
    REGISTERED = "registered"
    PRELIMINARY = "preliminary"
    FINAL = "final"
    AMENDED = "amended"
    CORRECTED = "corrected"
    CANCELLED = "cancelled"
    ENTERED_IN_ERROR = "entered-in-error"
    UNKNOWN = "unknown"


class ObservationCategory(str, Enum):
    """Observation category codes (LOINC)."""
    VITAL_SIGNS = "vital-signs"
    LABORATORY = "laboratory"
    IMAGING = "imaging"
    SURVEY = "survey"
    EXAM = "exam"
    THERAPY = "therapy"
    ACTIVITY = "activity"
    SOCIAL_HISTORY = "social-history"


class BundleType(str, Enum):
    """FHIR BundleType."""
    DOCUMENT = "document"
    MESSAGE = "message"
    TRANSACTION = "transaction"
    TRANSACTION_RESPONSE = "transaction-response"
    BATCH = "batch"
    BATCH_RESPONSE = "batch-response"
    HISTORY = "history"
    SEARCHSET = "searchset"
    COLLECTION = "collection"


# =============================================================================
# Clinical Shorthand Expansion
# =============================================================================

class FrequencyCode(str, Enum):
    """Standard clinical frequency codes with expansions."""
    QD = "QD"           # Once daily
    BID = "BID"         # Twice daily
    TID = "TID"         # Three times daily
    QID = "QID"         # Four times daily
    QOD = "QOD"         # Every other day
    QHS = "QHS"         # At bedtime
    PRN = "PRN"         # As needed
    AC = "AC"           # Before meals
    PC = "PC"           # After meals
    Q4H = "Q4H"         # Every 4 hours
    Q6H = "Q6H"         # Every 6 hours
    Q8H = "Q8H"         # Every 8 hours
    Q12H = "Q12H"       # Every 12 hours


FREQUENCY_EXPANSIONS: dict[FrequencyCode, str] = {
    FrequencyCode.QD: "Once daily",
    FrequencyCode.BID: "Twice daily",
    FrequencyCode.TID: "Three times daily",
    FrequencyCode.QID: "Four times daily",
    FrequencyCode.QOD: "Every other day",
    FrequencyCode.QHS: "At bedtime",
    FrequencyCode.PRN: "As needed",
    FrequencyCode.AC: "Before meals",
    FrequencyCode.PC: "After meals",
    FrequencyCode.Q4H: "Every 4 hours",
    FrequencyCode.Q6H: "Every 6 hours",
    FrequencyCode.Q8H: "Every 8 hours",
    FrequencyCode.Q12H: "Every 12 hours",
}


ROUTE_EXPANSIONS: dict[str, str] = {
    "PO": "By mouth",
    "IV": "Intravenous",
    "IM": "Intramuscular",
    "SC": "Subcutaneous",
    "SUBQ": "Subcutaneous",
    "TOP": "Topical",
    "INH": "Inhalation",
    "PR": "Rectal",
    "PV": "Vaginal",
    "SL": "Sublingual",
    "BUCCAL": "Buccal",
    "NASAL": "Nasal",
    "OPHTH": "Ophthalmic",
    "OTIC": "Otic",
    "TRANSDERM": "Transdermal",
}


DOSAGE_FORM_EXPANSIONS: dict[str, str] = {
    "TAB": "Tablet",
    "CAP": "Capsule",
    "CAPS": "Capsule",
    "LIQ": "Liquid",
    "SUSP": "Suspension",
    "SYR": "Syrup",
    "SOL": "Solution",
    "CREAM": "Cream",
    "OINT": "Ointment",
    "GEL": "Gel",
    "PATCH": "Patch",
    "INJ": "Injection",
    "AMP": "Ampule",
    "VIAL": "Vial",
    "INH": "Inhaler",
    "NEB": "Nebulizer",
    "SUPP": "Suppository",
}


# =============================================================================
# Voice RX V2 Specific Schemas (Input/Processing)
# =============================================================================

class PatientDemographics(FHIRBaseModel):
    """Extracted patient demographics from dictation."""
    name: Optional[FHIRString] = Field(default=None, description="Full patient name")
    date_of_birth: Optional[FHIRDate] = Field(default=None, alias="dateOfBirth", description="Date of birth")
    age: Optional[FHIRPositiveInt] = Field(default=None, description="Age in years")
    gender: Optional[AdministrativeGender] = Field(default=None, description="Administrative gender")
    phone: Optional[FHIRString] = Field(default=None, description="Phone number")
    email: Optional[FHIRString] = Field(default=None, description="Email address")
    address: Optional[FHIRString] = Field(default=None, description="Address")


class VitalSigns(FHIRBaseModel):
    """Extracted vital signs from dictation."""
    blood_pressure_systolic: Optional[FHIRPositiveInt] = Field(default=None, alias="bloodPressureSystolic", description="Systolic BP mmHg")
    blood_pressure_diastolic: Optional[FHIRPositiveInt] = Field(default=None, alias="bloodPressureDiastolic", description="Diastolic BP mmHg")
    heart_rate: Optional[FHIRPositiveInt] = Field(default=None, alias="heartRate", description="Heart rate bpm")
    respiratory_rate: Optional[FHIRPositiveInt] = Field(default=None, alias="respiratoryRate", description="Respiratory rate/min")
    temperature: Optional[FHIRDecimal] = Field(default=None, description="Temperature Celsius")
    temperature_unit: Literal["C", "F"] = Field(default="C", alias="temperatureUnit")
    oxygen_saturation: Optional[FHIRPositiveInt] = Field(default=None, alias="oxygenSaturation", description="SpO2 %")
    weight: Optional[FHIRDecimal] = Field(default=None, description="Weight kg")
    height: Optional[FHIRDecimal] = Field(default=None, description="Height cm")
    bmi: Optional[FHIRDecimal] = Field(default=None, description="BMI")


class Symptom(FHIRBaseModel):
    """Extracted symptom from dictation."""
    name: FHIRString = Field(..., description="Symptom name")
    severity: Optional[Literal["mild", "moderate", "severe", "critical"]] = Field(default=None)
    onset: Optional[FHIRString] = Field(default=None, description="Onset description")
    duration: Optional[FHIRString] = Field(default=None, description="Duration description")
    notes: Optional[FHIRString] = Field(default=None)


class MedicationRequestExtracted(FHIRBaseModel):
    """Extracted medication request from dictation (pre-FHIR validation)."""
    medication_name: FHIRString = Field(..., alias="medicationName", description="Drug name")
    dosage_value: Optional[FHIRDecimal] = Field(default=None, alias="dosageValue", description="Dose amount")
    dosage_unit: Optional[FHIRString] = Field(default=None, alias="dosageUnit", description="Dose unit (mg, mL, etc)")
    frequency_code: Optional[FrequencyCode] = Field(default=None, alias="frequencyCode", description="Frequency code (BID, TID, etc)")
    frequency_text: Optional[FHIRString] = Field(default=None, alias="frequencyText", description="Free text frequency")
    route: Optional[FHIRString] = Field(default=None, description="Route code (PO, IV, etc)")
    route_text: Optional[FHIRString] = Field(default=None, alias="routeText", description="Route free text")
    duration_value: Optional[FHIRPositiveInt] = Field(default=None, alias="durationValue", description="Duration value")
    duration_unit: Optional[Literal["days", "weeks", "months"]] = Field(default=None, alias="durationUnit", description="Duration unit")
    prn_reason: Optional[FHIRString] = Field(default=None, alias="prnReason", description="PRN indication")
    patient_instructions: Optional[FHIRString] = Field(default=None, alias="patientInstructions", description="Expanded patient instructions")
    notes: Optional[FHIRString] = Field(default=None, description="Additional notes")
    quantity: Optional[FHIRPositiveInt] = Field(default=None, description="Dispense quantity")
    refills: Optional[FHIRUnsignedInt] = Field(default=None, description="Number of refills")


class ClinicalExtraction(FHIRBaseModel):
    """Complete clinical extraction from dictation."""
    patient: Optional[PatientDemographics] = Field(default=None)
    symptoms: list[Symptom] = Field(default_factory=list)
    vitals: Optional[VitalSigns] = Field(default=None)
    medications: list[MedicationRequestExtracted] = Field(default_factory=list)
    clinical_notes: Optional[FHIRString] = Field(default=None, alias="clinicalNotes")
    allergies: list[FHIRString] = Field(default_factory=list)
    diagnosis: list[FHIRString] = Field(default_factory=list)
    plan: Optional[FHIRString] = Field(default=None)
    follow_up: Optional[FHIRString] = Field(default=None, alias="followUp")


class LLMExtractionResponse(FHIRBaseModel):
    """Raw LLM extraction response before FHIR validation."""
    extraction: ClinicalExtraction = Field(...)
    confidence: FHIRDecimal = Field(..., ge=0, le=1, description="Extraction confidence 0-1")
    warnings: list[FHIRString] = Field(default_factory=list, description="Extraction warnings")
    raw_text: Optional[FHIRString] = Field(default=None, alias="rawText", description="Original transcript text")


class SelfCorrectionAttempt(FHIRBaseModel):
    """Self-correction attempt record."""
    attempt: FHIRPositiveInt = Field(..., ge=1, le=3)
    error: FHIRString = Field(...)
    corrected_json: FHIRString = Field(..., alias="correctedJson")
    success: FHIRBoolean = Field(...)


# =============================================================================
# FHIR R4 Resource Models (Strict Validation)
# =============================================================================

class FHIRResource(FHIRBaseModel):
    """Base FHIR Resource."""
    resourceType: FHIRString = Field(..., alias="resourceType")
    id: Optional[FHIRId] = Field(default=None, alias="id")
    meta: Optional["Meta"] = Field(default=None, alias="meta")
    implicitRules: Optional[FHIRUri] = Field(default=None, alias="implicitRules")
    language: Optional[FHIRCode] = Field(default=None, alias="language")


class Meta(FHIRBaseModel):
    """FHIR Meta."""
    versionId: Optional[FHIRString] = Field(default=None, alias="versionId")
    lastUpdated: Optional[FHIRInstant] = Field(default=None, alias="lastUpdated")
    source: Optional[FHIRUri] = Field(default=None, alias="source")
    profile: Optional[list[FHIRCanonical]] = Field(default=None, alias="profile")
    security: Optional[list[Coding]] = Field(default=None, alias="security")
    tag: Optional[list[Coding]] = Field(default=None, alias="tag")


class Patient(FHIRResource):
    """FHIR R4 Patient Resource."""
    resourceType: Literal["Patient"] = Field(default="Patient", alias="resourceType")
    identifier: Optional[list[Identifier]] = Field(default=None, alias="identifier")
    active: Optional[FHIRBoolean] = Field(default=True, alias="active")
    name: Optional[list[HumanName]] = Field(default=None, alias="name")
    telecom: Optional[list[ContactPoint]] = Field(default=None, alias="telecom")
    gender: Optional[AdministrativeGender] = Field(default=None, alias="gender")
    birthDate: Optional[FHIRDate] = Field(default=None, alias="birthDate")
    deceasedBoolean: Optional[FHIRBoolean] = Field(default=None, alias="deceasedBoolean")
    deceasedDateTime: Optional[FHIRDateTime] = Field(default=None, alias="deceasedDateTime")
    address: Optional[list[Address]] = Field(default=None, alias="address")
    maritalStatus: Optional[CodeableConcept] = Field(default=None, alias="maritalStatus")
    multipleBirthBoolean: Optional[FHIRBoolean] = Field(default=None, alias="multipleBirthBoolean")
    multipleBirthInteger: Optional[FHIRInteger] = Field(default=None, alias="multipleBirthInteger")
    photo: Optional[list[Attachment]] = Field(default=None, alias="photo")
    contact: Optional[list["PatientContact"]] = Field(default=None, alias="contact")
    communication: Optional[list["PatientCommunication"]] = Field(default=None, alias="communication")
    generalPractitioner: Optional[list[Reference]] = Field(default=None, alias="generalPractitioner")
    managingOrganization: Optional[Reference] = Field(default=None, alias="managingOrganization")
    link: Optional[list["PatientLink"]] = Field(default=None, alias="link")


class PatientContact(FHIRBaseModel):
    """Patient Contact."""
    relationship: Optional[list[CodeableConcept]] = Field(default=None, alias="relationship")
    name: Optional[HumanName] = Field(default=None, alias="name")
    telecom: Optional[list[ContactPoint]] = Field(default=None, alias="telecom")
    address: Optional[Address] = Field(default=None, alias="address")
    gender: Optional[AdministrativeGender] = Field(default=None, alias="gender")
    organization: Optional[Reference] = Field(default=None, alias="organization")
    period: Optional[Period] = Field(default=None, alias="period")


class PatientCommunication(FHIRBaseModel):
    """Patient Communication."""
    language: CodeableConcept = Field(..., alias="language")
    preferred: Optional[FHIRBoolean] = Field(default=None, alias="preferred")


class PatientLink(FHIRBaseModel):
    """Patient Link."""
    other: Reference = Field(..., alias="other")
    type: Literal["replaced-by", "replaces", "refer", "seealso"] = Field(..., alias="type")


class Medication(FHIRResource):
    """FHIR R4 Medication Resource."""
    resourceType: Literal["Medication"] = Field(default="Medication", alias="resourceType")
    code: Optional[CodeableConcept] = Field(default=None, alias="code")
    status: Optional[Literal["active", "inactive", "entered-in-error"]] = Field(default=None, alias="status")
    manufacturer: Optional[Reference] = Field(default=None, alias="manufacturer")
    form: Optional[CodeableConcept] = Field(default=None, alias="form")
    amount: Optional[Ratio] = Field(default=None, alias="amount")
    ingredient: Optional[list["MedicationIngredient"]] = Field(default=None, alias="ingredient")
    batch: Optional["MedicationBatch"] = Field(default=None, alias="batch")


class MedicationIngredient(FHIRBaseModel):
    """Medication Ingredient."""
    itemCodeableConcept: Optional[CodeableConcept] = Field(default=None, alias="itemCodeableConcept")
    itemReference: Optional[Reference] = Field(default=None, alias="itemReference")
    isActive: Optional[FHIRBoolean] = Field(default=None, alias="isActive")
    strength: Optional[Ratio] = Field(default=None, alias="strength")


class MedicationBatch(FHIRBaseModel):
    """Medication Batch."""
    lotNumber: Optional[FHIRString] = Field(default=None, alias="lotNumber")
    expirationDate: Optional[FHIRDateTime] = Field(default=None, alias="expirationDate")


class MedicationRequest(FHIRResource):
    """FHIR R4 MedicationRequest Resource - Prescription."""
    resourceType: Literal["MedicationRequest"] = Field(default="MedicationRequest", alias="resourceType")
    identifier: Optional[list[Identifier]] = Field(default=None, alias="identifier")
    status: MedicationRequestStatus = Field(..., alias="status")
    statusReason: Optional[CodeableConcept] = Field(default=None, alias="statusReason")
    intent: MedicationRequestIntent = Field(..., alias="intent")
    category: Optional[list[CodeableConcept]] = Field(default=None, alias="category")
    priority: Optional[Literal["routine", "urgent", "asap", "stat"]] = Field(default=None, alias="priority")
    medicationCodeableConcept: Optional[CodeableConcept] = Field(default=None, alias="medicationCodeableConcept")
    medicationReference: Optional[Reference] = Field(default=None, alias="medicationReference")
    subject: Reference = Field(..., alias="subject")
    encounter: Optional[Reference] = Field(default=None, alias="encounter")
    supportingInformation: Optional[list[Reference]] = Field(default=None, alias="supportingInformation")
    authoredOn: FHIRDateTime = Field(default_factory=lambda: datetime.now(), alias="authoredOn")
    requester: Optional[Reference] = Field(default=None, alias="requester")
    performer: Optional[Reference] = Field(default=None, alias="performer")
    performerType: Optional[CodeableConcept] = Field(default=None, alias="performerType")
    recorder: Optional[Reference] = Field(default=None, alias="recorder")
    reasonCode: Optional[list[CodeableConcept]] = Field(default=None, alias="reasonCode")
    reasonReference: Optional[list[Reference]] = Field(default=None, alias="reasonReference")
    instantiatesCanonical: Optional[list[FHIRCanonical]] = Field(default=None, alias="instantiatesCanonical")
    instantiatesUri: Optional[list[FHIRUri]] = Field(default=None, alias="instantiatesUri")
    basedOn: Optional[list[Reference]] = Field(default=None, alias="basedOn")
    groupIdentifier: Optional[Identifier] = Field(default=None, alias="groupIdentifier")
    courseOfTherapyType: Optional[CodeableConcept] = Field(default=None, alias="courseOfTherapyType")
    insurance: Optional[list[Reference]] = Field(default=None, alias="insurance")
    note: Optional[list[Annotation]] = Field(default=None, alias="note")
    dosageInstruction: Optional[list[Dosage]] = Field(default=None, alias="dosageInstruction")
    dispenseRequest: Optional["DispenseRequest"] = Field(default=None, alias="dispenseRequest")
    substitution: Optional["MedicationRequestSubstitution"] = Field(default=None, alias="substitution")
    priorPrescription: Optional[Reference] = Field(default=None, alias="priorPrescription")
    detectedIssue: Optional[list[Reference]] = Field(default=None, alias="detectedIssue")
    eventHistory: Optional[list[Reference]] = Field(default=None, alias="eventHistory")


class DispenseRequest(FHIRBaseModel):
    """MedicationRequest DispenseRequest."""
    medication: Optional[Reference] = Field(default=None, alias="medication")
    validityPeriod: Optional[Period] = Field(default=None, alias="validityPeriod")
    numberOfRepeatsAllowed: Optional[FHIRUnsignedInt] = Field(default=None, alias="numberOfRepeatsAllowed")
    quantity: Optional[Quantity] = Field(default=None, alias="quantity")
    expectedSupplyDuration: Optional[Duration] = Field(default=None, alias="expectedSupplyDuration")
    performer: Optional[Reference] = Field(default=None, alias="performer")


class MedicationRequestSubstitution(FHIRBaseModel):
    """MedicationRequest Substitution."""
    allowedBoolean: Optional[FHIRBoolean] = Field(default=None, alias="allowedBoolean")
    allowedCodeableConcept: Optional[CodeableConcept] = Field(default=None, alias="allowedCodeableConcept")
    reason: Optional[CodeableConcept] = Field(default=None, alias="reason")


class Observation(FHIRResource):
    """FHIR R4 Observation Resource - Vitals/Symptoms."""
    resourceType: Literal["Observation"] = Field(default="Observation", alias="resourceType")
    identifier: Optional[list[Identifier]] = Field(default=None, alias="identifier")
    basedOn: Optional[list[Reference]] = Field(default=None, alias="basedOn")
    partOf: Optional[list[Reference]] = Field(default=None, alias="partOf")
    status: ObservationStatus = Field(..., alias="status")
    category: Optional[list[CodeableConcept]] = Field(default=None, alias="category")
    code: CodeableConcept = Field(..., alias="code")
    subject: Reference = Field(..., alias="subject")
    focus: Optional[list[Reference]] = Field(default=None, alias="focus")
    encounter: Optional[Reference] = Field(default=None, alias="encounter")
    effectiveDateTime: Optional[FHIRDateTime] = Field(default=None, alias="effectiveDateTime")
    effectivePeriod: Optional[Period] = Field(default=None, alias="effectivePeriod")
    issued: Optional[FHIRInstant] = Field(default=None, alias="issued")
    performer: Optional[list[Reference]] = Field(default=None, alias="performer")
    valueQuantity: Optional[Quantity] = Field(default=None, alias="valueQuantity")
    valueCodeableConcept: Optional[CodeableConcept] = Field(default=None, alias="valueCodeableConcept")
    valueString: Optional[FHIRString] = Field(default=None, alias="valueString")
    valueBoolean: Optional[FHIRBoolean] = Field(default=None, alias="valueBoolean")
    valueInteger: Optional[FHIRInteger] = Field(default=None, alias="valueInteger")
    valueRange: Optional[Range] = Field(default=None, alias="valueRange")
    valueRatio: Optional[Ratio] = Field(default=None, alias="valueRatio")
    valueSampledData: Optional["SampledData"] = Field(default=None, alias="valueSampledData")
    valueTime: Optional[str] = Field(default=None, alias="valueTime")
    valueDateTime: Optional[FHIRDateTime] = Field(default=None, alias="valueDateTime")
    valuePeriod: Optional[Period] = Field(default=None, alias="valuePeriod")
    dataAbsentReason: Optional[CodeableConcept] = Field(default=None, alias="dataAbsentReason")
    interpretation: Optional[list[CodeableConcept]] = Field(default=None, alias="interpretation")
    note: Optional[list[Annotation]] = Field(default=None, alias="note")
    bodySite: Optional[CodeableConcept] = Field(default=None, alias="bodySite")
    method: Optional[CodeableConcept] = Field(default=None, alias="method")
    specimen: Optional[Reference] = Field(default=None, alias="specimen")
    device: Optional[Reference] = Field(default=None, alias="device")
    referenceRange: Optional[list["ReferenceRange"]] = Field(default=None, alias="referenceRange")
    hasMember: Optional[list[Reference]] = Field(default=None, alias="hasMember")
    derivedFrom: Optional[list[Reference]] = Field(default=None, alias="derivedFrom")
    component: Optional[list["ObservationComponent"]] = Field(default=None, alias="component")


class SampledData(FHIRBaseModel):
    """SampledData."""
    origin: Quantity = Field(..., alias="origin")
    period: FHIRDecimal = Field(..., alias="period")
    factor: Optional[FHIRDecimal] = Field(default=None, alias="factor")
    lowerLimit: Optional[FHIRDecimal] = Field(default=None, alias="lowerLimit")
    upperLimit: Optional[FHIRDecimal] = Field(default=None, alias="upperLimit")
    dimensions: FHIRPositiveInt = Field(..., alias="dimensions")
    data: FHIRString = Field(..., alias="data")


class ReferenceRange(FHIRBaseModel):
    """ReferenceRange."""
    low: Optional[Quantity] = Field(default=None, alias="low")
    high: Optional[Quantity] = Field(default=None, alias="high")
    type: Optional[CodeableConcept] = Field(default=None, alias="type")
    appliesTo: Optional[list[CodeableConcept]] = Field(default=None, alias="appliesTo")
    age: Optional[Range] = Field(default=None, alias="age")
    text: Optional[FHIRString] = Field(default=None, alias="text")


class ObservationComponent(FHIRBaseModel):
    """Observation Component."""
    code: CodeableConcept = Field(..., alias="code")
    valueQuantity: Optional[Quantity] = Field(default=None, alias="valueQuantity")
    valueCodeableConcept: Optional[CodeableConcept] = Field(default=None, alias="valueCodeableConcept")
    valueString: Optional[FHIRString] = Field(default=None, alias="valueString")
    valueRange: Optional[Range] = Field(default=None, alias="valueRange")
    valueRatio: Optional[Ratio] = Field(default=None, alias="valueRatio")
    dataAbsentReason: Optional[CodeableConcept] = Field(default=None, alias="dataAbsentReason")
    interpretation: Optional[list[CodeableConcept]] = Field(default=None, alias="interpretation")
    referenceRange: Optional[list[ReferenceRange]] = Field(default=None, alias="referenceRange")


class Signature(FHIRBaseModel):
    """FHIR R4 Signature Model."""
    type: list[Coding] = Field(..., alias="type")
    when: FHIRInstant = Field(..., alias="when")
    who: Reference = Field(..., alias="who")
    onBehalfOf: Optional[Reference] = Field(default=None, alias="onBehalfOf")
    targetFormat: Optional[FHIRCode] = Field(default=None, alias="targetFormat")
    sigFormat: Optional[FHIRCode] = Field(default=None, alias="sigFormat")
    data: Optional[FHIRString] = Field(default=None, alias="data")


class Bundle(FHIRResource):
    """FHIR R4 Bundle - Transaction Bundle for atomic writes."""
    resourceType: Literal["Bundle"] = Field(default="Bundle", alias="resourceType")
    type: BundleType = Field(..., alias="type")
    timestamp: Optional[FHIRInstant] = Field(default=None, alias="timestamp")
    total: Optional[FHIRUnsignedInt] = Field(default=None, alias="total")
    link: Optional[list["BundleLink"]] = Field(default=None, alias="link")
    entry: Optional[list["BundleEntry"]] = Field(default=None, alias="entry")
    signature: Optional[Signature] = Field(default=None, alias="signature")


class BundleLink(FHIRBaseModel):
    """Bundle Link."""
    relation: FHIRString = Field(..., alias="relation")
    url: FHIRUri = Field(..., alias="url")


class BundleEntry(FHIRBaseModel):
    """Bundle Entry."""
    link: Optional[list[BundleLink]] = Field(default=None, alias="link")
    fullUrl: Optional[FHIRUri] = Field(default=None, alias="fullUrl")
    resource: Optional[SerializeAsAny[FHIRResource]] = Field(default=None, alias="resource")
    search: Optional["BundleEntrySearch"] = Field(default=None, alias="search")
    request: Optional["BundleEntryRequest"] = Field(default=None, alias="request")
    response: Optional["BundleEntryResponse"] = Field(default=None, alias="response")


class BundleEntrySearch(FHIRBaseModel):
    """Bundle Entry Search."""
    mode: Optional[Literal["match", "include", "outcome"]] = Field(default=None, alias="mode")
    score: Optional[FHIRDecimal] = Field(default=None, alias="score")


class BundleEntryRequest(FHIRBaseModel):
    """Bundle Entry Request - for transaction bundles."""
    method: Literal["GET", "HEAD", "POST", "PUT", "DELETE", "PATCH"] = Field(..., alias="method")
    url: FHIRString = Field(..., alias="url")
    ifNoneMatch: Optional[FHIRString] = Field(default=None, alias="ifNoneMatch")
    ifModifiedSince: Optional[FHIRInstant] = Field(default=None, alias="ifModifiedSince")
    ifMatch: Optional[FHIRString] = Field(default=None, alias="ifMatch")
    ifNoneExist: Optional[FHIRString] = Field(default=None, alias="ifNoneExist")


class BundleEntryResponse(FHIRBaseModel):
    """Bundle Entry Response."""
    status: FHIRString = Field(..., alias="status")
    location: Optional[FHIRUri] = Field(default=None, alias="location")
    etag: Optional[FHIRString] = Field(default=None, alias="etag")
    lastModified: Optional[FHIRInstant] = Field(default=None, alias="lastModified")
    outcome: Optional[SerializeAsAny[FHIRResource]] = Field(default=None, alias="outcome")


class Signature(FHIRBaseModel):
    """Signature."""
    type: list[Coding] = Field(..., alias="type")
    when: FHIRInstant = Field(..., alias="when")
    who: Reference = Field(..., alias="who")
    onBehalfOf: Optional[Reference] = Field(default=None, alias="onBehalfOf")
    targetFormat: Optional[FHIRCode] = Field(default=None, alias="targetFormat")
    sigFormat: Optional[FHIRCode] = Field(default=None, alias="sigFormat")
    data: Optional[FHIRString] = Field(default=None, alias="data")


# =============================================================================
# API Request/Response Schemas
# =============================================================================

class ProcessDictationRequest(FHIRBaseModel):
    """Request payload for /api/v2/process-dictation endpoint."""
    # Either audio_reference OR text_transcript must be provided
    audio_reference: Optional[FHIRString] = Field(
        default=None,
        alias="audioReference",
        description="Supabase Storage path or URL to audio file"
    )
    text_transcript: Optional[FHIRString] = Field(
        default=None,
        alias="textTranscript",
        description="Pre-transcribed text from dictation"
    )
    patient_id: Optional[FHIRId] = Field(
        default=None,
        alias="patientId",
        description="Existing patient ID to associate (optional)"
    )
    encounter_id: Optional[FHIRId] = Field(
        default=None,
        alias="encounterId",
        description="Existing encounter ID (optional)"
    )
    doctor_id: Optional[FHIRId] = Field(
        default=None,
        alias="doctorId",
        description="Authenticated doctor ID (from JWT)"
    )
    language: Optional[FHIRCode] = Field(default="en", alias="language", description="Language code")
    enable_self_correction: FHIRBoolean = Field(default=True, alias="enableSelfCorrection", description="Enable LLM self-correction")
    metadata: Optional[dict[str, JsonValue]] = Field(default=None, description="Additional metadata")


class ProcessDictationResponse(FHIRBaseModel):
    """Response from dictation processing."""
    success: FHIRBoolean = Field(..., description="Overall success")
    extraction: ClinicalExtraction = Field(..., description="Clinical extraction results")
    fhir_bundle: Optional[Bundle] = Field(default=None, alias="fhirBundle", description="FHIR Bundle for persistence")
    patient: Optional[Patient] = Field(default=None, description="Created/updated patient")
    medication_requests: list[MedicationRequest] = Field(default_factory=list, alias="medicationRequests", description="Created medication requests")
    observations: list[Observation] = Field(default_factory=list, description="Created observations")
    transcript: Optional[str] = Field(default=None, description="Transcript used for extraction")
    warnings: list[FHIRString] = Field(default_factory=list, description="Validation warnings")
    processing_time_ms: FHIRPositiveInt = Field(..., alias="processingTimeMs", description="Processing time in milliseconds")
    llm_confidence: FHIRDecimal = Field(..., ge=0, le=1, alias="llmConfidence", description="LLM extraction confidence")
    errors: list[FHIRString] = Field(default_factory=list, description="Errors encountered")


class DraftClinicalNote(FHIRBaseModel):
    """Fallback draft schema when FHIR validation fails."""
    id: FHIRId = Field(default_factory=lambda: FHIRId(str(uuid4())), alias="id")
    resourceType: Literal["DraftClinicalNote"] = Field(default="DraftClinicalNote", alias="resourceType")
    status: Literal["draft"] = Field(default="draft", alias="status")
    subject: Reference = Field(..., alias="subject")
    author: Reference = Field(..., alias="author")
    date: FHIRDateTime = Field(default_factory=lambda: datetime.now(), alias="date")
    text: FHIRString = Field(..., alias="text")
    clinicalExtraction: ClinicalExtraction = Field(..., alias="clinicalExtraction")
    validationErrors: list[FHIRString] = Field(default_factory=list, alias="validationErrors")
    llmConfidence: FHIRDecimal = Field(..., ge=0, le=1, alias="llmConfidence")


class HealthCheckResponse(FHIRBaseModel):
    """Health check response."""
    status: Literal["healthy", "degraded", "unhealthy"] = Field(...)
    version: FHIRString = Field(...)
    timestamp: FHIRDateTime = Field(default_factory=lambda: datetime.now())
    services: dict[str, Literal["healthy", "degraded", "unhealthy", "disabled", "not_configured"]] = Field(default_factory=dict)


# =============================================================================
# Helper Functions for Clinical Shorthand Expansion
# =============================================================================

def expand_frequency_code(code: FrequencyCode | str) -> str:
    """Expand clinical frequency code to patient-friendly text."""
    if isinstance(code, str):
        try:
            code = FrequencyCode(code.upper())
        except ValueError:
            return code
    return FREQUENCY_EXPANSIONS.get(code, str(code))


def expand_route_code(code: str) -> str:
    """Expand route code to patient-friendly text."""
    return ROUTE_EXPANSIONS.get(code.upper(), code)


def expand_dosage_form(code: str) -> str:
    """Expand dosage form abbreviation."""
    return DOSAGE_FORM_EXPANSIONS.get(code.upper(), code)


def build_patient_instructions(med: MedicationRequestExtracted) -> str:
    """Build patient-friendly instructions from extracted medication."""
    parts = []
    
    if med.dosage_value and med.dosage_unit:
        parts.append(f"Take {med.dosage_value} {med.dosage_unit}")
    
    if med.frequency_code:
        parts.append(expand_frequency_code(med.frequency_code))
    elif med.frequency_text:
        parts.append(med.frequency_text)
    
    if med.route:
        parts.append(f"by {expand_route_code(med.route)} route")
    elif med.route_text:
        parts.append(f"by {med.route_text} route")
    
    if med.duration_value and med.duration_unit:
        parts.append(f"for {med.duration_value} {med.duration_unit}")
    
    if med.prn_reason:
        parts.append(f"as needed for {med.prn_reason}")
    
    if med.patient_instructions:
        parts.append(med.patient_instructions)
    
    return ". ".join(parts) + "." if parts else "As directed by physician."


# =============================================================================
# Forward References Resolution
# =============================================================================

# Resolve forward references for recursive models
Extension.model_rebuild()
Reference.model_rebuild()
PatientContact.model_rebuild()
PatientCommunication.model_rebuild()
PatientLink.model_rebuild()
MedicationIngredient.model_rebuild()
MedicationBatch.model_rebuild()
DispenseRequest.model_rebuild()
MedicationRequestSubstitution.model_rebuild()
SampledData.model_rebuild()
ReferenceRange.model_rebuild()
ObservationComponent.model_rebuild()
BundleLink.model_rebuild()
BundleEntrySearch.model_rebuild()
BundleEntryRequest.model_rebuild()
BundleEntryResponse.model_rebuild()
Signature.model_rebuild()
BundleEntry.model_rebuild()
Bundle.model_rebuild()