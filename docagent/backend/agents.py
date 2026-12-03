"""Les agents de DocAgent + l'orchestrateur.

Pipeline d'analyse :
    Gardien RGPD -> Analyste -> (Correcteur | Vérificateur | Structureur en parallèle) -> Synthèse

Chat : l'Orchestrateur lit la demande en langage naturel et appelle le bon agent.
"""
import asyncio
import datetime
import re
import time
from collections import Counter, defaultdict

from .llm import MOCK, ask_json, doc_block

AGENTS = [
    {"id": "privacy", "nom": "Gardien RGPD", "role": "Masque les données personnelles avant l'envoi au LLM"},
    {"id": "analyst", "nom": "Analyste", "role": "Comprend le type, la structure et le ton du document"},
    {"id": "corrector", "nom": "Correcteur", "role": "Orthographe, grammaire, style, simplification"},
    {"id": "verifier", "nom": "Vérificateur", "role": "Contradictions, incohérences, informations manquantes"},
    {"id": "structurer", "nom": "Structureur", "role": "Transforme le texte en données organisées"},
    {"id": "synthesizer", "nom": "Synthèse", "role": "Résumé, points clés et recommandations"},
]


# ---------------------------------------------------------------- RGPD
EMAIL = re.compile(r"[\w.+-]+@[\w-]+(?:\.[\w-]+)+")
PHONE = re.compile(
    r"(?:\+33[\s.-]?|\b0)[1-9](?:[\s.-]?\d{2}){4}\b"      # France
    r"|(?:\+216[\s.-]?)?\b\d{2}[\s.]\d{3}[\s.]\d{3}\b"     # Tunisie
)
IBAN = re.compile(r"\b[A-Z]{2}\d{2}(?:\s?[A-Z0-9]{4}){3,7}\b")


def mask(text: str):
    """Remplace les données personnelles par des balises [EMAIL_1], [TEL_1]..."""
    mapping, counters = {}, Counter()

    def replacer(kind):
        def repl(m):
            value = m.group(0)
            for tag, v in mapping.items():
                if v == value:
                    return tag
            counters[kind] += 1
            tag = f"[{kind}_{counters[kind]}]"
            mapping[tag] = value
            return tag
        return repl

    for kind, pattern in (("EMAIL", EMAIL), ("IBAN", IBAN), ("TEL", PHONE)):
        text = pattern.sub(replacer(kind), text)
    return text, mapping


def unmask(obj, mapping):
    """Remet les vraies valeurs à la place des balises dans la réponse des agents."""
    if not mapping:
        return obj
    if isinstance(obj, str):
        for tag, value in mapping.items():
            obj = obj.replace(tag, value)
        return obj
    if isinstance(obj, list):
        return [unmask(x, mapping) for x in obj]
    if isinstance(obj, dict):
        return {k: unmask(v, mapping) for k, v in obj.items()}
    return obj


# ---------------------------------------------------------------- Analyste
ANALYST_PROMPT = """Tu es l'Agent Analyste de DocAgent. Tu analyses un document pour comprendre sa nature.
Format JSON :
{"type_document": "rapport | compte rendu | formulaire | fiche | courrier | article | autre",
 "sujet": "une phrase",
 "langue": "fr",
 "ton": "formel | neutre | familier",
 "public_cible": "qui va lire ce document",
 "lisibilite": "facile | moyenne | difficile",
 "sections": [{"titre": "...", "resume": "une phrase"}]}"""


async def analyst(text):
    if MOCK:
        await asyncio.sleep(0.5)
        return mock_analyst(text)
    return await ask_json(ANALYST_PROMPT, doc_block(text))


