/* ===== Comptes hardwareOSC (service commun à tous les outils) ===== */
const OUTIL = "sequenceur";
const dateC = v => v ? new Date(v).toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" }) : "—";
const memoire = { lire(k) { try { return localStorage.getItem(k) ?? sessionStorage.getItem(k); } catch { return null; } }, ecrire(k, v, durable) { try { this.effacer(k); (durable ? localStorage : sessionStorage).setItem(k, v); } catch {} }, effacer(k) { try { localStorage.removeItem(k); sessionStorage.removeItem(k); } catch {} } };
let session = null; try { session = JSON.parse(memoire.lire("compte-hwosc")); } catch {}
const admin = () => session && session.compte.role === "admin";
function poserSession(r, rester) { session = { jeton: r.jeton, compte: r.compte || session.compte, rester: !!rester }; memoire.ecrire("compte-hwosc", JSON.stringify(session), rester); menuCompte(); }
function finSession() { session = null; memoire.effacer("compte-hwosc"); menuCompte(); }
function menuCompte() { $("nCpt").textContent = session ? session.compte.login : "Se connecter"; $("nCpt").href = session ? "#compte" : "#connexion"; $("nAdm").hidden = !admin(); bandeau(); }
async function api(action, d = {}) {
  let r; try { r = await (await fetch(API_URL, { method: "POST", body: JSON.stringify({ action, outil: OUTIL, jeton: session ? session.jeton : "", ...d }) })).json(); } catch { throw new Error("Service en ligne injoignable. Vérifiez la connexion."); }
  if (r.ok) return r;
  if (r.session && session) { finSession(); location.hash = "#connexion"; r.erreur = "Votre connexion a expiré : reconnectez-vous."; }
  const e = new Error(r.installation || r.erreur === "Action inconnue" ? "Les comptes sont en cours d'installation. En attendant, enregistrez votre projet sur votre ordinateur." : r.erreur || "Erreur du service en ligne"); throw Object.assign(e, { conflit: r.conflit, attente: r.attente });
}
/* bouton qui attend la fin de l'action et affiche l'erreur éventuelle */
const actif = (cls, texte, f, o = {}) => el("button", { cls, ...o, onclick: async e => { const b = e.currentTarget; b.disabled = true; try { await f(); } catch (x) { toast(x.message); } finally { b.disabled = false; } } }, texte);

