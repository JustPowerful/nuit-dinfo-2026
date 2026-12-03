"""Client LLM unique, compatible OpenAI (Groq, Mistral, OpenAI, Ollama...).

Sans clé API -> MODE DEMO : les agents utilisent des règles locales,
ce qui permet de tester l'interface sans rien configurer.
"""
import json
import os
import re
from pathlib import Path

from dotenv import load_dotenv
from openai import AsyncOpenAI

# On cherche le .env à la racine du projet (dossier docagent), quel que soit l'endroit d'où on lance
ENV_FILE = Path(__file__).resolve().parent.parent / ".env"
ENV_FOUND = ENV_FILE.exists()
load_dotenv(ENV_FILE, override=True)

BASE_URL = os.getenv("LLM_BASE_URL", "").strip() or "https://api.groq.com/openai/v1"
API_KEY = os.getenv("LLM_API_KEY", "").strip().strip('"').strip("'")
MODEL = os.getenv("LLM_MODEL", "").strip() or "openai/gpt-oss-120b"
# Si le modèle n'existe plus (Groq retire souvent des modèles), on prend le premier disponible de cette liste
PREFERRED = ["openai/gpt-oss-120b", "openai/gpt-oss-20b", "qwen/qwen3.8-27b", "mistral-small-latest", "gpt-4o-mini"]

client = AsyncOpenAI(base_url=BASE_URL, api_key=API_KEY) if API_KEY else None
MOCK = client is None

# Message clair dans le terminal au démarrage
if MOCK:
    print(f"\n⚠️  MODE DÉMO : aucune clé API trouvée.\n"
          f"   Fichier .env attendu ici : {ENV_FILE}  ({'trouvé' if ENV_FOUND else 'INTROUVABLE'})\n"
          f"   Il doit contenir : LLM_API_KEY=gsk_...\n")
else:
    print(f"\n✅ Mode IA activé : {MODEL} ({BASE_URL})\n")

MAX_CHARS = 12000  # on coupe les documents trop longs pour rester rapide


# Modèle de secours (limites gratuites plus larges chez Groq) si le modèle principal est saturé
FALLBACK_MODEL = os.getenv("LLM_FALLBACK_MODEL", "").strip() or (
    "openai/gpt-oss-20b" if "groq.com" in BASE_URL else "")


def explain_error(e: Exception) -> str:
    """Traduit les erreurs de l'API en message clair (affiché dans l'interface)."""
    import openai
    detail = str(e)[:200]
    if isinstance(e, openai.AuthenticationError):
        return "Clé API refusée (401) : vérifie LLM_API_KEY dans le .env (clé complète, sans espace)."
    if isinstance(e, openai.RateLimitError):
        return "Limite gratuite Groq atteinte (429) : attends 1 minute puis relance."
    if isinstance(e, openai.NotFoundError):
        return f"Modèle introuvable (404) : vérifie LLM_MODEL. Détail : {detail}"
    if isinstance(e, openai.APITimeoutError):
        return "Groq met trop de temps à répondre (timeout)."
    if isinstance(e, openai.APIConnectionError):
        return "Impossible de joindre Groq : connexion internet, pare-feu (wifi de la fac ?), VPN ou antivirus."
    if isinstance(e, openai.APIStatusError):
        return f"Erreur de l'API ({e.status_code}) : {detail}"
    return f"{type(e).__name__} : {detail}"


async def _call(model, system, user, temperature, json_mode):
    kwargs = {"response_format": {"type": "json_object"}} if json_mode else {}
    if "gpt-oss" in model:
        kwargs["extra_body"] = {"reasoning_effort": "low"}  # réfléchit moins longtemps -> plus rapide
    resp = await client.chat.completions.create(
        model=model, temperature=temperature, timeout=40, **kwargs,
        messages=[
            {"role": "system", "content": system + "\nRéponds UNIQUEMENT avec un objet JSON valide."},
            {"role": "user", "content": user},
        ],
    )
    return resp.choices[0].message.content or "{}"


async def ask_json(system: str, user: str, temperature: float = 0.2) -> dict:
    """Envoie un prompt et renvoie la réponse du LLM sous forme de dict JSON."""
    import openai
    try:
        content = await _call(MODEL, system, user, temperature, json_mode=True)
    except openai.BadRequestError:
        # le modèle a parfois du mal avec le "mode JSON" : on réessaie sans
        try:
            content = await _call(MODEL, system, user, temperature, json_mode=False)
        except Exception as e:
            raise RuntimeError(explain_error(e)) from e
    except openai.NotFoundError as e:
        # modèle retiré : on en choisit un autre automatiquement puis on réessaie
        if not await pick_available_model():
            raise RuntimeError(explain_error(e)) from e
        return await ask_json(system, user, temperature)
    except openai.RateLimitError as e:
        if not FALLBACK_MODEL:
            raise RuntimeError(explain_error(e)) from e
        print(f"⚠️  {MODEL} saturé, essai avec {FALLBACK_MODEL}")
        try:
            content = await _call(FALLBACK_MODEL, system, user, temperature, json_mode=True)
        except Exception as e2:
            raise RuntimeError(explain_error(e2)) from e2
    except Exception as e:
        raise RuntimeError(explain_error(e)) from e

    try:
        return json.loads(content)
    except json.JSONDecodeError:
        match = re.search(r"\{.*\}", content, re.S)
        return json.loads(match.group(0)) if match else {}


async def pick_available_model() -> bool:
    """Choisit un modèle qui existe vraiment chez le fournisseur. Renvoie True si le modèle a changé."""
    global MODEL
    try:
        available = [m.id for m in (await client.models.list()).data]
    except Exception:
        return False
    choice = next((m for m in PREFERRED if m in available), None) or next(
        (m for m in available if any(k in m for k in ("gpt-oss", "qwen", "llama", "mistral", "gpt"))
         and not any(k in m for k in ("whisper", "guard", "tts", "orpheus", "safeguard"))), None)
    if not choice or choice == MODEL:
        return False
    print(f"🔁 Le modèle {MODEL} n'existe plus, j'utilise {choice} (mets LLM_MODEL={choice} dans le .env)")
    MODEL = choice
    return True


async def test_connection() -> dict:
    """Petit appel pour diagnostiquer la connexion au LLM (route /api/test-llm)."""
    if MOCK:
        return {"ok": False, "mode": "demo", "erreur": f"Aucune clé API chargée (fichier attendu : {ENV_FILE})"}
    try:
        r = await ask_json("Tu es un test.", 'Renvoie {"ok": true}')
        return {"ok": True, "modele": MODEL, "reponse": r, "cle": API_KEY[:7] + "…" + API_KEY[-4:]}
    except Exception as e:
        return {"ok": False, "modele": MODEL, "erreur": str(e), "cle": API_KEY[:7] + "…" + API_KEY[-4:]}


def doc_block(text: str) -> str:
    return f"<document>\n{text[:MAX_CHARS]}\n</document>"
