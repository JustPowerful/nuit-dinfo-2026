# DocAgent : assistant documentaire multi-agents

Défi **Quicky Prime** (Nuit de l'Info) : une application web qui **analyse, corrige, vérifie, structure et synthétise** des documents grâce à une équipe d'agents IA spécialisés.

## Fonctionnalités

| Demandé par le défi | Dans DocAgent |
|---|---|
| Soumettre du texte / importer un document | Zone de texte, bouton *Importer*, glisser-déposer (PDF, DOCX, TXT, MD) |
| Interagir en langage naturel | Onglet **Assistant** : l'Orchestrateur comprend la demande et appelle le bon agent |
| Corrections / reformulations ciblées | « Reformule le 2e paragraphe de façon plus professionnelle », « Simplifie… » |
| Détecter incohérences et infos manquantes | **Vérificateur** = IA + règles automatiques (dates impossibles, chiffres contradictoires, champs « ??? », « à compléter ») |
| Synthèse structurée | Agents **Structureur** (JSON : champs, sections, actions) et **Synthèse** (résumé, points clés, recommandations) |
| Visualiser les modifications avant validation | Vue **Modifications** : diff rouge/vert dans le texte, avec Accepter / Refuser pour chaque changement |
| Exporter | PDF, DOCX, Markdown, JSON |

En plus :
- un **score de qualité** (clarté, cohérence, complétude) qui monte quand on applique les corrections ;
- une **timeline des agents en direct** (streaming SSE) : on voit chaque agent travailler ;
- un **mode RGPD** : emails, téléphones et IBAN sont remplacés par `[EMAIL_1]`, `[TEL_1]`… **avant** l'envoi au LLM, puis remis à leur place dans la réponse ;
- un **mode démo** sans clé API (règles locales), pour que l'application fonctionne toujours.

## Architecture

```
Navigateur (HTML/CSS/JS)
   │  POST /api/analyze  (flux SSE)        POST /api/chat
   ▼                                        ▼
FastAPI ──► Pipeline d'analyse            Orchestrateur (routeur d'intention)
              │                              │ corriger / reformuler / simplifier → Correcteur
              1. Gardien RGPD (local)        │ vérifier → Vérificateur
              2. Analyste                    │ résumer → Synthèse
              3. Correcteur ┐                │ structurer → Structureur
                 Vérificateur├ en parallèle  │ question → Agent Q&R
                 Structureur ┘
              4. Synthèse (utilise les problèmes trouvés)
                       │
                       ▼
            LLM compatible OpenAI (Groq, Mistral, OpenAI, Ollama…)
```

**Choix techniques**
- **Un agent = un rôle + un prompt + un format JSON imposé.** Les sorties en JSON sont faciles à afficher et à valider.
- **Corrections vérifiées** : on garde seulement celles dont l'extrait `original` existe vraiment dans le texte. Les hallucinations sont donc filtrées et chaque correction peut s'appliquer en un clic.
- **Hybride IA + règles** : les règles locales (dates, chiffres, champs vides) sont fiables à 100 % et marchent même si le LLM échoue ; le LLM trouve ce qui demande de comprendre le texte (ex. : 300 € + 350 € > budget de 500 €).
- **Parallélisme** (`asyncio`) : le Correcteur, le Vérificateur et le Structureur tournent en même temps, ce qui divise le temps d'attente.
- **Orchestrateur codé à la main** plutôt qu'un framework : c'est plus simple à expliquer, et il n'y a aucune « magie » cachée.

**Technologies** : Python 3.11+, FastAPI, SDK `openai` (client compatible), pypdf, python-docx, reportlab ; frontend en HTML/CSS/JS sans framework, servi par FastAPI (un seul déploiement).

```
backend/
  main.py     routes de l'API
  agents.py   les 6 agents, le pipeline, l'orchestrateur, le mode démo
  llm.py      client LLM unique (JSON)
  files.py    import / export
frontend/     index.html, style.css, app.js
demo/         document_piege.txt (document plein d'erreurs pour la démo)
```

## Lancer en local

```bash
pip install -r requirements.txt
cp .env.example .env        # puis mettre la clé API (facultatif)
uvicorn backend.main:app --reload
```
Puis ouvrir http://localhost:8000. Pour la démo, cliquer sur **Exemple**, puis sur **Analyser**.

Clé gratuite : [Groq](https://console.groq.com/keys). Pour un argument RGPD plus fort, utiliser Mistral (hébergé en Europe) en changeant `LLM_BASE_URL` et `LLM_MODEL`.

## Déploiement (démo en ligne)

- **Render** : New Web Service → Build `pip install -r requirements.txt` → Start `uvicorn backend.main:app --host 0.0.0.0 --port $PORT` → ajouter `LLM_API_KEY` dans les variables d'environnement.
- **Hugging Face Spaces** : créer un Space de type *Docker* et pousser le dépôt (le `Dockerfile` écoute sur le port 7860), puis ajouter `LLM_API_KEY` dans les *Secrets*.

## Intégration au projet principal

DocAgent expose une API REST avec CORS ouvert. Le projet de la Nuit de l'Info peut donc l'appeler directement :

```js
const res = await fetch("https://VOTRE-DOCAGENT/api/v1/process", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ text: rapportGenere, rgpd: true })
});
const { corrector, verifier, structurer, synthesizer } = await res.json();
```

| Endpoint | Rôle |
|---|---|
| `POST /api/v1/process` | Pipeline complet, réponse JSON unique |
| `POST /api/analyze` | Pipeline en streaming (événements SSE) |
| `POST /api/chat` | `{text, message, history}` → réponse de l'orchestrateur |
| `POST /api/upload` | Fichier → texte |
| `POST /api/export` | `{format: pdf|docx|md|json, text, synthese, structure}` |

La documentation interactive est disponible sur `/docs` (Swagger, générée par FastAPI).

## Scénario de démo (2 min)

1. **Exemple** → **Analyser** : les agents s'allument un par un et le score s'affiche.
2. Vue **Modifications** : les fautes apparaissent en rouge/vert → **Tout accepter** → le score monte.
3. Onglet **Cohérence** : date du 32/03, 12 vs 15 membres, budget dépassé, champs vides.
4. **Corriger avec l'IA** sur un problème → l'assistant propose une modification.
5. **Assistant** : « Reformule le 2e paragraphe de façon plus professionnelle ».
6. **Structure** (JSON) → **Exporter PDF**.