/* --- Formulaires --- */
function champ(nom, label, o = {}) { const i = el("input", { id: "f-" + nom, name: nom, required: true, ...o }); return { nom, i, n: el("div", { cls: "champ" }, el("label", { htmlFor: i.id }, label), i, o.aide && el("div", { cls: "aide" }, o.aide)) }; }
const coche = (nom, label) => { const i = el("input", { type: "checkbox", id: "f-" + nom }); return { nom, i, n: el("label", { cls: "ck" }, i, label) }; };
function formulaire(titre, intro, champs, bouton, f, ...pied) {
  const inf = el("div", { cls: "msg", role: "alert" }), b = el("button", { cls: "btn", type: "submit" }, bouton);
  const fo = el("form", { onsubmit: async e => { e.preventDefault(); b.disabled = true; inf.className = "msg"; inf.textContent = "Un instant…"; try { const v = {}; champs.forEach(c => v[c.nom] = c.i.type === "checkbox" ? c.i.checked : c.i.value); await f(v, inf); if (inf.textContent === "Un instant…") inf.textContent = ""; } catch (x) { inf.className = "msg err"; inf.replaceChildren(x.message); if (x.attente) inf.append(" ", actif("btn g p", "Renvoyer le mail", async () => { await api("renvoyer", { ident: fo.querySelector("input").value }); toast("Mail renvoyé"); }, { type: "button" })); } finally { b.disabled = false; } } },
    ...champs.map(c => c.n), inf, b);
  return el("section", { cls: "card etroit" }, el("h2", {}, titre), intro && el("p", { cls: "note", style: "margin:0 0 12px" }, intro), fo, pied.length > 0 && el("p", { cls: "note liens" }, ...pied));
}
const lienP = (h, t) => el("a", { href: h }, t);
const message = (titre, ...t) => el("section", { cls: "card etroit" }, el("h2", {}, titre), ...t.map(x => el("p", {}, x)));
const mdpNeuf = (label = "Mot de passe") => champ("mdp", label, { type: "password", autocomplete: "new-password", minLength: 8, maxLength: 200, aide: "8 caractères au moins" });
const mdpActuel = (label = "Mot de passe") => champ("ancien", label, { type: "password", autocomplete: "current-password", maxLength: 200 });
let apresConnexion = null, lienRecu = "";
function entrer() { const f = apresConnexion; apresConnexion = null; location.hash = "#sequence"; if (f) f(); }
const vues = {
  connexion: () => formulaire("Se connecter", "Un seul compte pour tous les outils hardwareOSC en ligne.", [champ("ident", "Mail ou login", { autocomplete: "username", autocapitalize: "none", spellcheck: false }), mdpActuel(), coche("rester", "Rester connecté sur cet ordinateur")], "Se connecter", async v => { poserSession(await api("connecter", { ident: v.ident, mdp: v.ancien, rester: v.rester }), v.rester); entrer(); }, lienP("#inscription", "Créer un compte"), lienP("#oubli", "Mot de passe oublié")),
  inscription: () => { const piege = champ("site", "Ne pas remplir", { required: false, tabIndex: -1, autocomplete: "off" }); piege.n.className = "piege"; piege.n.setAttribute("aria-hidden", "true");
    return formulaire("Créer un compte", "Votre adresse sert à vous connecter et à retrouver votre mot de passe. Vous pouvez supprimer votre compte à tout moment.", [champ("mail", "Mail", { type: "email", autocomplete: "email", maxLength: 120 }), champ("login", "Login", { autocomplete: "username", autocapitalize: "none", spellcheck: false, minLength: 3, maxLength: 30, pattern: "[A-Za-z0-9][A-Za-z0-9_\\-]{2,29}", aide: "Lettres sans accent, chiffres, - et _. Il ne pourra pas être changé." }), mdpNeuf(), piege], "Créer mon compte", async v => { await api("inscrire", v); $("pCpt").replaceChildren(message("Vérifiez vos mails", "Un mail vient d'être envoyé à " + v.mail.trim() + ". Ouvrez le lien qu'il contient dans les 48 heures pour activer votre compte.", "Rien reçu ? Regardez dans les courriers indésirables.")); }, lienP("#connexion", "J'ai déjà un compte")); },
  oubli: () => formulaire("Mot de passe oublié", "Vous recevrez un lien pour en choisir un nouveau.", [champ("ident", "Mail ou login", { autocomplete: "username", autocapitalize: "none", spellcheck: false })], "Recevoir le lien", async v => { await api("oubli", v); $("pCpt").replaceChildren(message("Vérifiez vos mails", "Si un compte existe pour « " + v.ident.trim() + " », un lien vient d'être envoyé. Il est valable une heure.")); }, lienP("#connexion", "Se connecter")),
  confirmer: () => formulaire("Activer mon compte", "Entrez le mot de passe choisi à l'inscription.", [mdpActuel(), coche("rester", "Rester connecté sur cet ordinateur")], "Activer", async v => { poserSession(await api("confirmer", { lien: lienRecu, mdp: v.ancien, rester: v.rester }), v.rester); toast("Compte activé. Bienvenue !"); entrer(); }, lienP("#connexion", "Se connecter")),
  motdepasse: () => formulaire("Nouveau mot de passe", null, [mdpNeuf("Nouveau mot de passe")], "Enregistrer", async v => { const r = await api("nouveauMdp", { lien: lienRecu, mdp: v.mdp }); toast("Mot de passe changé pour " + r.login + ". Connectez-vous."); location.hash = "#connexion"; }, lienP("#oubli", "Demander un autre lien")),
  compte: () => el("div", { cls: "col" },
    el("section", { cls: "card etroit" }, el("h2", {}, session.compte.login), el("p", {}, session.compte.mail + (admin() ? " · administrateur" : "")), el("div", { cls: "row" }, el("button", { cls: "btn", onclick: () => ecranOuvrir() }, "Mes projets en ligne"), el("button", { cls: "btn g", onclick: deconnecter }, "Se déconnecter"))),
    formulaire("Changer de mot de passe", "Les autres ordinateurs connectés seront déconnectés.", [mdpActuel("Mot de passe actuel"), mdpNeuf("Nouveau mot de passe")], "Changer", async v => { poserSession(await api("changerMdp", { ...v, rester: session.rester }), session.rester); toast("Mot de passe changé"); page(); }),
    el("section", { cls: "card etroit" }, el("h2", {}, "Supprimer mon compte"), el("p", { cls: "note", style: "margin:0 0 10px" }, "Supprime votre compte et vos projets en ligne de tous les outils hardwareOSC."), el("button", { cls: "btn d", onclick: () => { const c = mdpActuel(), inf = el("div", { cls: "msg err" }); dialogue("Supprimer mon compte", [el("p", {}, "Tous vos projets en ligne seront supprimés. Enregistrez sur votre ordinateur ceux que vous voulez garder."), c.n, inf], "Supprimer définitivement", async () => { try { await api("supprimerCompte", { ancien: c.i.value }); finSession(); ligneEnLigne = null; sauver(); toast("Compte supprimé"); location.hash = "#accueil"; } catch (x) { inf.textContent = x.message; return false; } }); } }, "Supprimer mon compte"))),
};
function deconnecter() { const c = coche("eff", "Effacer aussi le projet ouvert sur cet ordinateur (conseillé sur un ordinateur partagé)"); dialogue("Se déconnecter", [c.n], "Se déconnecter", () => { finSession(); ligneEnLigne = null; if (c.i.checked) { poserProjet(projetVide()); dbOp("audio", "readwrite", o => o.clear()).catch(() => {}); } sauver(); location.hash = "#accueil"; }); }

