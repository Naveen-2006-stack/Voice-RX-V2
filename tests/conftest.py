import os
import sys
from pathlib import Path

# Make tests independent of any local .env / real keys.
for key in list(os.environ):
    if key.startswith(("GROQ_", "SUPABASE_", "JWT_")):
        del os.environ[key]
os.environ["GROQ_API_KEY"] = ""
os.environ["SUPABASE_URL"] = ""
os.environ["SUPABASE_SERVICE_ROLE_KEY"] = ""

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