# ---------------------------------------------------------------- Correcteur
CORRECTOR_PROMPT = """Tu es l'Agent Correcteur de DocAgent, un relecteur professionnel.
Tu proposes des corrections précises : orthographe, grammaire, conjugaison, ponctuation, style, simplification.
Règles STRICTES :
- "original" doit être copié EXACTEMENT depuis le document (mêmes accents, majuscules, ponctuation).
- "original" est court : de quelques mots à une phrase, jamais un paragraphe entier.
- Ne modifie jamais les balises comme [EMAIL_1] ou [TEL_1].
- Ne change pas le sens et n'invente pas d'informations.
- Si la consigne demande de corriger une erreur de fond (date impossible, chiffre contradictoire,
  information manquante) et que la bonne valeur n'est pas connue, propose quand même la valeur la plus
  probable d'après le contexte (ex. 32/03/2026 -> 31/03/2026), ou remplace par "[à vérifier : ...]",
  et explique ton choix. Ne réponds jamais avec une liste vide dans ce cas.
- Maximum 25 corrections, les plus utiles d'abord.
Format JSON :
{"message": "une phrase pour l'utilisateur",
 "corrections": [{"original": "...", "suggestion": "...",
   "type": "orthographe | grammaire | ponctuation | style | simplification | reformulation",
   "explication": "phrase courte"}]}"""


async def corrector(text, consigne=None, cible=None):
    if MOCK:
        await asyncio.sleep(0.8)
        return mock_corrector(text, consigne)
    user = doc_block(text)
    if consigne:
        user += f"\n\nConsigne de l'utilisateur : {consigne}"
    if cible:
        user += f"\nPartie visée : {cible}"
    return await ask_json(CORRECTOR_PROMPT, user)


def keep_valid_corrections(result, text):
    """On garde seulement les corrections applicables (l'extrait existe vraiment)."""
    seen, valid = set(), []
    for c in result.get("corrections", []) or []:
        orig, sugg = (c.get("original") or ""), (c.get("suggestion") or "")
        if orig and orig in text and orig != sugg and orig not in seen:
            seen.add(orig)
            valid.append({"original": orig, "suggestion": sugg,
                          "type": c.get("type", "style"), "explication": c.get("explication", "")})
    result["corrections"] = valid
    return result


# ---------------------------------------------------------------- Vérificateur
VERIFIER_PROMPT = """Tu es l'Agent Vérificateur de DocAgent. Tu cherches les problèmes de FOND, pas les fautes :
- contradictions (un chiffre, une date ou un fait différent à deux endroits),
- incohérences (calculs faux, dates impossibles, ordre chronologique illogique),
- informations manquantes (champ vide, élément attendu pour ce type de document mais absent).
Pour chaque problème, cite l'extrait exact concerné et explique simplement.
Format JSON :
{"problemes": [{"type": "contradiction | incoherence | manquant",
  "gravite": "haute | moyenne | faible",
  "extrait": "texte exact du document (ou vide si l'info est absente)",
  "explication": "...", "suggestion": "..."}]}"""

DATE = re.compile(r"\b(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})\b")
NUM_NOUN = re.compile(r"\b(\d+)\s+(membres|participants|personnes|élèves|étudiants|invités|salariés|jours)\b", re.I)
MISSING = re.compile(r"\?{2,}|\bTODO\b|\bà compléter\b|\bà définir\b|\bTBD\b|\bX{2,}\b", re.I)


def line_of(text, pos):
    start = text.rfind("\n", 0, pos) + 1
    end = text.find("\n", pos)
    return text[start: end if end != -1 else len(text)].strip()


def sentence_of(text, pos):
    start = max(text.rfind(c, 0, pos) for c in ".!?\n") + 1
    ends = [i for i in (text.find(c, pos) for c in ".!?\n") if i != -1]
    return text[start: min(ends) + 1 if ends else len(text)].strip()


def rule_checks(text):
    """Vérifications déterministes : fiables à 100 %, elles complètent le LLM."""
    issues = []
    for m in DATE.finditer(text):
        d, mo, y = map(int, m.groups())
        y = y + 2000 if y < 100 else y
        try:
            datetime.date(y, mo, d)
        except ValueError:
            issues.append({"type": "incoherence", "gravite": "haute", "extrait": m.group(0),
                           "explication": f"La date {m.group(0)} n'existe pas.",
                           "suggestion": "Corriger la date.", "source": "règle"})

    numbers, excerpts = defaultdict(set), defaultdict(list)
    for m in NUM_NOUN.finditer(text):
        noun = m.group(2).lower()
        numbers[noun].add(m.group(1))
        excerpts[noun].append(sentence_of(text, m.start()))
    for noun, nums in numbers.items():
        if len(nums) > 1:
            issues.append({"type": "contradiction", "gravite": "haute",
                           "extrait": " … ".join(dict.fromkeys(excerpts[noun])),
                           "explication": f"Le nombre de {noun} change dans le document : {', '.join(sorted(nums, key=int))}.",
                           "suggestion": "Utiliser le même chiffre partout.", "source": "règle"})

    for m in MISSING.finditer(text):
        issues.append({"type": "manquant", "gravite": "moyenne", "extrait": line_of(text, m.start()),
                       "explication": f"Information non renseignée (« {m.group(0)} »).",
                       "suggestion": "Compléter cette information.", "source": "règle"})
    return issues