/* --- Projets en ligne --- */
const chezAutre = () => admin() && ligneEnLigne && ligneEnLigne.pour;
function bandeau() { const b = $("bandeau"), a = chezAutre(); b.hidden = !a; if (a) b.replaceChildren(el("span", {}, "Projet « " + ligneEnLigne.nom + " » de ", el("b", {}, ligneEnLigne.login)), el("span", { cls: "row" }, actif("btn p", "Enregistrer chez " + ligneEnLigne.login, () => envoyerProjet(false)), el("button", { cls: "btn g p", title: "Le projet reste ouvert, mais n'est plus lié au compte de " + ligneEnLigne.login, onclick: () => { ligneEnLigne = null; sauver(); bandeau(); } }, "Détacher"))); }
async function envoyerProjet(force) { const pour = chezAutre() ? ligneEnLigne.pour : "", login = pour ? ligneEnLigne.login : "", chez = pour || session.compte.id, nom = P.nom.trim(); if (!nom) throw new Error("Donnez un nom au projet");
  const meme = ligneEnLigne && ligneEnLigne.chez === chez && ligneEnLigne.nom === nom; let x;
  try { x = await api("enregistrer", { nom, projet: P, pour, version: meme ? ligneEnLigne.version : "", force: !!force }); }
  catch (e) { if (!e.conflit) throw e; return dialogue("Remplacer « " + nom + " » ?", [el("p", {}, e.message), el("p", {}, "Pour garder les deux, annulez et changez le nom du projet.")], "Remplacer", async () => { try { await envoyerProjet(true); } catch (y) { toast(y.message); } }); }
  ligneEnLigne = { chez, pour, login, nom: x.nom, version: x.version }; if (x.nom !== P.nom) { P.nom = x.nom; $("nomProjet").value = P.nom; } sauver(); bandeau(); if (!force) $("dlg").close(); toast("Projet enregistré en ligne" + (login ? " chez " + login : "") + (P.audios.length ? " (sons non envoyés, seulement leur nom)" : "")); }
async function prendreProjet(r, lien) { ligneEnLigne = lien; poserProjet(normaliser(r.projet)); $("dlg").close(); location.hash = "#sequence"; bandeau(); await retrouverAudios(); }
function ligneProjet(nom, info, ouvrirP, ...plus) { const charger = async f => { toast("Ouverture…"); const r = await ouvrirP(); $("toast").hidden = true; return f(r); };
  return el("div", { cls: "projet" }, el("span", {}, nom, info && el("span", { cls: "aide" }, " " + info)), el("span", { cls: "row" }, ...plus, actif("btn g p", "Périphériques seuls", () => charger(r => { $("dlg").close(); ajouterDevs(r.projet); }), { title: "Ajoute ses périphériques au projet ouvert" }), el("button", { cls: "btn p", onclick: () => remplacer(async () => { try { await charger(r => prendreProjet(r, r.lien || null)); } catch (x) { toast(x.message); } }, "Ouvrir « " + nom + " »") }, "Ouvrir"))); }
