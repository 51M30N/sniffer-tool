/* Adresse de l'application Apps Script (…/exec) pour le stockage en ligne. Vide = fonction désactivée. */
const API_URL = "https://script.google.com/macros/s/AKfycbwRWlFIkkqNqdq7QEhZbvoG9t8jqlZwEH_zEIulHbJagkACdAWRch0QOIWQxurYc4MsTQ/exec";
const MAX_LIGNES = 64, MAX_SEQ = 64;
const $ = id => document.getElementById(id);
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
function el(tag, attrs = {}, ...kids) {
  const e = document.createElement(tag);
  for (const k in attrs) { const v = attrs[k];
    if (k.startsWith("on")) e.addEventListener(k.slice(2), v); else if (k === "cls") e.className = v;
    else if (k in e && k !== "list" && k !== "style") e[k] = v; else if (v !== false && v != null) e.setAttribute(k, v); }
  for (const c of kids.flat()) if (c != null && c !== false) e.append(c);
  return e;
}
let tt; function toast(m) { $("toast").textContent = m; $("toast").hidden = false; clearTimeout(tt); tt = setTimeout(() => $("toast").hidden = true, 3500); }

/* ===== Projet ===== */
const projetVide = () => ({ app: "sequenceur-sniffer", v: 1, nom: "", devices: [], sequences: [{ id: uid(), nom: "autostart", lignes: [] }], audios: [], filtre: { txt: "", cats: {}, cmds: {} } });
let P = projetVide(), S = 0, sel = new Set(), ancre = -1, pos = 0, pps = 40, joue = null, ligneEnLigne = null;
const tampons = new Map(); /* id audio -> {buf, pics} */
const seq = () => P.sequences[S];
const L = () => seq().lignes;
const type = h => h === "localhost" ? "LOCAL" : (P.devices.find(d => d.host === h) || {}).type;
const dev = h => P.devices.find(d => d.host === h);
const coul = h => (TYPES[type(h)] || TYPES.AUTRE).coul;
function normaliser(p) {
  const b = projetVide(), txt = x => x == null ? "" : String(x), n = x => Math.max(0, Math.round(+x) || 0);
  if (!p || !Array.isArray(p.sequences)) throw new Error("Ce fichier n'est pas un projet du séquenceur.");
  b.nom = txt(p.nom);
  b.devices = (p.devices || []).map(d => ({ host: txt(d.host), type: TYPES[d.type] && d.type !== "LOCAL" ? d.type : "AUTRE", mems: txt(d.mems), lat: n(d.lat) }));
  b.sequences = p.sequences.map(s => ({ id: txt(s.id) || uid(), nom: txt(s.nom), lignes: (s.lignes || []).map(l => ({ d: n(l.d), dev: txt(l.dev), adr: txt(l.adr), args: txt(l.args), note: txt(l.note) })) }));
  if (!b.sequences.length) b.sequences = projetVide().sequences;
  b.audios = (p.audios || []).map(a => ({ id: txt(a.id) || uid(), nom: txt(a.nom), taille: n(a.taille), cible: txt(a.cible), cmd: a.cmd === "/playFOLDER" ? a.cmd : "/playFILE", num: n(a.num) || 1 }));
  const f = p.filtre || {}; b.filtre = { txt: txt(f.txt), cats: { ...(f.cats || {}) }, cmds: { ...(f.cmds || {}) } };
  return b;
}

/* ===== Sauvegarde automatique dans le navigateur ===== */
let dbp; function db() { return dbp ||= new Promise((ok, ko) => { const r = indexedDB.open("sequenceur-sniffer", 1);
  r.onupgradeneeded = () => { r.result.createObjectStore("kv"); r.result.createObjectStore("audio"); }; r.onsuccess = () => ok(r.result); r.onerror = () => ko(r.error); }); }
async function dbOp(st, mode, f) { const d = await db(); return new Promise((ok, ko) => { const t = d.transaction(st, mode), r = f(t.objectStore(st)); t.oncomplete = () => ok(r && r.result); t.onerror = t.onabort = () => ko(t.error); }); }
let ts, alerteSauve = false; function sauver() { clearTimeout(ts); ts = setTimeout(ecrire, 400); }
function ecrire() { clearTimeout(ts); return dbOp("kv", "readwrite", o => o.put({ P: JSON.parse(JSON.stringify(P)), S, ligneEnLigne }, "projet")).catch(() => { if (!alerteSauve) { alerteSauve = true; toast("Sauvegarde automatique impossible dans ce navigateur : enregistrez un fichier."); } }); }
addEventListener("pagehide", ecrire);
const hist = []; function memo(cle) { const t = Date.now(), h = hist[hist.length - 1];
  if (cle && h && h.cle === cle && t - h.t < 1500) { h.t = t; return; }
  hist.push({ cle, t, j: JSON.stringify({ P, S }) }); if (hist.length > 80) hist.shift(); $("bUndo").disabled = false; }
function annuler() { const h = hist.pop(); if (!h) return; const o = JSON.parse(h.j); P = o.P; S = o.S; sel.clear(); $("bUndo").disabled = !hist.length; tout(); reJoue(); }

/* ===== Texte <-> lignes (même découpage que le firmware) ===== */
const ligneTexte = l => [l.d, l.dev, l.adr, l.args].filter((x, i) => i < 1 || x !== "").join(" ");
const texte = ls => ls.map(ligneTexte).join("\n");
function lire(t) {
  const out = [];
  for (let s of t.replace(/\r/g, "").replace(/[\t\u00a0]/g, " ").split("\n")) {
    s = s.trim(); if (!s) continue;
    const m = s.match(/^(\S+)\s*(\S*)\s*(\S*)\s*(.*)$/); let [, d, dv, adr, args] = m;
    if (!/^\d+$/.test(d)) { args = [adr, args].filter(Boolean).join(" "); adr = dv; dv = d; d = "0"; } /* attente oubliée */
    out.push({ d: Math.min(+d, 2147483647), dev: dv, adr, args: args.trim(), note: "" });
  }
  return out;
}
function jetons(a) { const o = []; let i = 0; while (i < a.length) { while (a[i] === " ") i++; if (i >= a.length) break; let f;
    if (a[i] === '"') { f = a.indexOf('"', i + 1); const ouvert = f < 0; if (ouvert) f = a.length; o.push({ v: a.slice(i + 1, f), q: 1, ouvert, i, f: f + 1 }); i = f + 1; }
    else { f = a.indexOf(" ", i); if (f < 0) f = a.length; o.push({ v: a.slice(i, f), i, f }); i = f; } } return o; }
