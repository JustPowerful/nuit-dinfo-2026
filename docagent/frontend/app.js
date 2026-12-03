// ================= DocAgent — interface =================
const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

const DEMO_TEXT = `Compte rendu de la réunion du club IA

Date : 32/03/2026
Lieu : Salle B12, Faculté
Participants : 12 membres présents
Rédigé par : Sami Ben Ali (sami.benali@exemple.com, 06 12 34 56 78)

Ordre du jour : préparation de la Nuit de l'Info, budget de l'evenement, communication.

La réunion a commencer à 18h. Les 15 membres présents ont validé le thème du hackathon. Malgrés quelques retards dans l'organisation, l'équipe reste très motivée et chacun a pris une mission.

Budget : le budget total est de 500 €. La nouriture coûtera 300 € et le matériel 350 €, ce qui laisse une marge pour les imprévus.

Communication : les affiches seront imprimées par ??? et diffusées une semaine avant l'événement.

Prochaine réunion : à compléter`;

const state = { text: "", corrections: [], issues: [], analysis: null, structure: null, synthese: null, chat: [], analyzed: false, nextId: 1 };
const editor = $("#editor"), diffView = $("#diff-view");

// ---------------- helpers ----------------
async function api(path, body) {
  const res = await fetch(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).detail || res.statusText);
  return res;
}
function setText(t) { state.text = t; editor.value = t; updateStats(); }
function newDocument(t) {
  Object.assign(state, { corrections: [], issues: [], analysis: null, structure: null, synthese: null, analyzed: false });
  setText(t); showDocView("edit"); refresh();
  document.querySelectorAll("#timeline li").forEach((li) => { li.className = ""; li.removeAttribute("title"); li.querySelector("small").textContent = "en attente"; });
}
function updateStats() { if (!$("#stats")) return; const n = state.text.trim() ? state.text.trim().split(/\s+/).length : 0; $("#stats").textContent = `${n} mot${n > 1 ? "s" : ""} · ${state.text.length} caractères`; }
function addCorrections(list, source) {
  for (const c of list || []) {
    if (state.corrections.some((x) => x.status === "pending" && x.original === c.original)) continue;
    state.corrections.push({ ...c, id: state.nextId++, status: "pending", source });
  }
}
function addIssues(list) { for (const i of list || []) state.issues.push({ ...i, id: state.nextId++, resolved: false }); }

// ---------------- vue document ----------------
function showDocView(view) {
  document.querySelectorAll("#doc-tabs button").forEach((b) => b.classList.toggle("active", b.dataset.view === view));
  editor.classList.toggle("hidden", view !== "edit");
  diffView.classList.toggle("hidden", view !== "diff");
  if (view === "diff") renderDiff();
}

function renderDiff() {
  const marks = [];
  for (const c of state.corrections.filter((c) => c.status === "pending")) {
    const start = state.text.indexOf(c.original);
    if (start >= 0) marks.push({ start, end: start + c.original.length, c });
  }
  marks.sort((a, b) => a.start - b.start);
  let html = "", pos = 0;
  for (const m of marks) {
    if (m.start < pos) continue; // chevauchement : on l'affiche dans la liste seulement
    html += esc(state.text.slice(pos, m.start));
    html += `<span class="chg" data-id="${m.c.id}" title="${esc(m.c.explication)}">${wordDiff(m.c.original, m.c.suggestion)[2]}`
      + `<span class="mini"><button data-act="accept">✓ Accepter</button><button data-act="reject">✕</button></span></span>`;
    pos = m.end;
  }
  html += esc(state.text.slice(pos));
  diffView.innerHTML = html || '<div class="empty">Aucun texte.</div>';
}