const lignesExemples = xs => xs.map(p => ligneProjet(p.nom, "", () => api("ouvrirExemple", { id: p.id })));
/* Ouvrir et Enregistrer : même choix, en ligne ou sur l'ordinateur */
const ouEst = (titre, ...c) => el("section", { cls: "ou" }, el("h3", {}, titre), ...c);
const demanderCompte = (texte, suite) => [el("p", { cls: "note" }, texte), el("div", { cls: "row" }, el("button", { cls: "btn", onclick: () => { $("dlg").close(); apresConnexion = suite; location.hash = "#connexion"; } }, "Se connecter"), el("button", { cls: "btn g", onclick: () => { $("dlg").close(); apresConnexion = suite; location.hash = "#inscription"; } }, "Créer un compte"))];
function enregistrerIci() { telecharger(new Blob([JSON.stringify(P, null, 1)], { type: "application/json" }), nomFichier(P.nom.trim() || "projet-sniffer") + ".json"); $("dlg").close(); toast("Projet enregistré sur votre ordinateur, dans les téléchargements"); }
function ecranEnregistrer() {
  const nom = el("input", { value: P.nom, placeholder: "Nom du projet", "aria-label": "Nom du projet", style: "width:100%", oninput: e => { P.nom = e.target.value; $("nomProjet").value = P.nom; sauver(); } });
  dialogue("Enregistrer le projet", [nom,
    ouEst("En ligne", chezAutre() && el("p", { cls: "msg warn" }, "Ce projet appartient à " + ligneEnLigne.login + " : il sera enregistré chez " + ligneEnLigne.login + "."),
      ...(session ? [el("p", { cls: "note" }, "Dans votre compte, à retrouver sur tous vos ordinateurs."), actif("btn", "Enregistrer en ligne", () => envoyerProjet(false))] : demanderCompte("Avec un compte, à retrouver sur tous vos ordinateurs.", ecranEnregistrer))),
    ouEst("Sur mon ordinateur", el("p", { cls: "note" }, "Un fichier .json à garder ou à envoyer à quelqu'un."), el("button", { cls: session ? "btn g" : "btn", onclick: enregistrerIci }, "Enregistrer sur mon ordinateur")),
    P.audios.length > 0 && el("p", { cls: "note" }, "Les sons ne sont pas enregistrés avec le projet, seulement leur nom."),
    admin() && ouEst("Pour tous", el("p", { cls: "note" }, "Comme exemple, visible par tout le monde. Réservé aux administrateurs."), actif("btn g", "Publier le projet", publierExemple))].filter(Boolean));
  if (!P.nom) nom.focus();
}
async function ecranOuvrir(pour) {
  const z = el("div", {}, el("p", { cls: "note" }, "Chargement…")), ici = ouEst("Sur mon ordinateur", el("p", { cls: "note" }, "Un projet (.json), ou une séquence (.sniff) : elle s'ajoute au projet ouvert."), el("button", { cls: "btn g", onclick: () => { $("dlg").close(); $("fOuvrir").click(); } }, "Choisir un fichier"));
  const ex = ouEst("Exemples"); ex.hidden = true; if (!pour) api("exemples").then(x => { if (x.exemples.length) { ex.append(...lignesExemples(x.exemples)); ex.hidden = false; } }).catch(() => {});
  if (!session) return dialogue("Ouvrir un projet", [ouEst("En ligne", ...demanderCompte("Connectez-vous pour retrouver vos projets.", ecranOuvrir)), ici, ex]);
  dialogue(pour ? "Projets" : "Ouvrir un projet", [ouEst("En ligne", z), !pour && ici, !pour && ex].filter(Boolean));
  let r; try { r = await api("liste", { pour: pour || "" }); } catch (e) { if (!session) return $("dlg").close(), toast(e.message); z.replaceChildren(el("p", { cls: "msg err" }, e.message)); return; }
  session.compte = r.compte; memoire.ecrire("compte-hwosc", JSON.stringify(session), session.rester); menuCompte();
  const autre = pour ? r.chez : null, chez = r.chez.id, lien = (p, x) => ({ ...x, lien: { chez, pour: autre ? chez : "", login: autre ? autre.login : "", nom: p.nom, version: x.version } });
  if (autre) $("dlg").querySelector("h2").textContent = "Projets de " + autre.login;
  const liste = r.projets.map(p => ligneProjet(p.nom, dateC(p.version) + (p.admin ? " · modifié par l'administrateur le " + dateC(p.admin) : ""), async () => lien(p, await api("ouvrir", { id: p.id, pour: autre ? chez : "" })),
    el("button", { cls: "ic", "aria-label": "Supprimer " + p.nom, title: "Supprimer", onclick: () => dialogue("Supprimer « " + p.nom + " » ?", [el("p", {}, "Le projet en ligne sera supprimé. Celui ouvert dans ce navigateur ne change pas.")], "Supprimer", async () => { try { await api("supprimer", { id: p.id, pour: autre ? chez : "" }); toast("Projet supprimé"); setTimeout(() => ecranOuvrir(pour)); } catch (x) { toast(x.message); } }) }, "×"),
    p.avant && el("button", { cls: "btn g p", title: "Ouvre la version d'avant la modification de l'administrateur", onclick: () => remplacer(async () => { try { await prendreProjet(await api("ouvrir", { avant: p.avant, pour: autre ? chez : "" }), { chez, pour: autre ? chez : "", login: autre ? autre.login : "", nom: p.nom, version: p.version }); } catch (x) { toast(x.message); } }, "Ouvrir la version d'avant de « " + p.nom + " »") }, "Version d'avant")));
  z.replaceChildren(...(liste.length ? liste : [el("p", { cls: "note" }, "Aucun projet en ligne pour l'instant.")]));
}
async function publierExemple(force) { const nom = P.nom.trim(); if (!nom) throw new Error("Donnez un nom au projet"); try { await api("publierExemple", { nom, projet: P, force: force === true }); } catch (e) { if (!e.conflit) throw e; return dialogue("Remplacer l'exemple « " + nom + " » ?", [], "Remplacer", async () => { try { await publierExemple(true); } catch (x) { toast(x.message); } }); } $("dlg").close(); toast("Exemple publié : visible par tous"); }
$("bOuvrir").onclick = () => ecranOuvrir(); $("bEnreg").onclick = ecranEnregistrer;