async def verifier(text):
    if MOCK:
        await asyncio.sleep(1.0)
        return {"problemes": []}
    return await ask_json(VERIFIER_PROMPT, doc_block(text))


def merge_issues(llm_issues, rules):
    merged, seen = [], set()
    for issue in rules + (llm_issues or []):
        key = (issue.get("extrait") or issue.get("explication", ""))[:60].lower()
        if key in seen:
            continue
        seen.add(key)
        issue.setdefault("source", "IA")
        merged.append(issue)
    return merged


# ---------------------------------------------------------------- Structureur
STRUCTURER_PROMPT = """Tu es l'Agent Structureur de DocAgent. Tu transformes un texte libre en données organisées.
N'invente rien : si une information manque, mets-la dans "donnees_manquantes".
Format JSON :
{"titre": "...", "type": "...",
 "champs": {"Nom du champ": "valeur"},
 "sections": [{"titre": "...", "contenu": "..."}],
 "actions": [{"action": "...", "responsable": "...", "echeance": "..."}],
 "donnees_manquantes": ["..."]}"""


async def structurer(text):
    if MOCK:
        await asyncio.sleep(0.7)
        return mock_structurer(text)
    return await ask_json(STRUCTURER_PROMPT, doc_block(text))


# ---------------------------------------------------------------- Synthèse
SYNTH_PROMPT = """Tu es l'Agent Synthèse de DocAgent. Tu produis une synthèse claire et exploitable.
Tu reçois aussi la liste des problèmes trouvés par le Vérificateur : utilise-la pour les recommandations.
Format JSON :
{"resume": "3 à 4 phrases",
 "points_cles": ["... (6 max)"],
 "recommandations": ["... (5 max)"]}"""


async def synthesizer(text, problemes=None):
    if MOCK:
        await asyncio.sleep(0.5)
        return mock_synthesizer(text, problemes or [])
    issues = "\n".join(f"- {p.get('explication')}" for p in (problemes or [])) or "aucun"
    return await ask_json(SYNTH_PROMPT, doc_block(text) + f"\n\nProblèmes détectés :\n{issues}")


# ---------------------------------------------------------------- Pipeline complet
async def timed(agent_id, coro):
    t = time.perf_counter()
    try:
        result = await coro
        return {"agent": agent_id, "status": "done", "result": result,
                "ms": int((time.perf_counter() - t) * 1000)}
    except Exception as e:  # un agent qui plante ne bloque pas les autres
        print(f"❌ Agent {agent_id} : {e}")
        return {"agent": agent_id, "status": "error", "error": str(e)[:300],
                "ms": int((time.perf_counter() - t) * 1000)}


async def run_pipeline(text: str, rgpd: bool = True):
    """Générateur d'événements (envoyés en direct au navigateur)."""
    start = time.perf_counter()
    yield {"type": "start", "agents": AGENTS, "mode": "demo" if MOCK else "llm"}

    # 1. Gardien RGPD (local, aucun appel externe)
    yield {"agent": "privacy", "status": "running"}
    masked, mapping = mask(text) if rgpd else (text, {})
    kinds = Counter(tag.strip("[]").split("_")[0] for tag in mapping)
    yield {"agent": "privacy", "status": "done", "ms": 1,
           "result": {"actif": rgpd, "masques": len(mapping), "types": dict(kinds)}}

    # 2. Analyste
    yield {"agent": "analyst", "status": "running"}
    event = await timed("analyst", analyst(masked))
    event["result"] = unmask(event.get("result"), mapping)
    yield event

    # 3. Correcteur, Vérificateur, Structureur en parallèle
    for a in ("corrector", "verifier", "structurer"):
        yield {"agent": a, "status": "running"}
    tasks = [asyncio.create_task(timed("corrector", corrector(masked))),
             asyncio.create_task(timed("verifier", verifier(masked))),
             asyncio.create_task(timed("structurer", structurer(masked)))]
    problemes = []
    for future in asyncio.as_completed(tasks):
        event = await future
        result = unmask(event.get("result"), mapping)
        if event["agent"] == "corrector" and result:
            result = keep_valid_corrections(result, text)
        if event["agent"] == "verifier":
            result = {"problemes": merge_issues((result or {}).get("problemes"), rule_checks(text))}
            problemes = result["problemes"]
            event["status"] = "done"  # les règles locales marchent même si le LLM échoue
            event.pop("error", None)
        event["result"] = result
        yield event

    # 4. Synthèse (utilise les problèmes trouvés)
    yield {"agent": "synthesizer", "status": "running"}
    event = await timed("synthesizer", synthesizer(masked, problemes))
    event["result"] = unmask(event.get("result"), mapping)
    yield event

    yield {"type": "done", "ms": int((time.perf_counter() - start) * 1000)}