// ---------------- diff mot à mot ----------------
// Compare deux phrases mot par mot : renvoie [html de l'ancienne, html de la nouvelle]
// avec les mots supprimés / ajoutés surlignés.
function wordDiff(a, b) {
  const A = a.split(/(\s+)/), B = b.split(/(\s+)/);
  const n = A.length, m = B.length;
  const L = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--)
    L[i][j] = A[i] === B[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
  let i = 0, j = 0, top = "", bottom = "", inline = "";
  while (i < n || j < m) {
    if (i < n && j < m && A[i] === B[j]) { top += esc(A[i]); bottom += esc(B[j]); inline += esc(A[i]); i++; j++; }
    else if (j < m && (i >= n || L[i][j + 1] > L[i + 1][j])) {
      bottom += B[j].trim() ? `<mark>${esc(B[j])}</mark>` : esc(B[j]);
      inline += B[j].trim() ? `<ins>${esc(B[j])}</ins>` : esc(B[j]); j++;
    } else {
      top += A[i].trim() ? `<mark>${esc(A[i])}</mark>` : esc(A[i]);
      inline += A[i].trim() ? `<del>${esc(A[i])}</del>` : esc(A[i]); i++;
    }
  }
  return [top, bottom, inline.replace(/<\/del>(\s*)<del>/g, "$1").replace(/<\/ins>(\s*)<ins>/g, "$1")];
}
function changeBlock(c) {
  const [top, bottom] = wordDiff(c.original, c.suggestion);
  return `<div class="change"><div class="old"><span class="sign">−</span><span>${top}</span></div><div class="new"><span class="sign">+</span><span>${bottom}</span></div></div>`;
}

// ---------------- corrections ----------------
function accept(id) {
  const c = state.corrections.find((x) => x.id === id);
  const i = state.text.indexOf(c.original);
  if (i < 0) { c.status = "rejected"; c.explication = "(extrait introuvable, déjà modifié)"; }
  else { setText(state.text.slice(0, i) + c.suggestion + state.text.slice(i + c.original.length)); c.status = "accepted"; }
  refresh();
}
function reject(id) { state.corrections.find((x) => x.id === id).status = "rejected"; refresh(); }

function renderCorrections() {
  const box = $("#tab-corrections");
  const pending = state.corrections.filter((c) => c.status === "pending");
  if (!state.corrections.length) { box.innerHTML = `<div class="empty">${state.analyzed ? "Aucune faute détectée 🎉" : "Lance une analyse pour voir les corrections proposées."}</div>`; return; }
  box.innerHTML = `<div class="toolbar"><span>${pending.length} en attente · ${state.corrections.filter((c) => c.status === "accepted").length} acceptée(s)</span>
    <span><button class="btn" id="accept-all">Tout accepter</button> <button class="btn" id="reject-all">Tout refuser</button></span></div>`
    + state.corrections.map((c) => `
    <div class="item ${c.status}" data-id="${c.id}">
      <div class="head"><span class="tag">${esc(c.type)}</span>${c.source === "chat" ? '<span class="tag src">via assistant</span>' : ""}
        ${c.status !== "pending" ? `<span class="tag src">${c.status === "accepted" ? "acceptée" : "refusée"}</span>` : ""}</div>
      ${changeBlock(c)}
      <p>${esc(c.explication)}</p>
      ${c.status === "pending" ? '<div class="row"><button class="yes" data-act="accept">✓ Accepter</button><button class="no" data-act="reject">✕ Refuser</button></div>' : ""}
    </div>`).join("");
  $("#accept-all")?.addEventListener("click", () => pending.forEach((c) => accept(c.id)));
  $("#reject-all")?.addEventListener("click", () => pending.forEach((c) => reject(c.id)));
}

