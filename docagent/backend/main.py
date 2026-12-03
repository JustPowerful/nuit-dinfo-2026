"""API DocAgent (FastAPI). Lancer depuis la racine du projet :
    uvicorn backend.main:app --reload
"""
import json
from pathlib import Path

from fastapi import FastAPI, File, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import Response, StreamingResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

from . import agents, files
from . import llm
from .llm import ENV_FILE, ENV_FOUND, MOCK, test_connection

app = FastAPI(title="DocAgent", description="Assistant documentaire multi-agents")
# CORS ouvert : le projet principal de la Nuit de l'Info peut appeler l'API depuis son propre site
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"])


class AnalyzeIn(BaseModel):
    text: str
    rgpd: bool = True


class ChatIn(BaseModel):
    text: str
    message: str
    history: list[dict] = []
    rgpd: bool = True


class ExportIn(BaseModel):
    format: str
    text: str
    titre: str = "Document"
    synthese: dict | None = None
    structure: dict | None = None


@app.get("/api/health")
def health():
    return {"ok": True, "mode": "demo" if MOCK else "llm", "model": None if MOCK else llm.MODEL,
            "env_file": str(ENV_FILE), "env_found": ENV_FOUND}


@app.get("/api/test-llm")
async def test_llm():
    """Ouvre http://localhost:8000/api/test-llm pour vérifier la connexion à Groq."""
    return await test_connection()


@app.post("/api/upload")
async def upload(file: UploadFile = File(...)):
    data = await file.read()
    if len(data) > 5_000_000:
        raise HTTPException(413, "Fichier trop gros (5 Mo max).")
    try:
        return {"filename": file.filename, "text": files.extract_text(file.filename or "", data)}
    except ValueError as e:
        raise HTTPException(400, str(e))


@app.post("/api/analyze")
async def analyze(body: AnalyzeIn):
    """Pipeline complet, résultats envoyés en direct (Server-Sent Events)."""
    async def stream():
        async for event in agents.run_pipeline(body.text, body.rgpd):
            yield f"data: {json.dumps(event, ensure_ascii=False)}\n\n"
    return StreamingResponse(stream(), media_type="text/event-stream")


@app.post("/api/v1/process")
async def process(body: AnalyzeIn):
    """Version simple (un seul JSON) pour intégrer DocAgent dans le projet principal."""
    result = {}
    async for event in agents.run_pipeline(body.text, body.rgpd):
        if event.get("agent"):
            result[event["agent"]] = event.get("result") if event["status"] == "done" else {"erreur": event.get("error")}
    return result


@app.post("/api/chat")
async def chat(body: ChatIn):
    try:
        return await agents.orchestrate_chat(body.text, body.message, body.history, body.rgpd)
    except Exception as e:
        raise HTTPException(502, f"Erreur de l'assistant : {e}")


@app.post("/api/export")
def export(body: ExportIn):
    try:
        data, mime, ext = files.export(body.format, body.titre, body.text, body.synthese, body.structure)
    except ValueError as e:
        raise HTTPException(400, str(e))
    return Response(data, media_type=mime, headers={"Content-Disposition": f'attachment; filename="docagent.{ext}"'})


app.mount("/", StaticFiles(directory=Path(__file__).parent.parent / "frontend", html=True), name="frontend")
