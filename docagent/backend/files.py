"""Import (PDF, DOCX, TXT, MD) et export (PDF, DOCX, Markdown, JSON)."""
import io
import json
from xml.sax.saxutils import escape


def extract_text(filename: str, data: bytes) -> str:
    name = filename.lower()
    if name.endswith(".pdf"):
        from pypdf import PdfReader
        return "\n".join(page.extract_text() or "" for page in PdfReader(io.BytesIO(data)).pages).strip()
    if name.endswith(".docx"):
        from docx import Document
        return "\n".join(p.text for p in Document(io.BytesIO(data)).paragraphs).strip()
    if name.endswith((".txt", ".md", ".csv", ".json", ".html")):
        return data.decode("utf-8", errors="replace").strip()
    raise ValueError("Format non supporté (PDF, DOCX, TXT ou MD).")


def build_blocks(titre, text, synthese, structure):
    """Une liste de blocs (type, contenu) commune à tous les formats d'export."""
    blocks = [("h1", titre)]
    if synthese:
        blocks.append(("h2", "Synthèse"))
        if synthese.get("resume"):
            blocks.append(("p", synthese["resume"]))
        if synthese.get("points_cles"):
            blocks.append(("h3", "Points clés"))
            blocks += [("li", p) for p in synthese["points_cles"]]
        if synthese.get("recommandations"):
            blocks.append(("h3", "Recommandations"))
            blocks += [("li", r) for r in synthese["recommandations"]]
    if structure and structure.get("champs"):
        blocks.append(("h2", "Informations clés"))
        blocks += [("li", f"{k} : {v}") for k, v in structure["champs"].items()]
    if structure and structure.get("actions"):
        blocks.append(("h2", "Actions"))
        blocks += [("li", " — ".join(str(a.get(k, "")) for k in ("action", "responsable", "echeance") if a.get(k)))
                   for a in structure["actions"]]
    blocks.append(("h2", "Document final"))
    blocks += [("p", para) for para in text.split("\n") if para.strip()]
    return blocks


def export(fmt, titre, text, synthese=None, structure=None):
    if fmt == "json":
        data = {"titre": titre, "document": text, "synthese": synthese, "structure": structure}
        return json.dumps(data, ensure_ascii=False, indent=2).encode(), "application/json", "json"

    blocks = build_blocks(titre, text, synthese, structure)

    if fmt == "md":
        prefix = {"h1": "# ", "h2": "\n## ", "h3": "\n### ", "li": "- ", "p": ""}
        md = "\n".join(prefix[k] + v + ("\n" if k == "p" else "") for k, v in blocks)
        return md.encode(), "text/markdown", "md"

    if fmt == "docx":
        from docx import Document
        doc = Document()
        for kind, value in blocks:
            if kind in ("h1", "h2", "h3"):
                doc.add_heading(value, level=int(kind[1]) - 1 or 0)
            elif kind == "li":
                doc.add_paragraph(value, style="List Bullet")
            else:
                doc.add_paragraph(value)
        buf = io.BytesIO()
        doc.save(buf)
        return buf.getvalue(), "application/vnd.openxmlformats-officedocument.wordprocessingml.document", "docx"

    if fmt == "pdf":
        from reportlab.lib.pagesizes import A4
        from reportlab.lib.styles import getSampleStyleSheet
        from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer
        styles = getSampleStyleSheet()
        style = {"h1": styles["Title"], "h2": styles["Heading2"], "h3": styles["Heading3"],
                 "p": styles["BodyText"], "li": styles["BodyText"]}
        story = []
        for kind, value in blocks:
            story.append(Paragraph(("• " if kind == "li" else "") + escape(value), style[kind]))
            if kind == "p":
                story.append(Spacer(1, 4))
        buf = io.BytesIO()
        SimpleDocTemplate(buf, pagesize=A4, title=titre).build(story)
        return buf.getvalue(), "application/pdf", "pdf"

    raise ValueError("Format inconnu")