// ---------------- cohérence ----------------
const TYPE_LABEL = { contradiction: "Contradiction", incoherence: "Incohérence", manquant: "Info manquante" };
function renderIssues() {
  const box = $("#tab-issues");
  if (!state.issues.length) { box.innerHTML = `<div class="empty">${state.analyzed ? "Aucune incohérence détectée ✅" : "Le Vérificateur affichera ici les contradictions et les informations manquantes."}</div>`; return; }
  const order = { haute: 0, moyenne: 1, faible: 2 };
  const list = [...state.issues].sort((a, b) => a.resolved - b.resolved || (order[a.gravite] ?? 3) - (order[b.gravite] ?? 3));
  box.innerHTML = list.map((i) => `
    <div class="item ${i.resolved ? "resolved" : ""}" data-id="${i.id}">
      <div class="head"><span class="tag ${esc(i.gravite)}">${esc(TYPE_LABEL[i.type] || i.type)}</span>
        <span class="tag src">gravité ${esc(i.gravite)}</span><span class="tag src">${i.source === "règle" ? "règle automatique" : "IA"}</span></div>
      ${i.extrait ? `<blockquote>${esc(i.extrait)}</blockquote>` : ""}
      <div>${esc(i.explication)}</div>
      ${i.suggestion ? `<p>💡 ${esc(i.suggestion)}</p>` : ""}
      ${i.resolved ? "" : '<div class="row"><button class="ai" data-act="fix">Corriger avec l\'IA</button><button class="yes" data-act="resolve">Marquer résolu</button></div>'}
    </div>`).join("");
}

// ---------------- structure & synthèse ----------------
function renderStructure() {
  const s = state.structure, box = $("#tab-structure");
  if (!s) { box.innerHTML = '<div class="empty">Le Structureur transformera le texte en données exploitables.</div>'; return; }
  const champs = Object.entries(s.champs || {});
  box.innerHTML = `
    <div class="meta"><span>📄 ${esc(s.type || "document")}</span><span>${esc(s.titre || "")}</span></div>
    ${champs.length ? `<h4>Champs</h4><table class="kv">${champs.map(([k, v]) => `<tr><th>${esc(k)}</th><td>${esc(typeof v === "object" ? JSON.stringify(v) : v)}</td></tr>`).join("")}</table>` : ""}
    ${(s.sections || []).length ? `<h4>Sections</h4>${s.sections.map((x) => `<div class="item"><b>${esc(x.titre)}</b><p>${esc(x.contenu)}</p></div>`).join("")}` : ""}
    ${(s.actions || []).length ? `<h4>Actions</h4><table class="kv">${s.actions.map((a) => `<tr><th>${esc(a.action)}</th><td>${esc(a.responsable || "—")} · ${esc(a.echeance || "—")}</td></tr>`).join("")}</table>` : ""}
    ${(s.donnees_manquantes || []).length ? `<h4>Données manquantes</h4><ul class="clean">${s.donnees_manquantes.map((d) => `<li>${esc(d)}</li>`).join("")}</ul>` : ""}
    <h4>JSON</h4><pre>${esc(JSON.stringify(s, null, 2))}</pre>`;
}

function renderSynthese() {
  const s = state.synthese, a = state.analysis, box = $("#tab-synthese");
  if (!s && !a) { box.innerHTML = '<div class="empty">La synthèse apparaîtra après l\'analyse.</div>'; return; }
  box.innerHTML = `
    ${a ? `<div class="meta"><span>Type : ${esc(a.type_document)}</span><span>Ton : ${esc(a.ton)}</span><span>Public : ${esc(a.public_cible)}</span><span>Lisibilité : ${esc(a.lisibilite)}</span></div>` : ""}
    ${s?.resume ? `<h4>Résumé</h4><p class="lead">${esc(s.resume)}</p>` : ""}
    ${(s?.points_cles || []).length ? `<h4>Points clés</h4><ul class="clean">${s.points_cles.map((p) => `<li>${esc(p)}</li>`).join("")}</ul>` : ""}
    ${(s?.recommandations || []).length ? `<h4>Recommandations</h4><ul class="clean">${s.recommandations.map((p) => `<li>${esc(p)}</li>`).join("")}</ul>` : ""}`;
}