# ---------------------------------------------------------------- Orchestrateur (chat)
ROUTER_PROMPT = """Tu es l'Orchestrateur de DocAgent. Tu lis la demande de l'utilisateur sur son document
et tu choisis l'agent à appeler.
- "corriger" : corriger des fautes
- "reformuler" : réécrire une partie (plus pro, plus court, autre ton...)
- "simplifier" : rendre plus facile à lire
- "verifier" : chercher contradictions, incohérences, infos manquantes
- "resumer" : faire une synthèse
- "structurer" : extraire des données organisées
- "question" : question sur le contenu du document
Format JSON : {"intention": "...", "cible": "partie du document visée, ou vide"}"""

QA_PROMPT = """Tu es l'assistant de DocAgent. Réponds à la question de l'utilisateur en t'appuyant UNIQUEMENT
sur le document. Si la réponse n'y est pas, dis-le. Réponds en français, de façon courte.
Format JSON : {"reponse": "..."}"""


async def route(message, history):
    if MOCK:
        m = message.lower()
        for words, intent in ((("résum", "synth"), "resumer"), (("vérifi", "incohéren", "contradic", "manqu"), "verifier"),
                              (("simplif",), "simplifier"), (("reformul", "réécri", "professionnel"), "reformuler"),
                              (("structur", "json", "tableau"), "structurer"), (("corrig", "faute"), "corriger")):
            if any(w in m for w in words):
                return {"intention": intent, "cible": ""}
        return {"intention": "question", "cible": ""}
    past = "\n".join(f"{h.get('role')}: {h.get('content')}" for h in history[-6:])
    return await ask_json(ROUTER_PROMPT, f"Historique :\n{past}\n\nDemande : {message}")


async def orchestrate_chat(text, message, history, rgpd=True):
    masked, mapping = mask(text) if rgpd else (text, {})
    routing = await route(message, history)
    intent = routing.get("intention", "question")
    out = {"intention": intent, "agents": ["Orchestrateur"]}

    if intent in ("corriger", "reformuler", "simplifier"):
        res = keep_valid_corrections(unmask(await corrector(masked, message, routing.get("cible")), mapping), text)
        out["agents"].append("Correcteur")
        out["corrections"] = res["corrections"]
        n = len(res["corrections"])
        out["message"] = res.get("message") or (
            f"{n} modification(s) proposée(s). Vérifie-les avant de valider." if n else "Je n'ai rien trouvé à modifier.")
        if MOCK and not n:
            out["message"] = ("⚠️ Mode démo (aucune clé API chargée) : je ne corrige que quelques fautes connues. "
                              "Ajoute LLM_API_KEY dans le fichier .env puis redémarre le serveur.")
    elif intent == "verifier":
        res = unmask(await verifier(masked), mapping)
        out["agents"].append("Vérificateur")
        out["problemes"] = merge_issues(res.get("problemes"), rule_checks(text))
        out["message"] = f"{len(out['problemes'])} problème(s) de cohérence détecté(s)."
    elif intent == "resumer":
        out["agents"].append("Synthèse")
        out["synthese"] = unmask(await synthesizer(masked, rule_checks(text)), mapping)
        out["message"] = out["synthese"].get("resume", "")
    elif intent == "structurer":
        out["agents"].append("Structureur")
        out["structure"] = unmask(await structurer(masked), mapping)
        out["message"] = "Données structurées mises à jour (onglet Structure)."
    else:
        if MOCK:
            out["message"] = (f"Mode démo : le document contient {len(text.split())} mots. "
                              "Ajoute une clé API LLM pour poser des questions libres.")
        else:
            past = "\n".join(f"{h.get('role')}: {h.get('content')}" for h in history[-6:])
            res = await ask_json(QA_PROMPT, doc_block(masked) + f"\n\nHistorique :\n{past}\n\nQuestion : {message}")
            out["message"] = unmask(res.get("reponse", ""), mapping)
    return out