/* --- Accueil et administration --- */
async function rendreAccueil() { $("aEntrer").replaceChildren(...(session ? [el("a", { cls: "btn", href: "#sequence" }, "Continuer"), el("button", { cls: "btn g", onclick: () => ecranOuvrir() }, "Mes projets en ligne")] : [el("a", { cls: "btn", href: "#sequence", onclick: () => memoire.ecrire("acces", "direct", true) }, "Accès direct"), el("a", { cls: "btn g", href: "#connexion" }, "Se connecter"), el("a", { cls: "btn g", href: "#inscription" }, "Créer un compte")]));
  if (!API_URL || rendreAccueil.fait) return; rendreAccueil.fait = true; try { const { exemples } = await api("exemples"); $("aEx").hidden = !exemples.length; $("aExL").replaceChildren(...lignesExemples(exemples)); } catch {} }
async function rendreAdmin() { const z = $("pAdm"); if (!admin()) { location.hash = session ? "#sequence" : "#connexion"; return; } z.replaceChildren(el("section", { cls: "card" }, el("p", {}, "Chargement…"))); let cs, ex; try { [{ comptes: cs }, { exemples: ex }] = await Promise.all([api("comptes"), api("exemples")]); } catch (e) { return z.replaceChildren(message("Administration", e.message)); }
  const gerer = (c, op, t, o) => actif(o && o.d ? "btn d p" : "btn g p", t, async () => { const f = async () => { await api("gererCompte", { id: c.id, op }); toast("C'est fait"); rendreAdmin(); }; if (!o) return f(); dialogue(t + " : " + c.login, [el("p", {}, o.q)], t, async () => { try { await f(); } catch (x) { toast(x.message); } }); });
  const corps = el("tbody"), rendre = q => corps.replaceChildren(...cs.filter(c => (c.login + " " + c.mail).includes(q)).map(c => el("tr", {}, el("td", {}, el("b", {}, c.login), el("div", { cls: "aide" }, c.mail)), el("td", {}, c.role), el("td", {}, c.etat), el("td", {}, dateC(c.cree)), el("td", {}, dateC(c.vu)), el("td", {}, el("div", { cls: "row" },
    c.etat !== "attente" && el("button", { cls: "btn p", onclick: () => ecranOuvrir(c.id) }, "Projets"),
    ...(c.id === session.compte.id ? [el("span", { cls: "aide" }, "vous")] : [c.etat === "attente" && gerer(c, "activer", "Activer"), c.etat === "actif" && gerer(c, "bloquer", "Bloquer", { q: "Il ne pourra plus se connecter. Ses projets sont conservés." }), c.etat === "bloqué" && gerer(c, "debloquer", "Débloquer"),
      c.etat === "actif" && c.role === "user" && gerer(c, "admin", "Nommer admin", { q: "Il pourra gérer les comptes et ouvrir tous les projets." }), c.role === "admin" && gerer(c, "user", "Retirer admin"), gerer(c, "supprimer", "Supprimer", { d: 1, q: "Son compte et ses projets en ligne seront supprimés. Le dossier reste 30 jours dans la corbeille du Drive." })]))))));
  rendre("");
  z.replaceChildren(el("section", { cls: "card" }, el("h2", {}, "Comptes", el("small", {}, cs.length + " compte" + (cs.length > 1 ? "s" : ""))), el("input", { placeholder: "Chercher un login ou un mail", "aria-label": "Chercher", style: "width:min(320px,100%)", oninput: e => rendre(e.target.value.trim().toLowerCase()) }), el("div", { cls: "tb" }, el("table", { cls: "adm" }, el("thead", {}, el("tr", {}, ...["Compte", "Rôle", "État", "Créé", "Dernière connexion", ""].map(t => el("th", {}, t)))), corps))),
    el("section", { cls: "card" }, el("h2", {}, "Exemples pour tous"), ...(ex.length ? ex.map(p => el("div", { cls: "projet" }, p.nom, gererEx(p))) : [el("p", { cls: "note" }, "Aucun exemple. Pour en publier un : ouvrez le projet, puis Enregistrer > Publier le projet.")])));
  function gererEx(p) { return el("button", { cls: "btn d p", onclick: () => dialogue("Supprimer l'exemple « " + p.nom + " » ?", [], "Supprimer", async () => { try { await api("supprimerExemple", { id: p.id }); rendreAdmin(); } catch (x) { toast(x.message); } }) }, "Supprimer"); } }