// ---------------- score qualité ----------------
function computeScore() {
  const weight = { haute: 25, moyenne: 15, faible: 8 };
  const open = state.issues.filter((i) => !i.resolved);
  const pen = (types) => open.filter((i) => types.includes(i.type)).reduce((s, i) => s + (weight[i.gravite] || 10), 0);
  const clarte = Math.max(0, 100 - state.corrections.filter((c) => c.status === "pending").length * 6);
  const coherence = Math.max(0, 100 - pen(["contradiction", "incoherence"]));
  const completude = Math.max(0, 100 - pen(["manquant"]));
  return { total: Math.round((clarte + coherence + completude) / 3), clarte, coherence, completude };
}
function renderScore() {
  const s = state.analyzed ? computeScore() : null;
  $("#score").textContent = s ? s.total : "–";
  const ring = $("#ring");
  ring.style.strokeDashoffset = s ? 314 - (314 * s.total) / 100 : 314;
  ring.style.stroke = !s ? "" : s.total >= 80 ? "var(--ok)" : s.total >= 50 ? "var(--warn)" : "var(--bad)";
  $("#bars").innerHTML = [["Clarté", "clarte"], ["Cohérence", "coherence"], ["Complétude", "completude"]].map(([label, k]) =>
    `<div class="bar"><span>${label}</span><i><b style="width:${s ? s[k] : 0}%"></b></i><span>${s ? s[k] : "–"}</span></div>`).join("");
}

function refresh() {
  const pending = state.corrections.filter((c) => c.status === "pending").length;
  $("#diff-count").textContent = pending;
  $("#c-count").textContent = pending;
  $("#i-count").textContent = state.issues.filter((i) => !i.resolved).length;
  renderCorrections(); renderIssues(); renderStructure(); renderSynthese(); renderScore();
  if (!diffView.classList.contains("hidden")) renderDiff();
}

// ---------------- timeline des agents ----------------
let AGENTS = [];
function renderTimeline(agents) {
  AGENTS = agents;
  $("#timeline").innerHTML = agents.map((a) => `<li id="ag-${a.id}" title="${esc(a.role)}"><b>${esc(a.nom)}</b><small>en attente</small></li>`).join("");
}
function setAgent(id, status, detail, error) {
  const li = $(`#ag-${id}`);
  if (!li) return;
  li.className = status;
  li.querySelector("small").textContent = detail;
  if (error) li.title = error;
}
function showError(msg) {
  const box = $("#error-box");
  if (!msg || box.dataset.msg === msg) return;
  box.dataset.msg = msg;
  box.innerHTML = `<b>Problème avec l'IA :</b> ${esc(msg)} <button type="button" onclick="this.parentElement.classList.add('hidden')">✕</button>`;
  box.classList.remove("hidden");
}

// ---------------- analyse (flux en direct) ----------------
async function analyze() {
  if (!state.text.trim()) { editor.focus(); return; }
  const btn = $("#analyze");
  btn.disabled = true; btn.textContent = "Analyse…";
  Object.assign(state, { corrections: [], issues: [], analysis: null, structure: null, synthese: null, analyzed: false });
  $("#error-box").classList.add("hidden"); $("#error-box").dataset.msg = "";
  refresh();
  try {
    const res = await api("/api/analyze", { text: state.text, rgpd: $("#rgpd").checked });
    const reader = res.body.getReader(), decoder = new TextDecoder();
    let buffer = "";
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      let idx;
      while ((idx = buffer.indexOf("\n\n")) >= 0) {
        const chunk = buffer.slice(0, idx); buffer = buffer.slice(idx + 2);
        if (chunk.startsWith("data: ")) handleEvent(JSON.parse(chunk.slice(6)));
      }
    }
  } catch (e) { alert("Erreur : " + e.message); }
  btn.disabled = false; btn.textContent = "Analyser";
}