# ---------------------------------------------------------------- Mode démo (sans clé API)
KEY_VALUE = re.compile(r"^\s*([A-ZÀ-Üa-zà-ü][^:\n]{1,40}?)\s*:\s*(.+)$", re.M)
COMMON_ERRORS = [
    ("Malgrés", "Malgré", "orthographe", "« Malgré » ne prend jamais de s."),
    ("malgrés", "malgré", "orthographe", "« Malgré » ne prend jamais de s."),
    ("a commencer", "a commencé", "conjugaison", "Après l'auxiliaire avoir, on utilise le participe passé."),
    ("nouriture", "nourriture", "orthographe", "Nourriture s'écrit avec deux r."),
    ("evenement", "événement", "orthographe", "Accents manquants."),
    ("parmis", "parmi", "orthographe", "« Parmi » ne prend pas de s."),
    ("quelque soit", "quel que soit", "grammaire", "« Quel que soit » s'écrit en deux mots."),
    ("developpement", "développement", "orthographe", "Accent manquant."),
    ("apeller", "appeler", "orthographe", "Appeler prend deux p."),
    ("language", "langage", "orthographe", "En français : langage."),
    ("connection", "connexion", "orthographe", "En français : connexion."),
    ("sa a été", "ça a été", "orthographe", "Ici, « ça » = cela."),
]


def mock_analyst(text):
    low = text.lower()
    kinds = [("compte rendu", "compte rendu"), ("rapport", "rapport"), ("formulaire", "formulaire"), ("facture", "facture")]
    doc_type = next((t for k, t in kinds if k in low), "document informatif")
    words = len(text.split())
    return {"type_document": doc_type, "sujet": (text.strip().splitlines() or [""])[0][:100],
            "langue": "fr", "ton": "neutre", "public_cible": "membres de l'équipe",
            "lisibilite": "facile" if words < 300 else "moyenne",
            "sections": [{"titre": k.strip(), "resume": v.strip()[:80]} for k, v in KEY_VALUE.findall(text)][:8]}


def mock_corrector(text, consigne=None):
    if consigne and not any(w in consigne.lower() for w in ("corrig", "faute")):
        return {"message": "Mode démo : la reformulation demande une clé API LLM (voir README).", "corrections": []}
    found = [{"original": w, "suggestion": r, "type": t, "explication": e}
             for w, r, t, e in COMMON_ERRORS if re.search(rf"\b{re.escape(w)}\b", text)]
    return {"corrections": found}


def mock_structurer(text):
    pairs = KEY_VALUE.findall(text)
    lines = [l for l in text.strip().splitlines() if l.strip()]
    return {"titre": lines[0].strip() if lines else "Document", "type": mock_analyst(text)["type_document"],
            "champs": {k.strip(): v.strip() for k, v in pairs if len(v) < 60},
            "sections": [{"titre": k.strip(), "contenu": v.strip()} for k, v in pairs if len(v) >= 60],
            "actions": [], "donnees_manquantes": [line_of(text, m.start()) for m in MISSING.finditer(text)]}


def mock_synthesizer(text, problemes):
    sentences = re.split(r"(?<=[.!?])\s+", " ".join(l for l in text.splitlines() if len(l) > 60))
    return {"resume": " ".join(sentences[:3]) or text[:300],
            "points_cles": [f"{k.strip()} : {v.strip()}" for k, v in KEY_VALUE.findall(text)][:5],
            "recommandations": [p["suggestion"] + " — " + p["explication"] for p in problemes][:5]}