/* --- Pages --- */
function page() {
  let h = decodeURIComponent(location.hash.slice(1)); const m = h.match(/^(confirmer|motdepasse)=(.+)$/);
  if (m) { lienRecu = m[2]; h = m[1]; history.replaceState(null, "", location.pathname + location.search + "#" + h); } /* le lien ne reste pas dans l'adresse */
  if (!h) h = session || memoire.lire("acces") === "direct" || location.protocol === "file:" ? "sequence" : "accueil";
  if (h === "compte" && !session) h = "connexion"; if ((h === "confirmer" || h === "motdepasse") && !lienRecu) h = "connexion"; if (h === "connexion" && session) h = "compte";
  const p = { setup: "Set", notice: "Not", accueil: "Acc", admin: "Adm" }[h] || (vues[h] ? "Cpt" : "Seq");
  for (const k of ["Seq", "Set", "Not", "Acc", "Cpt", "Adm"]) { $("p" + k).hidden = k !== p; const n = $("n" + k); if (n) k === p ? n.setAttribute("aria-current", "page") : n.removeAttribute("aria-current"); }
  document.body.classList.toggle("simple", ["Acc", "Cpt", "Adm"].includes(p)); fermerSug(); scrollTo(0, 0); menuCompte();
  if (p === "Seq") { rendreLignes(); dessiner(); } else if (p === "Cpt") { $("pCpt").replaceChildren(vues[h]()); const i = $("pCpt").querySelector("input"); if (i && h !== "compte") i.focus(); } else if (p === "Acc") rendreAccueil(); else if (p === "Adm") rendreAdmin();
}
addEventListener("hashchange", page);