function handleEvent(ev) {
  if (ev.type === "start") return renderTimeline(ev.agents);
  if (ev.type === "done") {
    state.analyzed = true; refresh();
    if (state.corrections.length) showDocView("diff");
    return;
  }
  if (ev.status === "running") return setAgent(ev.agent, "running", "en cours…");
  if (ev.status === "error") { setAgent(ev.agent, "error", "erreur (survole)", ev.error); return showError(ev.error); }
  const r = ev.result || {}, t = `${(ev.ms / 1000).toFixed(1)} s`;
  switch (ev.agent) {
    case "privacy": setAgent("privacy", "done", r.actif ? `${r.masques} donnée(s) masquée(s)` : "désactivé"); break;
    case "analyst": state.analysis = r; setAgent("analyst", "done", `${r.type_document || "analysé"} · ${t}`); break;
    case "corrector": addCorrections(r.corrections, "analyse"); setAgent("corrector", "done", `${(r.corrections || []).length} correction(s) · ${t}`); break;
    case "verifier": addIssues(r.problemes); setAgent("verifier", "done", `${(r.problemes || []).length} problème(s) · ${t}`); break;
    case "structurer": state.structure = r; setAgent("structurer", "done", `${Object.keys(r.champs || {}).length} champ(s) · ${t}`); break;
    case "synthesizer": state.synthese = r; setAgent("synthesizer", "done", t); break;
  }
  state.analyzed = true;
  refresh();
}

// ---------------- assistant (chat) ----------------
const CHIPS = ["Corrige toutes les fautes", "Simplifie le texte pour un public large", "Vérifie les dates et les chiffres", "Résume en 3 points", "Reformule le 2e paragraphe de façon plus professionnelle"];
function renderChat() {
  $("#messages").innerHTML = state.chat.length ? state.chat.map((m) => `<div class="msg ${m.role === "user" ? "user" : "bot"}">${esc(m.content)}
    ${m.via ? `<span class="via">via ${esc(m.via)}</span>` : ""}${m.link ? `<button class="link" data-link="${m.link}">Voir les modifications →</button>` : ""}</div>`).join("")
    : '<div class="empty">Demande une correction, une reformulation, une vérification ou pose une question sur le document.</div>';
  $("#messages").scrollTop = 1e9;
}
async function sendChat(message) {
  if (!message.trim()) return;
  if (!state.text.trim()) { alert("Ajoute d'abord un texte."); return; }
  showSideTab("chat");
  const history = state.chat.map(({ role, content }) => ({ role, content }));
  state.chat.push({ role: "user", content: message }, { role: "assistant", content: "…" });
  renderChat();
  const bot = state.chat[state.chat.length - 1];
  try {
    const r = await (await api("/api/chat", { text: state.text, message, history, rgpd: $("#rgpd").checked })).json();
    bot.content = r.message || "C'est fait.";
    bot.via = (r.agents || []).join(" → ");
    if (r.corrections?.length) { addCorrections(r.corrections, "chat"); bot.link = "diff"; }
    if (r.problemes) { state.issues = state.issues.filter((i) => i.resolved); addIssues(r.problemes); bot.link = "issues"; }
    if (r.synthese) state.synthese = r.synthese;
    if (r.structure) state.structure = r.structure;
    state.analyzed = true;
  } catch (e) { bot.content = "Erreur : " + e.message; }
  renderChat(); refresh();
}

function showSideTab(tab) {
  document.querySelectorAll("#side-tabs button").forEach((b) => b.classList.toggle("active", b.dataset.tab === tab));
  document.querySelectorAll(".results .tab-body").forEach((el) => el.classList.toggle("hidden", el.id !== `tab-${tab}`));
}