const estNombre = v => /^[+-]?(\d+\.?\d*|\.\d+)$/.test(v);
const guill = (v, p) => /\s/.test(v) || (p && "smq".includes(p.t) && estNombre(v)) ? `"${v}"` : v;
const trouver = (h, adr) => { const t = TYPES[type(h)]; return t && t.cmds.find(c => c.re.test(adr)); };
const absolus = ls => { let t = 0; return ls.map(l => t += l.d); };
const fmt = ms => { ms = Math.max(0, Math.round(ms)); const s = Math.floor(ms / 1000); return Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0") + "." + String(ms % 1000).padStart(3, "0"); };
function lireTemps(v) { const m = v.trim().replace(",", ".").match(/^(?:(\d+):)?(\d+)(?:\.(\d{1,3}))?$/); return m ? (+(m[1] || 0)) * 60000 + (+m[2]) * 1000 + +((m[3] || "").padEnd(3, "0")) : null; }

/* ===== Contrôle d'une ligne ===== */
function controler(l, i, ls) {
  const r = [], E = m => r.push(["err", m]), W = m => r.push(["warn", m]);
  if (!l.dev && !l.adr) { E("Ligne à compléter"); return r; }
  if (!l.dev) E("Périphérique manquant"); if (!l.adr) E("Message manquant : le Sniffer ignore cette ligne");
  if (l.adr && l.adr[0] !== "/") E("L'adresse commence par /");
  if (l.dev && !type(l.dev)) W("Hostname absent de la liste (page Setup)");
  const js = jetons(l.args); if (js.some(j => j.ouvert)) E("Guillemet non fermé");
  if (l.dev === "localhost") {
    if (l.adr === "/memory/recall") {
      if (i < ls.length - 1) E("Les lignes suivantes ne seront pas jouées : ce rappel termine la séquence");
      const n = l.args.replace(/"/g, "").trim();
      if (!n) E("Nom de séquence manquant"); else if (!P.sequences.some(s => s.nom === n)) W("Séquence « " + n + " » absente de ce projet");
    } else if (l.adr && l.adr !== "/scan") E("localhost accepte seulement /memory/recall et /scan");
    return r;
  }
  const T = TYPES[type(l.dev)]; if (!T || T.libre || !l.adr) return r;
  if (l.adr === "/dmx/universe") { E("Un blob ne peut pas être envoyé par le Sniffer"); return r; }
  const c = trouver(l.dev, l.adr);
  if (!c) { const c2 = T.cmds.find(c => c.ren.test(l.adr)); W(c2 ? "Majuscules : écrire " + c2.adr.replace("{n}", "n") : "Message inconnu pour " + T.nom); return r; }
  if (c.n) { const n = +l.adr.match(c.re)[1]; if (n < c.n[0] || n > c.n[1]) W(`Numéro entre ${c.n[0]} et ${c.n[1]}`); }
  const req = c.ps.filter(p => !p.opt && !p.rep); if (js.length < req.length) E("Il manque : " + req.slice(js.length).map(p => p.n).join(", "));
  if (c.def === undefined) c.ps.forEach((p, k) => { const j = js[k]; if (!j || p.rep) return;
    if ("smq".includes(p.t)) { if (!j.q && estNombre(j.v)) E(`${p.n} : mettre "${j.v}" entre guillemets (sinon envoyé en nombre)`); return; }
    if (!j.q && estNombre(j.v)) { if (p.min !== null && (+j.v < p.min || +j.v > p.max)) W(`${p.n} : entre ${p.min} et ${p.max}`); }
    else if (!p.vals.includes(j.v)) E(`${p.n} : nombre attendu`); });
  return r;
}

/* ===== Découpage pour le Sniffer (64 lignes par séquence) ===== */
function parties(s) {
  const ls = s.lignes.filter(l => l.dev && l.adr); if (ls.length <= MAX_LIGNES) return [{ nom: s.nom, ls }];
  const out = []; let i = 0, n = 1; const nom = k => k === 1 ? s.nom : s.nom + "-" + k;
  while (ls.length - i > MAX_LIGNES) { out.push({ nom: nom(n), ls: [...ls.slice(i, i + MAX_LIGNES - 1), { d: 0, dev: "localhost", adr: "/memory/recall", args: guill(nom(n + 1)) }] }); i += MAX_LIGNES - 1; n++; }
  out.push({ nom: nom(n), ls: ls.slice(i) }); return out;
}

/* ===== Suggestions ===== */
const catVisible = (t, cat) => P.filtre.cats[t + "|" + cat] ?? !CAT_MASQUEES.includes(cat);
function filtreMots() { return P.filtre.txt.toLowerCase().split(/[,;\s]+/).filter(Boolean); }
function visible(t, c) { if (c.cache || !catVisible(t, c.cat) || P.filtre.cmds[t + "|" + c.adr] === false) return false;
  const s = c.adr.toLowerCase(); return !filtreMots().some(m => s.includes(m)); }
const toutesLignes = () => P.sequences.flatMap(s => s.lignes);
function sugAdresses(l, saisi) {
  const t = type(l.dev), q = saisi.toLowerCase(), num = (saisi.match(/\/(\d+)/) || [])[1], o = [], vus = new Set();
  const liste = t ? TYPES[t].cmds.filter(c => visible(t, c)) : [];
  for (const c of liste) {
    const n = c.n ? (num && +num >= c.n[0] && +num <= c.n[1] ? num : c.n[0]) : null, v = c.adr.replace("{n}", n);
    if (q && !v.toLowerCase().includes(q) && !c.adr.replace("{n}", "").toLowerCase().includes(q) && !c.desc.toLowerCase().includes(q)) continue;
    o.push({ v, t: c.desc + (c.n ? ` · n° ${c.n[0]} à ${c.n[1]}` : ""), c }); vus.add(v);
  }
  if (l.dev !== "localhost") for (const x of toutesLignes()) { if (x === l || !x.adr || vus.has(x.adr) || type(x.dev) !== t || trouver(x.dev, x.adr)) continue;
    if (q && !x.adr.toLowerCase().includes(q) || filtreMots().some(m => x.adr.toLowerCase().includes(m))) continue; vus.add(x.adr); o.push({ v: x.adr, t: "Déjà utilisé dans ce projet" }); }
  return o;
}
function sugArgs(l, saisi, caret) {
  const c = trouver(l.dev, l.adr), js = jetons(saisi); let k = js.findIndex(j => caret >= j.i && caret <= j.f); if (k < 0) k = js.filter(j => j.f < caret).length;
  const p = c && (c.ps[k] || null), j = js[k], q = j ? j.v.slice(0, Math.max(0, caret - j.i - (j.q ? 1 : 0))).toLowerCase() : "", vals = new Map(), d = dev(l.dev), t = type(l.dev);
  if (p) { if (p.t === "q") P.sequences.forEach((s, n) => n !== S && vals.set(s.nom, "Séquence du projet"));
    if (p.t === "m" && d) { d.mems.split(/[,;\s]+/).filter(Boolean).forEach(m => vals.set(m, "Mémoire de " + d.host)); }
    p.vals.forEach(v => vals.set(v, "")); }
  for (const x of toutesLignes()) if (x !== l && x.adr === l.adr && (x.dev === l.dev || type(x.dev) === t)) { const y = jetons(x.args)[k]; if (y && y.v && !vals.has(y.v)) vals.set(y.v, "Déjà utilisé"); }
  if (p && p.t === "m") { if (t === "BOITADMX" || t === "BOITADMXMP3") { for (let n = 1; n <= 16; n++) vals.has("cue" + n) || vals.set("cue" + n, ""); vals.has("autostart") || vals.set("autostart", ""); }
    if (t === "PIXLED") for (let n = 1; n <= 8; n++) vals.has("QLmemory_" + n) || vals.set("QLmemory_" + n, ""); }
  const complet = j && vals.has(j.v);
  return { titre: c && c.ps.length ? c.ps.map((x, n) => [n === k, x.n + (x.min !== null && x.max < 1e6 ? ` ${x.min}-${x.max}` : "") + (x.opt ? " (facultatif)" : "")]) : null,
    o: [...vals].filter(([v]) => !q || complet || v.toLowerCase().includes(q)).map(([v, t]) => ({ v, t, k, p, j })) };
}
const sug = { inp: null, o: [], i: -1, pick: null };
function ouvrirSug(inp, titre, o, pick) {
  const b = $("sug"); if (!o.length && !titre) return fermerSug();
  Object.assign(sug, { inp, o, i: -1, pick }); b.replaceChildren();
  if (titre) { const d = el("div", { cls: "t" }); titre.forEach(([on, n], i) => { if (i) d.append(" · "); d.append(on ? el("b", {}, n) : n); }); b.append(d); }
  o.forEach((x, i) => b.append(el("div", { cls: "o", role: "option", id: "o" + i, onpointerdown: e => { if (e.pointerType === "mouse") e.preventDefault(); }, onclick: () => choisir(i) }, el("code", {}, x.v), x.t && el("span", {}, x.t))));
  b.hidden = false; b.scrollTop = 0; inp.setAttribute("aria-expanded", "true"); placerSug();
}
function placerSug() { if ($("sug").hidden || !sug.inp) return; const r = sug.inp.getBoundingClientRect(), b = $("sug"), h = b.offsetHeight, haut = r.bottom + h > innerHeight && r.top > h;
  b.style.left = Math.max(6, Math.min(r.left, innerWidth - b.offsetWidth - 8)) + scrollX + "px"; b.style.top = (haut ? r.top - h - 3 : r.bottom + 3) + scrollY + "px"; }
function fermerSug() { $("sug").hidden = true; if (sug.inp) { sug.inp.setAttribute("aria-expanded", "false"); sug.inp.removeAttribute("aria-activedescendant"); } sug.inp = null; sug.o = []; sug.i = -1; }
function choisir(i) { const x = sug.o[i], f = sug.pick; fermerSug(); f(x); }
function toucheSug(e) {
  if ($("sug").hidden) return false;
  if (e.key === "Escape") { fermerSug(); e.stopPropagation(); return true; }
  if ((e.key === "ArrowDown" || e.key === "ArrowUp") && sug.o.length) { e.preventDefault(); sug.i = (sug.i + (e.key === "ArrowDown" ? 1 : sug.i < 0 ? 0 : -1) + sug.o.length) % sug.o.length;
    [...$("sug").querySelectorAll(".o")].forEach((n, i) => { n.setAttribute("aria-selected", i === sug.i); if (i === sug.i) n.scrollIntoView({ block: "nearest" }); }); sug.inp.setAttribute("aria-activedescendant", "o" + sug.i); return true; }
  if ((e.key === "Enter" || e.key === "Tab") && sug.i >= 0) { e.preventDefault(); choisir(sug.i); return true; }
  return false;
}
addEventListener("resize", () => { placerSug(); dessiner(); }); addEventListener("scroll", placerSug, true);

/* ===== Tableau ===== */
function optionsDev(v) { const o = [["", "—"], ["localhost", "localhost"], ...P.devices.map(d => [d.host, d.host])]; if (v && !o.some(x => x[0] === v)) o.push([v, v + " (absent)"]); return o.map(([a, b]) => el("option", { value: a, selected: a === v }, b)); }
function rendreLignes() {
  fermerSug(); const ls = L(); $("vide").hidden = ls.length > 0; $("videDev").hidden = P.devices.length > 0;
  $("lignes").replaceChildren(...ls.map((l, i) => {
    const tr = el("tr", { cls: sel.has(i) ? "sel" : "" });
    const maj = (k, v) => { memo("c" + seq().id + i + k); l[k] = v; apres(); };
    const iT = el("input", { "aria-label": "Temps ligne " + (i + 1), onchange: e => { const t = lireTemps(e.target.value); if (t === null) { toast("Temps : minutes:secondes.millièmes, ex. 1:05.250"); return etat(); } deplacer(i, t); } });
    const iD = el("input", { inputMode: "numeric", "aria-label": "Attente ligne " + (i + 1), value: l.d, oninput: e => { const v = e.target.value.trim(); if (/^\d{1,9}$/.test(v)) maj("d", +v); }, onblur: e => e.target.value = l.d });
    const iP = el("select", { "aria-label": "Périphérique ligne " + (i + 1), onchange: e => { fermerSug(); maj("dev", e.target.value); } }, optionsDev(l.dev));
    const iA = el("input", { role: "combobox", "aria-expanded": "false", autocomplete: "off", spellcheck: false, "aria-label": "Message ligne " + (i + 1), value: l.adr });
    const iG = el("input", { role: "combobox", "aria-expanded": "false", autocomplete: "off", spellcheck: false, "aria-label": "Arguments ligne " + (i + 1), value: l.args });
    const sA = () => { const c = trouver(l.dev, l.adr); ouvrirSug(iA, type(l.dev) ? null : [[false, l.dev ? "Ajoutez ce hostname dans Setup pour avoir des suggestions" : "Choisissez d'abord un périphérique"]], sugAdresses(l, c && iA.dataset.neuf ? "" : iA.value), x => {
      memo(); const avant = trouver(l.dev, l.adr); l.adr = x.v; iA.value = x.v;
      if (x.c && x.c !== avant) { const p = x.c.ps.filter(p => !p.opt && !p.rep), m = p.length === 1 && "mqs".includes(p[0].t); l.args = x.c.def ?? (m ? "" : p.map(p => p.def).join(" ")); iG.value = l.args; }
      apres(); if (x.c && x.c.n) { iA.focus(); fermerSug(); const m = x.v.match(/\d+/); iA.setSelectionRange(m.index, m.index + m[0].length); } else if (!x.c || x.c.ps.length) { iG.focus(); iG.select(); sG(); } }); };
    const sG = () => { const r = sugArgs(l, iG.value, iG.selectionEnd ?? 0); ouvrirSug(iG, r.titre, r.o, x => { memo(); const g = guill(x.v, x.p), v = iG.value, j = x.j; const n = j ? v.slice(0, j.i) + g + v.slice(j.f) : (v.trimEnd() + " " + g).trimStart();
      iG.value = l.args = n; const fin = j ? j.i + g.length : n.length; iG.setSelectionRange(fin, fin); apres(); }); };
    iA.addEventListener("focus", () => { iA.dataset.neuf = 1; sA(); }); iA.addEventListener("click", () => $("sug").hidden && sA());
    iA.addEventListener("input", () => { delete iA.dataset.neuf; maj("adr", iA.value.trim().split(/\s+/)[0]); if (/\S\s+\S/.test(iA.value)) { const m = iA.value.trim().match(/^(\S+)\s+(.*)$/); iA.value = l.adr = m[1]; iG.value = l.args = m[2]; apres(); } sA(); });
    iG.addEventListener("focus", sG); iG.addEventListener("click", sG); iG.addEventListener("input", () => { maj("args", iG.value.trim()); sG(); });
    for (const x of [iA, iG]) { x.addEventListener("keydown", e => { if (toucheSug(e)) return; if (x === iG && (e.key === "ArrowLeft" || e.key === "ArrowRight")) setTimeout(sG); }); x.addEventListener("blur", () => setTimeout(() => { if (sug.inp === x && document.activeElement !== x) fermerSug(); }, 150)); }
    const iN = el("input", { "aria-label": "Repère ligne " + (i + 1), value: l.note, oninput: e => maj("note", e.target.value) });
    tr.append(el("td", { cls: "num", title: "Sélectionner (Maj : plusieurs)", onclick: e => choisirLigne(i, e) }, String(i + 1)), el("td", {}, iT), el("td", {}, iD), el("td", {}, iP), el("td", {}, iA, el("div", { cls: "ctl" })), el("td", {}, iG), el("td", {}, iN));
    tr.addEventListener("focusin", () => { if (!sel.has(i)) { sel = new Set([i]); ancre = i; marquer(); dessiner(); } });
    return tr;
  })); etat();
}
function choisirLigne(i, e) { if (e.shiftKey && ancre >= 0) { sel = new Set(); for (let k = Math.min(i, ancre); k <= Math.max(i, ancre); k++) sel.add(k); } else if (e.ctrlKey || e.metaKey) { sel.has(i) ? sel.delete(i) : sel.add(i); ancre = i; } else { sel = new Set([i]); ancre = i; } marquer(); dessiner(); }
function marquer() { [...$("lignes").children].forEach((tr, i) => tr.classList.toggle("sel", sel.has(i))); const n = sel.size; $("lDup").disabled = $("lSup").disabled = !n; $("lVers").disabled = $("tCaler").disabled = n !== 1; }
/* met à jour temps, contrôles, texte et tracé sans toucher aux champs en cours de saisie */
function etat(sansTexte) {
  const ls = L(), t = absolus(ls); let nbE = 0;
  [...$("lignes").children].forEach((tr, i) => { const inT = tr.children[1].firstChild; if (document.activeElement !== inT || inT.value === "") inT.value = fmt(t[i]); const iD = tr.children[2].firstChild; if (document.activeElement !== iD) iD.value = ls[i].d;
    const r = controler(ls[i], i, ls); nbE += r.some(x => x[0] === "err"); tr.querySelector(".ctl").replaceChildren(...r.map(([n, m]) => el("div", { cls: "msg " + n }, m))); });
  if (!sansTexte) $("txt").value = texte(ls); $("nbL").textContent = ls.length + " ligne" + (ls.length > 1 ? "s" : "") + (ls.length ? " · " + fmt(t[t.length - 1]) : "");
  rendreParts(nbE); marquer(); dessiner();
}
function apres(sansTexte) { etat(sansTexte); sauver(); reJoue(); }
function rendreParts(nbE) {
  const ps = parties(seq()), noms = P.sequences.filter((s, i) => i !== S).flatMap(s => parties(s).map(p => p.nom)), total = noms.length + ps.length, al = [];
  if (nbE) al.push(["err", nbE + " ligne" + (nbE > 1 ? "s" : "") + " à corriger dans le tableau"]);
  if (!seq().nom) al.push(["err", "Donnez un nom à la séquence"]); if (/[<']/.test(seq().nom)) al.push(["err", "Le nom ne doit pas contenir < ni '"]);
  ps.forEach(p => p.nom && noms.includes(p.nom) && al.push(["err", "Deux séquences portent le nom « " + p.nom + " »"])); if (total > MAX_SEQ) al.push(["err", `Le projet fait ${total} séquences, le Sniffer en garde ${MAX_SEQ}`]);
  if (ps.length > 1) al.push(["aide", `Plus de ${MAX_LIGNES} lignes : découpée en ${ps.length} séquences qui s'enchaînent. Collez-les toutes.`]);
  /* les boutons restent en place (pas recréés) : un clic juste après une saisie n'est jamais perdu */
  const z = $("parts"); if (!z.firstChild) z.append(el("div"), el("div")); const [za, zp] = z.children;
  za.replaceChildren(...al.map(([c, m]) => el("div", { cls: c === "aide" ? "aide" : "msg " + c }, m)));
  while (zp.children.length > ps.length) zp.lastChild.remove();
  while (zp.children.length < ps.length) { const k = zp.children.length, p = () => parties(seq())[k];
    zp.append(el("div", { cls: "part" }, el("div", {}, el("b"), el("span")), el("div", { cls: "row", style: "margin-top:6px" },
      el("button", { cls: "btn p", onclick: () => copier(texte(p().ls), "Texte copié") }, "Copier le texte"), el("button", { cls: "btn g p", onclick: () => copier(p().nom, "Nom copié") }, "Copier le nom"), el("button", { cls: "btn g p", onclick: () => telecharger(new Blob([texte(p().ls)], { type: "text/plain" }), nomFichier(p().nom) + ".sniff") }, "Fichier .sniff")))); }
  ps.forEach((p, k) => { const d = zp.children[k], [b1, b2, b3] = d.querySelectorAll("button"); d.querySelector("b").textContent = p.nom || "(sans nom)"; d.querySelector("span").textContent = " · " + p.ls.length + " ligne" + (p.ls.length > 1 ? "s" : ""); b1.disabled = b3.disabled = !p.ls.length; b2.disabled = !p.nom; });
}
async function copier(t, m) { try { await navigator.clipboard.writeText(t); } catch { const a = el("textarea", { value: t, style: "position:fixed;opacity:0" }); document.body.append(a); a.select(); const ok = document.execCommand("copy"); a.remove(); if (!ok) return toast("Copie refusée par le navigateur : sélectionnez le texte à la main."); } toast(m); }
const nomFichier = n => (n || "sans-nom").replace(/[\\/:*?"<>|]/g, "_");
function telecharger(b, n) { const a = el("a", { href: URL.createObjectURL(b), download: n }); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); }

/* ===== Actions sur les lignes ===== */
const suite = () => $("suivre").checked;
function poserTemps(s, abs, garderOrdre) { /* abs : temps absolus -> attentes ; trie si l'ordre change */
  const ls = s.lignes, o = ls.map((l, i) => ({ l, t: Math.max(0, Math.round(abs[i])), i, s: sel.has(i) })); if (!garderOrdre) o.sort((a, b) => a.t - b.t || a.i - b.i);
  let p = 0; o.forEach(x => { x.t = Math.max(x.t, p); x.l.d = x.t - p; p = x.t; }); s.lignes = o.map(x => x.l); sel = new Set(o.flatMap((x, i) => x.s ? [i] : [])); ancre = [...sel][0] ?? -1; }
function deplacer(i, t, base) { const a = base || absolus(L()), dt = t - a[i]; memo("dep" + i); poserTemps(seq(), a.map((x, k) => k === i || (suite() && k > i) ? Math.max(0, x + dt) : x)); rendreLignes(); sauver(); reJoue(); }
function caler() { const i = [...sel][0]; if (sel.size !== 1 || !L()[i]) return toast("Sélectionnez d'abord une ligne"); memo(); const a = absolus(L()), t = Math.max(Math.round(posActuelle()), i ? a[i - 1] : 0), dt = t - a[i];
  poserTemps(seq(), a.map((x, k) => k < i ? x : k === i ? t : suite() ? x + dt : Math.max(x, t)), true);
  if (i + 1 < L().length) { sel = new Set([i + 1]); ancre = i + 1; } rendreLignes(); voirLigne(); sauver(); reJoue(); }
function voirLigne() { const tr = $("lignes").children[[...sel][0]]; if (tr) tr.scrollIntoView({ block: "nearest" }); }
function inserer(nv, t) { memo(); const a = absolus(L()); let i = a.findIndex(x => x > t); if (i < 0) i = a.length; const av = i ? a[i - 1] : 0; nv.d = Math.round(t - av); if (L()[i]) L()[i].d = a[i] - Math.round(t); L().splice(i, 0, nv); sel = new Set([i]); ancre = i; rendreLignes(); voirLigne(); sauver(); reJoue(); return i; }
const neuve = () => ({ d: 0, dev: "", adr: "", args: "", note: "" });
$("lAjout").onclick = () => { memo(); const i = sel.size ? Math.max(...sel) + 1 : L().length, m = L()[i - 1]; L().splice(i, 0, { ...neuve(), d: 1000 * (i > 0), dev: m ? m.dev : (P.devices[0] || { host: "" }).host }); sel = new Set([i]); ancre = i; rendreLignes(); sauver(); reJoue(); $("lignes").children[i].querySelector(L()[i].dev ? "input[role=combobox]" : "select").focus(); };
$("tNouv").onclick = () => { const m = L()[[...sel][0]]; inserer({ ...neuve(), dev: m ? m.dev : (P.devices[0] || { host: "" }).host, adr: m ? m.adr : "", args: m ? m.args : "" }, Math.round(posActuelle())); };
$("tCaler").onclick = caler;
$("lDup").onclick = () => { memo(); const ix = [...sel].sort((a, b) => a - b), i = ix[ix.length - 1] + 1; L().splice(i, 0, ...ix.map(k => ({ ...L()[k] }))); sel = new Set(ix.map((_, n) => i + n)); ancre = i; rendreLignes(); sauver(); reJoue(); };
$("lSup").onclick = () => { memo(); const a = absolus(L()), g = L().map((l, i) => i).filter(i => !sel.has(i)); let p = 0; seq().lignes = g.map(i => { const l = L()[i]; l.d = a[i] - p; p = a[i]; return l; }); sel.clear(); rendreLignes(); sauver(); reJoue(); };
$("lVers").onclick = () => { const i = [...sel][0], m = L()[i]; const cs = P.devices.filter(d => d.host !== m.dev).map(d => ({ d, c: el("input", { type: "checkbox", checked: d.type === type(m.dev) }) })), dl = el("input", { value: 10, inputMode: "numeric", style: "width:80px" });
  if (!cs.length) return toast("Ajoutez d'abord d'autres périphériques dans Setup");
  dialogue("Copier vers plusieurs périphériques", [el("p", { cls: "note mono" }, ligneTexte(m)), ...cs.map(x => el("label", { cls: "ck" }, x.c, x.d.host, el("span", { cls: "aide" }, TYPES[x.d.type].nom))), el("label", { cls: "row", style: "margin-top:10px" }, "Attente entre deux envois (ms)", dl)], "Copier", () => {
    const v = cs.filter(x => x.c.checked), d = Math.max(0, Math.round(+dl.value) || 0); if (!v.length) return false; memo(); L().splice(i + 1, 0, ...v.map(x => ({ ...m, d, dev: x.d.host, note: "" }))); rendreLignes(); sauver(); reJoue(); }); };
$("txt").addEventListener("input", () => { memo("txt" + seq().id); const av = new Map(); L().forEach(l => l.note && av.set(ligneTexte(l), [...(av.get(ligneTexte(l)) || []), l.note])); const ls = lire($("txt").value); ls.forEach(l => { const n = av.get(ligneTexte(l)); if (n && n.length) l.note = n.shift(); }); seq().lignes = ls; sel.clear(); const x = $("txt").value; rendreLignes(); $("txt").value = x; detecter(ls); sauver(); reJoue(); });
$("txt").addEventListener("blur", () => etat());

/* ===== Périphériques ===== */
function deviner(h, ls) { const n = h.toLowerCase();
  if (/dmx.*mp3/.test(n)) return "BOITADMXMP3"; if (/dmx/.test(n)) return "BOITADMX"; if (/mp3/.test(n)) return "BOITAMP3"; if (/clik|btk/.test(n)) return "BOITACLIK"; if (/^fs8/.test(n)) return "FS8"; if (/pix/.test(n)) return "PIXLED"; if (/step|a4988/.test(n)) return "STEPPER"; if (/vibr/.test(n)) return "VIBROSC"; if (/sonar/.test(n)) return "SONAR"; if (/sniffer/.test(n)) return "SNIFFER";
  const s = Object.keys(TYPES).filter(k => k !== "LOCAL" && k !== "AUTRE").map(k => [k, ls.filter(l => l.dev === h && TYPES[k].cmds.some(c => c.re.test(l.adr))).length]).sort((a, b) => b[1] - a[1]); return s[0][1] > s[1][1] ? s[0][0] : "AUTRE"; }
function detecter(ls) { const nv = [...new Set(ls.map(l => l.dev))].filter(h => h && h !== "localhost" && !dev(h) && ls.some(l => l.dev === h && l.adr[0] === "/")); if (!nv.length) return; nv.forEach(h => P.devices.push({ host: h, type: deviner(h, ls), mems: "", lat: 0 })); rendreDevs(); rendreFiltres(); const x = $("txt").value; rendreLignes(); $("txt").value = x;
  const inc = P.devices.filter(d => nv.includes(d.host) && d.type === "AUTRE").length; toast(nv.length + " périphérique(s) ajouté(s) depuis le texte" + (inc ? `, ${inc} sans type reconnu : à préciser dans Setup` : "")); }
const nettoyer = h => h.trim().replace(/[<'"]/g, "");
$("devAjout").onclick = () => { const hs = $("devNoms").value.split(/[\s,;]+/).map(nettoyer).filter(Boolean); if (!hs.length) return $("devNoms").focus(); const ok = [...new Set(hs)].filter(h => h !== "localhost" && !dev(h)); if (ok.length < hs.length) toast("Hostname déjà dans la liste : chaque appareil doit avoir le sien"); if (!ok.length) return; memo(); ok.forEach(h => P.devices.push({ host: h, type: $("devType").value, mems: "", lat: 0 })); $("devNoms").value = ""; $("devNoms").focus(); tout(); sauver(); };
/* Chargement partiel : ajoute les périphériques d'un autre projet, sans toucher à ceux déjà présents */
function ajouterDevs(p) {
  if (!p || !Array.isArray(p.devices)) throw new Error("Ce fichier ne contient pas de périphériques.");
  const ds = normaliser({ sequences: [], devices: p.devices }).devices.filter(d => d.host && d.host !== "localhost"), nv = ds.filter((d, i) => !dev(d.host) && ds.findIndex(x => x.host === d.host) === i), deja = ds.length - nv.length;
  if (nv.length) { memo(); P.devices.push(...nv); tout(); sauver(); reJoue(); }
  toast((nv.length ? `${nv.length} périphérique${nv.length > 1 ? "s" : ""} ajouté${nv.length > 1 ? "s" : ""}` : "Aucun périphérique à ajouter") + (deja ? ` · ${deja} déjà dans la liste, inchangé${deja > 1 ? "s" : ""}` : ""));
}
$("devJson").onclick = () => $("fDevs").click();
$("fDevs").onchange = async e => { const f = e.target.files[0]; e.target.value = ""; if (!f) return; try { ajouterDevs(JSON.parse(await f.text())); } catch (x) { toast(x instanceof SyntaxError ? "Fichier projet illisible" : x.message); } };
$("devNoms").onkeydown = e => { if (e.key === "Enter") $("devAjout").click(); };
const optionsType = v => Object.entries(TYPES).filter(([k]) => k !== "LOCAL").map(([k, t]) => el("option", { value: k, selected: k === v }, t.nom));
function rendreDevs() {
  $("nbDev").textContent = P.devices.length || "";
  $("devs").replaceChildren(...P.devices.map((d, i) => el("div", { cls: "dev" }, el("div", { cls: "l1" }, el("span", { cls: "puce", style: "background:" + TYPES[d.type].coul }),
    el("input", { cls: "mono", value: d.host, "aria-label": "Hostname", onchange: e => { const h = nettoyer(e.target.value).replace(/\s+/g, "-"); if (!h || h === "localhost" || (h !== d.host && dev(h))) { toast("Hostname vide ou déjà utilisé"); e.target.value = d.host; return; } memo(); toutesLignes().forEach(l => { if (l.dev === d.host) l.dev = h; }); P.audios.forEach(a => { if (a.cible === "d:" + d.host) a.cible = "d:" + h; }); d.host = h; tout(); sauver(); } }),
    el("select", { "aria-label": "Type de " + d.host, onchange: e => { memo(); d.type = e.target.value; tout(); sauver(); reJoue(); } }, optionsType(d.type)),
    el("button", { cls: "ic", "aria-label": "Retirer " + d.host, title: "Retirer", onclick: () => { memo(); P.devices.splice(i, 1); tout(); sauver(); } }, "×")),
    (TYPES[d.type].cmds.some(c => c.ps.some(p => p.t === "m")) || TYPES[d.type].mp3) && el("div", { cls: "l2" },
      ...(TYPES[d.type].cmds.some(c => c.ps.some(p => p.t === "m")) ? [el("label", { htmlFor: "m" + i }, "Mémoires"), el("input", { id: "m" + i, value: d.mems, placeholder: "ROUGE, NOIR…", oninput: e => { memo("m" + i); d.mems = e.target.value; sauver(); } })] : []),
      ...(TYPES[d.type].mp3 ? [el("label", { htmlFor: "r" + i, title: "Temps entre le message et le début du son, à mesurer sur l'appareil" }, "Retard du son ms"), el("input", { id: "r" + i, value: d.lat, inputMode: "numeric", oninput: e => { if (/^\d{0,5}$/.test(e.target.value)) { memo("r" + i); d.lat = +e.target.value; apres(); } } })] : [])))));
}

/* ===== Filtres ===== */
function rendreFiltres() { $("filtreTxt").value = P.filtre.txt; const ouverts = new Set([...$("filtres").querySelectorAll("details[open]")].map(d => d.dataset.t)), ts = [...new Set(P.devices.map(d => d.type))].filter(t => TYPES[t].cmds.length);
  $("filtres").replaceChildren(...(ts.length ? ts.map(t => el("details", { "data-t": t, open: ouverts.has(t) }, el("summary", {}, TYPES[t].nom), ...[...new Set(TYPES[t].cmds.map(c => c.cat))].map(cat => { const on = catVisible(t, cat);
    return el("div", { cls: "cat" }, el("label", {}, el("input", { type: "checkbox", checked: on, "data-cat": t + "|" + cat, onchange: e => { memo(); P.filtre.cats[t + "|" + cat] = e.target.checked; rendreFiltres(); sauver(); } }), el("b", {}, cat)),
      on && el("div", { cls: "sous" }, TYPES[t].cmds.filter(c => c.cat === cat && !c.cache).map(c => el("label", { title: c.desc }, el("input", { type: "checkbox", checked: P.filtre.cmds[t + "|" + c.adr] !== false, onchange: e => { memo(); P.filtre.cmds[t + "|" + c.adr] = e.target.checked; sauver(); } }), c.adr.replace("{n}", "n"))))); }))) : [el("p", { cls: "note" }, "Les familles de messages apparaissent ici pour chaque type d'appareil ajouté.")])); }
$("filtreTxt").oninput = e => { memo("ft"); P.filtre.txt = e.target.value; sauver(); };

/* ===== Audio ===== */
let ctx; function actx() { if (!ctx) { const C = window.AudioContext || window.webkitAudioContext; try { ctx = new C({ sampleRate: 32000 }); } catch { ctx = new C(); } } return ctx; }
const PIC = 200; /* crêtes par seconde */
async function decoder(a, blob) { const buf = await actx().decodeAudioData(await blob.arrayBuffer()), n = Math.ceil(buf.duration * PIC), pics = new Float32Array(n), cs = []; for (let c = 0; c < buf.numberOfChannels; c++) cs.push(buf.getChannelData(c));
  const pas = buf.sampleRate / PIC; for (let i = 0; i < n; i++) { let m = 0; for (const d of cs) for (let k = Math.floor(i * pas), f = Math.min(d.length, Math.floor((i + 1) * pas)); k < f; k++) { const v = Math.abs(d[k]); if (v > m) m = v; } pics[i] = m; } tampons.set(a.id, { buf, pics }); }
async function chargerAudios(fs, remplace) { for (const f of fs) { const attendu = remplace || P.audios.find(x => x.nom === f.name && !tampons.has(x.id)); const a = attendu || { id: uid(), nom: f.name, taille: f.size, cible: "", cmd: "/playFILE", num: 1 };
    toast("Lecture de " + f.name + "…"); try { await decoder(a, f); } catch { toast("Fichier audio illisible : " + f.name); continue; }
    memo(); if (attendu) { const b = P.audios.find(x => x.id === a.id); if (b) Object.assign(b, { nom: f.name, taille: f.size }); }
    else { const m = P.devices.find(d => TYPES[d.type].mp3); a.cible = m ? "d:" + m.host : "s:" + seq().id; const num = (f.name.match(/^0*(\d{1,4})\D/) || [])[1]; a.num = +num || Math.max(0, ...P.audios.filter(x => x.cible === a.cible).map(x => x.num)) + 1; P.audios.push(a); }
    try { await dbOp("audio", "readwrite", o => o.put(f.slice(0, f.size, f.type), a.id)); } catch { toast("Audio chargé, mais pas gardé dans le navigateur (place insuffisante)"); }
    rendreAudios(); sauver(); $("toast").hidden = true; toutVoir(); } reJoue(); }
$("audAjout").onclick = () => $("fAudio").click(); $("fAudio").onchange = e => { chargerAudios([...e.target.files]); e.target.value = ""; };
function rendreAudios() { const ms = P.devices.filter(d => TYPES[d.type].mp3);
  $("auds").replaceChildren(...(P.audios.length ? P.audios.map((a, i) => { const t = tampons.get(a.id), m = k => v => { memo(); a[k] = v; rendreAudios(); dessiner(); sauver(); reJoue(); };
    return el("div", { cls: "aud" }, el("div", { cls: "row", style: "flex-wrap:nowrap;justify-content:space-between" }, el("span", { cls: "nf" }, a.nom), el("button", { cls: "ic", "aria-label": "Retirer " + a.nom, onclick: () => { memo(); P.audios.splice(i, 1); rendreAudios(); apres(); } }, "×")),
      t ? el("div", { cls: "aide" }, fmt(t.buf.duration * 1000)) : el("div", { cls: "msg warn" }, "Fichier à recharger ", el("button", { cls: "btn g p", onclick: () => { const f = el("input", { type: "file", accept: "audio/*", onchange: () => f.files[0] && chargerAudios([f.files[0]], a) }); f.click(); } }, "Choisir")),
      el("div", { cls: "row", style: "margin-top:5px" }, el("select", { "aria-label": "Où est ce fichier", style: "flex:1 1 130px", onchange: e => m("cible")(e.target.value) }, ms.map(d => el("option", { value: "d:" + d.host, selected: a.cible === "d:" + d.host }, "Dans " + d.host)), P.sequences.map(s => el("option", { value: "s:" + s.id, selected: a.cible === "s:" + s.id }, "Piste guide de « " + s.nom + " »")), !ms.some(d => a.cible === "d:" + d.host) && !P.sequences.some(s => a.cible === "s:" + s.id) && el("option", { value: a.cible, selected: true }, "À associer")),
        a.cible[0] === "d" && el("select", { "aria-label": "Commande", onchange: e => m("cmd")(e.target.value) }, ["/playFILE", "/playFOLDER"].map(c => el("option", { value: c, selected: a.cmd === c }, c))), a.cible[0] === "d" && el("input", { "aria-label": "Numéro", value: a.num, inputMode: "numeric", style: "width:58px", onchange: e => m("num")(Math.max(1, Math.round(+e.target.value) || 1)) })),
      a.cible[0] === "d" && t && el("button", { cls: "btn g p", style: "margin-top:6px", onclick: () => inserer({ ...neuve(), dev: a.cible.slice(2), adr: a.cmd, args: String(a.num) }, Math.round(posActuelle())) }, "Lancer ce son au curseur")); }) : [el("p", { cls: "note" }, "Chargez le même fichier que sur la carte SD de la BOITAMP3 : sa forme d'onde se place sur la ligne qui le lance.")])); }
/* Sons entendus pendant la séquence, d'après les messages envoyés aux lecteurs */
function segments() { const ls = L(), t = absolus(ls), out = [], st = {};
  for (const a of P.audios) if (a.cible === "s:" + seq().id && tampons.has(a.id)) out.push({ a, t: 0, off: 0, dur: tampons.get(a.id).buf.duration * 1000, vols: [[0, 1]] });
  const fin = (s, T) => { if (s.g) { s.g.dur = Math.max(0, Math.min(s.g.dur, T - s.g.t)); s.off = s.g.off + s.g.dur; s.g = null; } };
  const go = (s, a, T, off) => { fin(s, T); s.a = a; s.off = off; const b = a && tampons.get(a.id); if (!b) return; s.g = { a, t: T, off, dur: Math.max(0, b.buf.duration * 1000 - off), vols: [[T, s.v / 30]] }; out.push(s.g); };
  ls.forEach((l, i) => { const d = dev(l.dev); if (!d || !TYPES[d.type].mp3) return; const s = st[l.dev] ||= { v: 30, num: 0, off: 0 }, T = t[i] + d.lat, v = (jetons(l.args)[0] || {}).v, tr = (c, n) => P.audios.find(a => a.cible === "d:" + l.dev && a.cmd === c && a.num === n);
    if (l.adr === "/playFILE" || l.adr === "/playFOLDER") { s.num = Math.trunc(+v) || 0; s.cmd = l.adr; go(s, tr(l.adr, s.num), T, 0); }
    else if ((l.adr === "/nextMP3" || l.adr === "/prevMP3") && s.cmd === "/playFILE") { s.num = Math.max(1, s.num + (l.adr === "/nextMP3" ? 1 : -1)); go(s, tr(s.cmd, s.num), T, 0); }
    else if (l.adr === "/pauseMP3") { fin(s, T); s.pause = 1; } else if (l.adr === "/playMP3") { if (!s.g && s.a && s.pause) go(s, s.a, T, s.off); s.pause = 0; } else if (l.adr === "/stopMP3") { fin(s, T); s.a = null; }
    else if (l.adr === "/volumeMP3") { s.v = Math.max(0, Math.min(30, v === "plus" || v === "+" ? s.v + 1 : v === "moins" || v === "-" ? s.v - 1 : Number.isFinite(+v) ? Math.trunc(+v) : s.v)); if (s.g) s.g.vols.push([T, s.v / 30]); } });
  return out.filter(g => g.dur > 0); }
const duree = () => { const t = absolus(L()); return Math.max(t.length ? t[t.length - 1] : 0, ...segments().map(g => g.t + g.dur), 0); };
const posActuelle = () => joue ? Math.max(joue.p0, joue.p0 + (ctx.currentTime - joue.t0 - (ctx.outputLatency || 0)) * 1000) : pos;
function demarrer(p) { arreterSons(); const c = actx(), t0 = c.currentTime + .06; joue = { p0: p, t0, n: [] };
  for (const g of segments()) { const f = g.t + g.dur; if (f <= p) continue; const s = c.createBufferSource(), v = c.createGain(); s.buffer = tampons.get(g.a.id).buf; s.connect(v).connect(c.destination); const sk = Math.max(0, p - g.t), q = t0 + Math.max(0, g.t - p) / 1000;
    let g0 = 1; for (const [T, x] of g.vols) if (T <= Math.max(p, g.t)) g0 = x; v.gain.setValueAtTime(g0, 0); for (const [T, x] of g.vols) if (T > Math.max(p, g.t)) v.gain.setValueAtTime(x, t0 + (T - p) / 1000); s.start(q, (g.off + sk) / 1000, (g.dur - sk) / 1000); joue.n.push(s); } }
function arreterSons() { if (joue) joue.n.forEach(s => { try { s.stop(); } catch {} s.disconnect(); }); }
async function lecture() { if (joue) { pos = posActuelle(); arreterSons(); joue = null; $("tPlay").textContent = "Lecture"; return dessiner(); } const c = actx(); await c.resume(); if (pos >= duree()) pos = 0; demarrer(pos); $("tPlay").textContent = "Pause"; boucle(); }
let tj; function reJoue() { if (!joue) return; clearTimeout(tj); tj = setTimeout(() => joue && demarrer(posActuelle()), 120); }
function boucle() { if (!joue) return; if ($("pSeq").hidden) return lecture(); const p = posActuelle(); if (p > duree() + 300) { arreterSons(); joue = null; pos = 0; $("tPlay").textContent = "Lecture"; return dessiner(); } const x = p / 1000 * pps, w = $("tl"), vue = w.clientWidth - G(); if (!glisse && (x > w.scrollLeft + vue * .85 || x < w.scrollLeft)) w.scrollLeft = x - vue * .15; dessiner(); requestAnimationFrame(boucle); }
function aller(p) { pos = Math.max(0, p); if (joue) demarrer(pos); dessiner(); }
$("tPlay").onclick = lecture; $("tDebut").onclick = () => { aller(0); $("tl").scrollLeft = 0; };

/* ===== Ligne de temps ===== */
const G = () => innerWidth < 700 ? 74 : 116, HR = 24, HO = 56, HL = 24; let glisse = null, derniere = -1;
const pistes = () => [...new Set(L().map(l => l.dev || "?"))];
/* Disposition : pistes guides en haut, puis pour chaque périphérique sa bande audio (s'il joue un son) et ses points */
function dispo(ps, sg) { let y = HR; const bandes = [], pts = {}, bande = (nom, coul, s) => { bandes.push({ nom, coul, s, y }); y += HO; };
  sg.filter(s => s.a.cible[0] === "s").forEach(s => bande("Guide", "#c9d0d6", [s]));
  for (const p of ps) { const s = sg.filter(s => s.a.cible === "d:" + p); if (s.length) bande("", clair(coul(p)), s); pts[p] = y; y += HL; }
  return { bandes, pts, H: Math.max(y, HR + HL) + 8 }; }
function zoomer(f, x) { const w = $("tl"), vx = x ?? (w.clientWidth - G()) / 2, t = (w.scrollLeft + vx) / pps; pps = Math.max(.5, Math.min(1500, pps * f)); dessiner(); w.scrollLeft = t * pps - vx; dessiner(); }
function toutVoir() { if ($("pSeq").hidden) return; pps = Math.max(.5, Math.min(400, ($("tl").clientWidth - G() - 24) / Math.max(5, duree() / 1000))); $("tl").scrollLeft = 0; dessiner(); }
function dessiner() {
  if ($("pSeq").hidden) return; const w = $("tl"), cv = $("cv"), W = w.clientWidth, g = G(), ps = pistes(), sg = segments(), { bandes, pts, H } = dispo(ps, sg), r = devicePixelRatio || 1, t = absolus(L());
  $("esp").style.width = g + (duree() / 1000 + 3) * pps + "px"; if (cv.width !== Math.round(W * r) || cv.height !== Math.round(H * r)) { cv.width = Math.round(W * r); cv.height = Math.round(H * r); cv.style.width = W + "px"; cv.style.height = H + "px"; }
  const c = cv.getContext("2d"), sl = w.scrollLeft, X = ms => g + ms / 1000 * pps - sl; c.setTransform(r, 0, 0, r, 0, 0); c.fillStyle = "#2c3136"; c.fillRect(0, 0, W, H); c.font = "12px " + getComputedStyle(document.body).getPropertyValue("--fb");
  const pas = [.01, .05, .1, .5, 1, 2, 5, 10, 30, 60, 300, 600].find(p => p * pps >= 64) || 1800; c.textBaseline = "middle";
  for (let s = Math.floor(sl / pps / pas) * pas; s * pps - sl < W; s += pas) { const x = X(s * 1000); if (x < g - 1) continue; c.fillStyle = "#454c53"; c.fillRect(x, 0, 1, H); c.fillStyle = "#c9d0d6"; c.fillText(Math.floor(s / 60 + 1e-9) + ":" + (s % 60).toFixed(pas < .1 ? 2 : pas < 1 ? 1 : 0).padStart(pas < .1 ? 5 : pas < 1 ? 4 : 2, "0"), x + 4, HR / 2); }
  for (const bd of bandes) { const y = bd.y, h0 = HO - 4; c.fillStyle = "#272c31"; c.fillRect(g, y, W - g, h0);
    for (const s of bd.s) { const b = tampons.get(s.a.id), x0 = Math.max(g, X(s.t)), x1 = Math.min(W, X(s.t + s.dur)); if (x1 <= x0) continue; c.fillStyle = "rgba(255,255,255,.09)"; c.fillRect(x0, y, x1 - x0, h0); c.fillStyle = bd.coul;
      for (let x = Math.floor(x0); x < x1; x++) { const a = ((x - g + sl) / pps * 1000 - s.t + s.off) / 1000 * PIC, f = a + PIC / pps; let m = 0; for (let k = Math.max(0, Math.floor(a)); k <= f && k < b.pics.length; k++) if (b.pics[k] > m) m = b.pics[k]; const h = Math.max(1, m * (h0 - 4)); c.fillRect(x, y + h0 / 2 - h / 2, 1, h); }
      c.save(); c.beginPath(); c.rect(x0, y, x1 - x0, h0); c.clip(); c.fillStyle = "rgba(35,40,44,.85)"; c.fillRect(x0, y, c.measureText(s.a.nom).width + 10, 17); c.fillStyle = "#fff"; c.fillText(s.a.nom, x0 + 5, y + 9); c.restore(); } }
  ps.forEach((p, i) => { c.fillStyle = i % 2 ? "#30363c" : "#353b42"; c.fillRect(g, pts[p], W - g, HL); });
  L().forEach((l, i) => { const x = X(t[i]), y = pts[l.dev || "?"]; if (x < g - 6 || x > W + 6) return; const s = sel.has(i); c.fillStyle = "rgba(255,255,255," + (s ? .55 : .13) + ")"; c.fillRect(x, HR, 1, H - HR); c.fillStyle = clair(coul(l.dev)); c.beginPath(); c.arc(x, y + HL / 2, s ? 8 : 5.5, 0, 7); c.fill(); if (s) { c.strokeStyle = "#fff"; c.lineWidth = 2; c.stroke(); } });
  const p = posActuelle(), xp = X(p); if (xp >= g) { c.fillStyle = "#ff8a2b"; c.fillRect(xp - 1, 0, 2, H); }
  c.fillStyle = "#23282c"; c.fillRect(0, 0, g, H); ps.forEach((h, i) => { const y = pts[h] + HL / 2, son = bandes.some(b => b.s[0].a.cible === "d:" + h) ? HO : 0; c.fillStyle = clair(coul(h)); c.fillRect(0, y - 8 - son, 4, 16 + son); c.fillStyle = "#e8ecef"; let n = h; while (n.length > 3 && c.measureText(n).width > g - 16) n = n.slice(0, -2) + "…"; c.fillText(n, 10, y); }); bandes.forEach(b => { c.fillStyle = "#aab3bb"; c.fillText(b.nom || "Son", 10, b.y + HO / 2 - 2); });
  $("tPos").textContent = fmt(p); let d = -1; if (joue) for (let i = 0; i < t.length; i++) if (t[i] <= p) d = i; if (d !== derniere) { const tr = $("lignes").children; if (tr[derniere]) tr[derniere].classList.remove("joue"); if (tr[d]) tr[d].classList.add("joue"); derniere = d; }
}
const clair = h => "#" + [1, 3, 5].map(i => Math.round(parseInt(h.slice(i, i + 2), 16) * .5 + 255 * .5).toString(16).padStart(2, "0")).join("");
function viser(e) { const b = $("cv").getBoundingClientRect(), x = e.clientX - b.left, y = e.clientY - b.top, { pts } = dispo(pistes(), segments()), t = absolus(L()), tol = e.pointerType === "mouse" ? 8 : 16; let m = -1, dm = tol; L().forEach((l, i) => { const dx = Math.abs(G() + t[i] / 1000 * pps - $("tl").scrollLeft - x), dy = Math.abs(pts[l.dev || "?"] + HL / 2 - y); if (dx < dm + (sel.has(i) ? .5 : 0) && dy <= HL / 2 + 2) { dm = dx; m = i; } }); return { i: m, t: Math.max(0, (x - G() + $("tl").scrollLeft) / pps * 1000), x }; }
$("cv").addEventListener("pointerdown", e => { const v = viser(e); if (v.x < G() || e.button) return; if (v.i >= 0) { choisirLigne(v.i, {}); voirLigne(); const l = L()[v.i]; glisse = { l, x: e.clientX, i: v.i, base: absolus(L()), ls: [...L()], bouge: 0 }; $("cv").style.touchAction = "none"; } else { glisse = e.pointerType === "mouse" ? { tete: 1 } : null; aller(v.t); } try { $("cv").setPointerCapture(e.pointerId); } catch {} });
$("cv").addEventListener("pointermove", e => { if (!glisse) { $("cv").style.cursor = viser(e).i >= 0 ? "ew-resize" : "crosshair"; return; } if (glisse.tete) return aller(viser(e).t); const dx = e.clientX - glisse.x; if (!glisse.bouge && Math.abs(dx) < 3) return; if (!glisse.bouge) { memo(); glisse.bouge = 1; } const dt = Math.round(Math.max(-glisse.base[glisse.i], dx / pps * 1000)); seq().lignes = [...glisse.ls]; sel = new Set([glisse.i]); poserTemps(seq(), glisse.base.map((x, k) => k === glisse.i || (suite() && k > glisse.i) ? x + dt : x)); dessiner(); $("tPos").textContent = fmt(absolus(L())[[...sel][0]]); });
const finGlisse = () => { const g = glisse; glisse = null; $("cv").style.touchAction = "pan-x"; if (g && g.bouge) { rendreLignes(); voirLigne(); sauver(); reJoue(); } }; $("cv").addEventListener("pointerup", finGlisse); $("cv").addEventListener("pointercancel", finGlisse);
$("tl").addEventListener("scroll", () => joue || dessiner()); $("tl").addEventListener("wheel", e => { if (!e.ctrlKey && !e.metaKey) return; e.preventDefault(); zoomer(Math.exp(-e.deltaY * .003), e.clientX - $("cv").getBoundingClientRect().left - G()); }, { passive: false });
$("zP").onclick = () => zoomer(1.6); $("zM").onclick = () => zoomer(1 / 1.6); $("zT").onclick = toutVoir;
addEventListener("keydown", e => { const c = e.target, champ = c.matches("input:not([type=checkbox]),textarea,select"); if ($("dlg").open) return; if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z" && !champ) { e.preventDefault(); return annuler(); } if ($("pSeq").hidden || champ || e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.key === " " && !c.matches("button,summary,input")) { e.preventDefault(); lecture(); } else if (e.key.toLowerCase() === "k") caler(); else if (e.key.toLowerCase() === "n") $("tNouv").click(); else if (e.key === "Delete" && sel.size) $("lSup").click();
  else if ((e.key === "ArrowLeft" || e.key === "ArrowRight") && c === $("tl") && sel.size === 1) { e.preventDefault(); const i = [...sel][0]; deplacer(i, Math.max(0, absolus(L())[i] + (e.key === "ArrowLeft" ? -1 : 1) * (e.shiftKey ? 100 : 10))); } });

/* ===== Séquences ===== */
function rendreOnglets() { $("onglets").replaceChildren(...P.sequences.map((s, i) => el("button", { role: "tab", "aria-selected": String(i === S), onclick: () => changerSeq(i) }, s.nom || "(sans nom)")), el("button", { onclick: () => { memo(); let n = 1; while (P.sequences.some(s => s.nom === "sequence" + n)) n++; P.sequences.push({ id: uid(), nom: "sequence" + n, lignes: [] }); changerSeq(P.sequences.length - 1); $("seqNom").select(); } }, "+ Séquence")); if (document.activeElement !== $("seqNom")) $("seqNom").value = seq().nom; $("seqSup").disabled = P.sequences.length < 2; }
function changerSeq(i) { if (joue) lecture(); S = i; pos = 0; sel.clear(); ancre = -1; rendreOnglets(); rendreLignes(); toutVoir(); sauver(); }
$("seqNom").oninput = e => { memo("sn"); const s = seq(), av = s.nom; s.nom = e.target.value.replace(/[\r\n]/g, ""); if (av && s.nom && !P.sequences.some(x => x !== s && x.nom === av)) toutesLignes().forEach(l => { if (l.dev === "localhost" && l.adr === "/memory/recall" && l.args.replace(/"/g, "").trim() === av) l.args = guill(s.nom.trim(), { t: "q" }); }); rendreOnglets(); rendreAudios(); apres(); };
$("seqNom").onblur = () => { seq().nom = seq().nom.trim(); $("seqNom").value = seq().nom; etat(); };
$("seqDup").onclick = () => { memo(); P.sequences.splice(S + 1, 0, { id: uid(), nom: seq().nom + "-copie", lignes: seq().lignes.map(l => ({ ...l })) }); changerSeq(S + 1); };
$("seqSup").onclick = () => { memo(); P.sequences.splice(S, 1); changerSeq(Math.min(S, P.sequences.length - 1)); toast("Séquence supprimée. « Annuler » la rétablit."); };
$("nomProjet").oninput = e => { memo("np"); P.nom = e.target.value; sauver(); }; $("bUndo").onclick = annuler;

/* ===== Fichiers ===== */
function dialogue(titre, corps, ok, f) { const d = $("dlg"), b = ok && el("button", { cls: "btn", onclick: async () => { b.disabled = true; try { if (await f() !== false) d.close(); } finally { b.disabled = false; } } }, ok); d.replaceChildren(el("h2", {}, titre), ...corps, el("div", { cls: "pied" }, el("button", { cls: "btn g", onclick: () => d.close() }, ok ? "Annuler" : "Fermer"), b)); if (!d.open) d.showModal(); }
const pasVide = () => P.devices.length || P.audios.length || P.sequences.some(s => s.lignes.length);
function remplacer(f, quoi) { if (!pasVide()) return f(); dialogue(quoi, [el("p", {}, "Le projet affiché sera remplacé. Enregistrez-le d'abord si vous voulez le garder.")], "Continuer", f); }
function poserProjet(p) { if (joue) lecture(); P = p; S = 0; sel.clear(); pos = 0; hist.length = 0; $("bUndo").disabled = true; tampons.clear(); tout(); toutVoir(); ecrire(); }
$("bNouveau").onclick = () => remplacer(() => { ligneEnLigne = null; poserProjet(projetVide()); }, "Nouveau projet");
$("bFichier").onclick = () => telecharger(new Blob([JSON.stringify(P, null, 1)], { type: "application/json" }), nomFichier(P.nom || "projet-sniffer") + ".json");
$("bOuvrir").onclick = () => $("fOuvrir").click(); $("fOuvrir").onchange = e => { ouvrir([...e.target.files]); e.target.value = ""; };
async function retrouverAudios() { for (const a of P.audios) if (!tampons.has(a.id)) { try { const b = await dbOp("audio", "readonly", o => o.get(a.id)); if (b) await decoder(a, b); } catch {} } rendreAudios(); toutVoir(); }
async function ouvrir(fs) { const au = []; for (const f of fs) { if (/\.json$/i.test(f.name)) { let p; try { p = normaliser(JSON.parse(await f.text())); } catch (e) { toast(e instanceof SyntaxError ? "Fichier projet illisible" : e.message); continue; } remplacer(() => { ligneEnLigne = null; poserProjet(p); retrouverAudios(); }, "Ouvrir " + f.name); }
    else if (/\.(sniff|txt)$/i.test(f.name)) { const ls = lire(await f.text()), nom = f.name.replace(/\.(sniff|txt)$/i, ""); memo(); if (P.sequences.length === 1 && !L().length) Object.assign(seq(), { nom, lignes: ls }); else { P.sequences.push({ id: uid(), nom, lignes: ls }); S = P.sequences.length - 1; } changerSeq(S); detecter(ls); sauver(); }
    else if (f.type.startsWith("audio/") || /\.(mp3|wav|ogg|m4a|flac|aac)$/i.test(f.name)) au.push(f); else toast("Format non pris en charge : " + f.name); } if (au.length) chargerAudios(au); }
let dn = 0; const aFich = e => e.dataTransfer && [...e.dataTransfer.types].includes("Files"); addEventListener("dragenter", e => { if (aFich(e)) { dn++; document.body.classList.add("depot"); } }); addEventListener("dragleave", e => { if (aFich(e) && --dn <= 0) { dn = 0; document.body.classList.remove("depot"); } }); addEventListener("dragover", e => aFich(e) && e.preventDefault()); addEventListener("drop", e => { if (!aFich(e)) return; e.preventDefault(); dn = 0; document.body.classList.remove("depot"); ouvrir([...e.dataTransfer.files]); });
$("bExemple").onclick = () => { memo(); P.devices.length || (P.devices = [{ host: "BOITADMX", type: "BOITADMX", mems: "", lat: 0 }, { host: "BOITAMP3", type: "BOITAMP3", mems: "", lat: 0 }, { host: "RING-1", type: "PIXLED", mems: "ROUGE, VERT-FX, NOIR", lat: 0 }]); const ls = lire("0 BOITADMX /memory/recall cue1\n10 RING-1 /memory/recall NOIR\n500 BOITAMP3 /volumeMP3 25\n100 BOITAMP3 /playFILE 1\n2000 BOITADMX /subMaster/1 255 3000\n1500 RING-1 /memory/recall ROUGE\n4000 RING-1 /memory/recall VERT-FX\n3000 BOITADMX /subMaster/1 0 5000\n5000 RING-1 /memory/recall NOIR\n10 BOITAMP3 /stopMP3"); ls[3].note = "Lancement du son"; ls[4].note = "Ouverture"; seq().lignes = ls; tout(); detecter(ls); toutVoir(); sauver(); };

/* ===== Stockage en ligne (Apps Script + Drive) ===== */
async function api(action, d = {}) { let r; try { r = await fetch(API_URL, { method: "POST", body: JSON.stringify({ action, ...d }) }); r = await r.json(); } catch { throw new Error("Stockage en ligne injoignable. Vérifiez la connexion."); } if (!r.ok) { const e = new Error(r.erreur || "Erreur du stockage en ligne"); e.conflit = r.conflit; throw e; } return r; }
$("bLigne").onclick = () => { if (!API_URL) return dialogue("Stockage en ligne", [el("p", {}, "Le stockage en ligne n'est pas encore activé sur cette page. Le projet reste gardé dans ce navigateur, et « Enregistrer un fichier » en fait une copie.")]); ecranLigne(); };
async function ecranLigne() { let r; toast("Connexion…"); try { r = await api("liste"); } catch (e) { return toast(e.message); } $("toast").hidden = true;
  const inf = el("div", { cls: "msg" }), nom = el("input", { value: P.nom, placeholder: "Nom du projet", style: "flex:1" });
  const envoyer = async force => { P.nom = nom.value.trim(); if (!P.nom) { inf.className = "msg err"; inf.textContent = "Donnez un nom au projet"; return; } $("nomProjet").value = P.nom; inf.className = "msg"; const dit = t => inf.textContent = t;
    try { dit("Enregistrement…"); const meme = ligneEnLigne && ligneEnLigne.espace === r.espace && ligneEnLigne.nom === P.nom; const x = await api("enregistrer", { nom: P.nom, projet: P, version: meme ? ligneEnLigne.version : "", force: !!force }); ligneEnLigne = { espace: r.espace, nom: P.nom, version: x.version }; sauver(); toast("Projet enregistré en ligne" + (P.audios.length ? " (sons non envoyés, seulement leur nom)" : "")); $("dlg").close(); }
    catch (e) { inf.className = "msg err"; inf.replaceChildren(e.message + " "); if (e.conflit) inf.append(el("button", { cls: "btn d p", onclick: () => envoyer(true) }, "Remplacer")); } };
  dialogue("En ligne", [el("p", { cls: "note", style: "margin:0 0 10px" }, "Espace commun : les projets sont visibles et modifiables par toute personne qui utilise cette page. Les sons restent sur cet ordinateur : seul le nom du fichier est enregistré."), el("div", { cls: "row" }, nom, el("button", { cls: "btn", onclick: async e => { e.target.disabled = true; await envoyer(); e.target.disabled = false; } }, "Enregistrer en ligne")), inf, el("h2", { style: "margin-top:18px;font-size:17px" }, "Ouvrir un projet"),
    ...(r.projets.length ? r.projets.map(p => el("div", { cls: "row", style: "justify-content:space-between;border-top:1px solid var(--line);padding:7px 0" }, el("span", {}, p.nom, el("span", { cls: "aide" }, " " + new Date(p.version).toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" }))), el("span", { cls: "row" }, el("button", { cls: "btn g p", title: "Ajoute ses périphériques au projet ouvert", onclick: async e => { e.target.disabled = true; try { const x = await api("ouvrir", { id: p.id }); $("dlg").close(); ajouterDevs(x.projet); } catch (x) { toast(x.message); e.target.disabled = false; } } }, "Périphériques seuls"), el("button", { cls: "btn g p", onclick: () => remplacer(() => ouvrirLigne(p, r.espace), "Ouvrir « " + p.nom + " »") }, "Ouvrir")))) : [el("p", { cls: "note" }, "Aucun projet en ligne.")])]); }
async function ouvrirLigne(p, espace) { $("dlg").close(); toast("Ouverture…"); try { const r = await api("ouvrir", { id: p.id }); ligneEnLigne = { espace, nom: p.nom, version: r.version }; poserProjet(normaliser(r.projet));
    await retrouverAudios(); } catch (e) { toast(e.message); } }

/* ===== Démarrage ===== */
function tout() { $("nomProjet").value = P.nom; if (S >= P.sequences.length) S = 0; $("seqNom").value = seq().nom; rendreDevs(); rendreFiltres(); rendreAudios(); rendreOnglets(); rendreLignes(); }
function page() { const h = { "#setup": "Set", "#notice": "Not" }[location.hash] || "Seq"; for (const k of ["Seq", "Set", "Not"]) { $("p" + k).hidden = k !== h; k === h ? $("n" + k).setAttribute("aria-current", "page") : $("n" + k).removeAttribute("aria-current"); } fermerSug(); scrollTo(0, 0); if (h === "Seq") { rendreLignes(); dessiner(); } }
addEventListener("hashchange", page);
$("devType").append(...optionsType("BOITADMX")); $("bUndo").disabled = true;
(async () => { try { const r = await dbOp("kv", "readonly", o => o.get("projet")); if (r) { P = normaliser(r.P); S = r.S || 0; ligneEnLigne = r.ligneEnLigne || null; } } catch {} tout(); page(); toutVoir(); retrouverAudios(); })();