// ---------------- export & import ----------------
async function exportAs(format) {
  if (!state.text.trim()) return;
  try {
    const titre = state.structure?.titre || state.text.trim().split("\n")[0].slice(0, 80) || "Document";
    const blob = await (await api("/api/export", { format, text: state.text, titre, synthese: state.synthese, structure: state.structure })).blob();
    const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(blob), download: `docagent.${format}` });
    a.click(); URL.revokeObjectURL(a.href);
  } catch (e) { alert("Export impossible : " + e.message); }
}
async function importFile(file) {
  const form = new FormData(); form.append("file", file);
  const res = await fetch("/api/upload", { method: "POST", body: form });
  const data = await res.json();
  if (!res.ok) return alert(data.detail);
  newDocument(data.text);
}

// ---------------- événements ----------------
editor.addEventListener("input", () => { state.text = editor.value; updateStats(); });
$("#analyze").addEventListener("click", analyze);
$("#load-demo").addEventListener("click", () => newDocument(DEMO_TEXT));
$("#file").addEventListener("change", (e) => e.target.files[0] && importFile(e.target.files[0]));
document.querySelectorAll("#doc-tabs button").forEach((b) => b.addEventListener("click", () => showDocView(b.dataset.view)));
document.querySelectorAll("#side-tabs button").forEach((b) => b.addEventListener("click", () => showSideTab(b.dataset.tab)));
document.querySelectorAll(".export button").forEach((b) => b.addEventListener("click", () => exportAs(b.dataset.fmt)));
$("#chat-form").addEventListener("submit", (e) => { e.preventDefault(); sendChat($("#chat-input").value); $("#chat-input").value = ""; });
$("#chips").innerHTML = CHIPS.map((c) => `<button type="button">${c}</button>`).join("");
$("#chips").addEventListener("click", (e) => e.target.tagName === "BUTTON" && sendChat(e.target.textContent));

// clics délégués (corrections, diff, cohérence, liens du chat)
document.addEventListener("click", (e) => {
  const btn = e.target.closest("button[data-act], button[data-link]");
  if (!btn) return;
  if (btn.dataset.link) return btn.dataset.link === "diff" ? (showDocView("diff"), showSideTab("corrections")) : showSideTab("issues");
  const id = Number(btn.closest("[data-id]").dataset.id);
  const act = btn.dataset.act;
  if (act === "accept") accept(id);
  if (act === "reject") reject(id);
  if (act === "resolve") { state.issues.find((i) => i.id === id).resolved = true; refresh(); }
  if (act === "fix") {
    const i = state.issues.find((x) => x.id === id);
    sendChat(`Corrige ce problème dans le texte : ${i.explication}${i.extrait ? ` (extrait : « ${i.extrait} »)` : ""}`);
  }
});

// Glisser-déposer un fichier sur l'éditeur
editor.addEventListener("dragover", (e) => e.preventDefault());
editor.addEventListener("drop", (e) => { e.preventDefault(); if (e.dataTransfer.files[0]) importFile(e.dataTransfer.files[0]); });

// ---------------- démarrage ----------------
fetch("/api/health").then((r) => r.json()).then((h) => {
  const badge = $("#mode-badge");
  if (!badge) return;
  badge.textContent = h.mode === "llm" ? `IA : ${h.model.split("/").pop()}` : "Mode démo (sans clé API)";
  badge.classList.toggle("demo", h.mode !== "llm");
  if (h.mode !== "llm") badge.title = h.env_found ? "Le fichier .env existe mais LLM_API_KEY est vide : " + h.env_file
                                                  : "Fichier .env introuvable. Il doit être ici : " + h.env_file;
}).catch(() => {});
renderTimeline([{ id: "privacy", nom: "Gardien RGPD", role: "" }, { id: "analyst", nom: "Analyste", role: "" }, { id: "corrector", nom: "Correcteur", role: "" },
  { id: "verifier", nom: "Vérificateur", role: "" }, { id: "structurer", nom: "Structureur", role: "" }, { id: "synthesizer", nom: "Synthèse", role: "" }]);
updateStats(); refresh(); renderChat();
