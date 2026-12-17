/* ===== Messages OSC par type d'appareil (relevés dans les firmwares) =====
   [catégorie, adresse, description, paramètres]
   adresse : {n} = numéro (bornes dans le 5e élément), {nom} = nom libre
   paramètre : "nom:type:min:max:défaut" ; type i entier, f décimal, s texte, m mémoire, q séquence ;
   "?" devant le nom = facultatif ; "*" = répétable ; valeurs proposées après "|" */
const RESEAU = (avecNet) => [
  ["Réseau", "/helloworld", "L'appareil se ré-annonce", []],
  ["Réseau", "/restartAP", "Oublie le WiFi et redémarre (attention en spectacle)", []],
  ...(avecNet ? [
    ["Réseau", "/POOL_REQUEST", "Demande sa configuration réseau", ["demande:i:1:1:1"]],
    ["Réseau", "/network/ip", "Adresse de retour", ["ip:s"]],
    ["Réseau", "/network/port", "Port de retour", ["port:i:1:65535:8889"]],
    ["Réseau", "/network/control/ip", "IP control", ["ip:s"]],
    ["Réseau", "/network/control/port", "Port control", ["port:i:1:65535:8889"]],
    ["Réseau", "/network/isole/ip", "IP isolé", ["ip:s"]],
    ["Réseau", "/network/isole/port", "Port isolé", ["port:i:1:65535:8889"]],
    ["Réseau", "/network/groupe/ip", "IP groupe", ["ip:s"]],
    ["Réseau", "/network/groupe/port", "Port groupe", ["port:i:1:65535:8889"]],
    ["Réseau", "/network/printState", "Envoie l'état réseau au control", []],
  ] : []),
];
const MEMOIRES = [
  ["Mémoires", "/memory/recall", "Rappelle une mémoire", ["mémoire:m"]],
  ["Mémoires", "/memory/recall/{nom}", "Rappelle une mémoire (nom dans l'adresse)", [], { cache: 1 }],
  ["Enregistrement", "/memory/record", "Enregistre l'état dans une mémoire", ["mémoire:m"]],
  ["Enregistrement", "/memory/record/{nom}", "Enregistre (nom dans l'adresse)", [], { cache: 1 }],
  ["Enregistrement", "/memory/delete", "Supprime une mémoire", ["mémoire:m"]],
  ["Enregistrement", "/memory/delete/{nom}", "Supprime (nom dans l'adresse)", [], { cache: 1 }],
  ["Enregistrement", "/memory/deleteAll", "Supprime toutes les mémoires", []],
  ["Enregistrement", "/memory/list", "Envoie la liste des mémoires", []],
  ["Enregistrement", "/autostart", "1 enregistre, 0 efface l'état de démarrage", ["état:i:0:1:1|0,1"]],
];
const DMX = [
  ["Mémoires", "/memory/recall", "Rappelle une cue (cue1 à cue16, autostart)", ["cue:m"]],
  ["Mémoires", "/BOITADMX/go", "Cue suivante (adresse fixe, quel que soit le hostname)", []],
  ["Submasters", "/subMaster/{n}", "Niveau d'un submaster, avec fondu", ["valeur:i:0:255:255|0,64,128,192,255", "?temps ms:i:0:3600000:1000|0,500,1000,2000,5000"], { n: [1, 64] }],
  ["Submasters", "/subMaster/time", "Temps du fader Time", ["temps ms:i:0:25500:1000|0,500,1000,2000,5000"]],
  ["Flash", "/subMaster/{n}/flash", "Flash d'un submaster (0 = relâché)", ["valeur:i:0:255:255|0,255"], { n: [1, 64] }],
  ["Substicks", "/subMaster/page", "Page des sticks", ["page:i:1:8:1|1,2,3,4,5,6,7,8"]],
  ["Substicks", "/subStick/{n}", "Niveau d'un stick de la page courante", ["valeur:i:0:255:255|0,64,128,192,255", "?temps ms:i:0:3600000:1000|0,500,1000,2000"], { n: [1, 8] }],
  ["Substicks", "/subStick/{n}/flash", "Flash d'un stick (0 = relâché)", ["valeur:i:0:255:255|0,255"], { n: [1, 8] }],
  ["Substicks", "/subStick/{n}/scaleOne", "Ajoute un pas au stick", ["pas:i:-255:255:5"], { n: [1, 8] }],
  ["Canaux", "/dmxChannel", "Un canal, avec fondu", ["canal:i:1:512:1", "valeur:i:0:255:255|0,64,128,192,255", "temps ms:i:0:3600000:1000|0,500,1000,2000,5000"]],
  ["Canaux", "/dmx/channel/{n}", "Un canal, immédiat, de 0 à 1", ["valeur:f:0:1:0.5|0,0.25,0.5,0.75,1"], { n: [1, 512] }],
  ["Pas (scaleOne)", "/dmxChannel/scaleOne/{n}", "Ajoute un pas à un canal", ["pas:i:-255:255:5"], { n: [1, 512] }],
  ["Pas (scaleOne)", "/subMaster/{n}/scaleOne", "Ajoute un pas à un submaster", ["pas:i:-255:255:5"], { n: [1, 64] }],
  ["Pas (scaleOne)", "/subMaster/time/scaleOne", "Fader Time, par pas de 0,1 s", ["pas:i:-255:255:1"]],
];
const MP3 = [
  ["Lecture", "/playFILE", "Lit le fichier n (ordre de copie sur la carte)", ["fichier:i:1:2999:1"]],
  ["Lecture", "/playFOLDER", "Lit un dossier en boucle", ["dossier:i:1:99:1"]],
  ["Lecture", "/playMP3", "Lance ou reprend la lecture", []],
  ["Lecture", "/pauseMP3", "Pause", []],
  ["Lecture", "/stopMP3", "Arrêt", []],
  ["Lecture", "/nextMP3", "Piste suivante", []],
  ["Lecture", "/prevMP3", "Piste précédente", []],
  ["Volume", "/volumeMP3", "Volume 0 à 30, ou plus / moins", ["volume:i:0:30:25|10,15,20,25,30,plus,moins"]],
];
const MOT = (adr, desc, params, cat) => [
  [cat, adr, desc + " (les deux moteurs)", params],
  [cat, adr + "/{n}", desc + " (un moteur)", params, { n: [1, 2] }],
];
const TYPES = {
  BOITADMX: { nom: "BOITADMX", coul: "#1f56c8", cmds: [...DMX, ...RESEAU(false)] },
  BOITADMXMP3: { nom: "BOITADMX + MP3", coul: "#7a3fc4", mp3: 1, cmds: [...DMX, ...MP3, ...RESEAU(false)] },
  BOITAMP3: { nom: "BOITAMP3", coul: "#c46a12", mp3: 1, cmds: [...MP3, ...RESEAU(false)] },
  PIXLED: { nom: "PIXLED", coul: "#0d8577", cmds: [
    ...MEMOIRES,
    ["Couleur", "/ALUM", "Couleur sur une plage de pixels, avec fondu", ["pixel min:i:0:511:0", "pixel max:i:0:511:511", "temps ms:i:0:3600000:1000|0,500,1000,2000", "R:i:0:255:255", "V:i:0:255:0", "B:i:0:255:0"]],
    ["Couleur", "/DIMMER", "Luminosité générale", ["valeur:i:0:255:255|0,64,128,192,255"]],
    ["Couleur", "/brightness", "Augmente ou diminue la luminosité", ["pas:i:-255:255:10"]],
    ["Programmes", "/PROGRAM", "Programme (0 éteint, -1 balayage, -2 aléatoire, 1 à 15)", ["programme:i:-2:15:1|0,1,2,3,4,5,-1,-2,+,-"]],
    ["Programmes", "/SETPROGRAM/color", "Couleurs des programmes -1 et -2", ["R up:i:0:255:255", "V up:i:0:255:255", "B up:i:0:255:255", "?R down:i:0:255:0", "?V down:i:0:255:0", "?B down:i:0:255:0"]],
    ["Programmes", "/SETPROGRAM/speed", "Temps des programmes -1 et -2", ["montée ms:i:0:3600000:500", "?descente ms:i:0:3600000:500", "?cycle ms:i:0:3600000:200", "?pas pixel:i:-511:511:1"]],
    ["Pixel par pixel", "/PIX", "Une couleur par pixel : nombre, temps, puis pixel R V B…", ["nombre:i:1:512:1", "temps ms:i:0:3600000:0", "pixel:i:0:511:0", "R:i:0:255:255", "V:i:0:255:0", "B:i:0:255:0", "*suite:i"]],
    ["Pixel par pixel", "/FADE_SERIE", "Même couleur sur une liste : nombre, pixels…, temps, R V B", ["nombre:i:0:512:1", "pixel:i:0:511:0", "temps ms:i:0:3600000:1000", "R:i:0:255:255", "V:i:0:255:0", "*suite:i"], { def: "1 0 1000 255 0 0" }],
    ["Réglages", "/NUMPIXEL", "Nombre de pixels (enregistré)", ["pixels:i:1:512:60"]],
    ["Réglages", "/COLORORDER", "Ordre des couleurs (enregistré)", ["ordre:s|RGB,BRG,RBG"]],
    ["Réglages", "/dmx/patch", "Adresse DMX de départ (enregistrée)", ["?adresse:i:1:510:1"]],
    ["Réglages", "/led", "LED de la carte", ["état:i:0:1:1|0,1"]],
    ...RESEAU(true)] },
  STEPPER: { nom: "STEPPER (A4988)", coul: "#b3261e", cmds: [
    ...MEMOIRES,
    ...MOT("/moveto", "Va à une position, ou plus / moins", ["position:i:-2147483647:2147483647:0|plus,moins,0"], "Mouvement"),
    ...MOT("/stop", "Arrêt avec décélération", [], "Mouvement"),
    ...MOT("/home", "Recherche de la butée (si câblée)", [], "Mouvement"),
    ...MOT("/setzero", "La position actuelle devient 0", [], "Mouvement"),
    ...MOT("/speed", "Vitesse max (pas/s)", ["vitesse:i:0:30000:500"], "Vitesse"),
    ...MOT("/acc", "Accélération (pas/s²)", ["accélération:i:1:30000:100"], "Vitesse"),
    ...MOT("/speedacc", "Vitesse et accélération", ["vitesse:i:0:30000:500", "accélération:i:1:30000:100"], "Vitesse"),
    ...MOT("/setDelta", "Valeur du pas plus / moins", ["pas:i:-1000000:1000000:100"], "Vitesse"),
    ["Réglages", "/resolution", "Micro-pas (0 = entier … 4 = 1/16)", ["résolution:i:0:4:2|0,1,2,3,4"]],
    ...MOT("/position", "Demande la position", [], "Réglages"),
    ...RESEAU(true)] },
  VIBROSC: { nom: "VIBROSC", coul: "#8a5a00", cmds: [
    ["Vibration", "/vibro", "Intensité", ["intensité %:i:0:100:100|0,25,50,75,100"]],
    ["Vibration", "/vibro/on", "Marche", ["?intensité %:i:0:100:100|25,50,75,100"]],
    ["Vibration", "/vibro/off", "Arrêt", []],
    ["Vibration", "/vibro/stop", "Arrêt", []],
    ["Vibration", "/vibro/pulse", "Impulsion", ["intensité %:i:0:100:100|50,75,100", "durée ms:i:1:3600000:200|100,200,500,1000"]],
    ["Vibration", "/vibro/fade", "Fondu", ["intensité %:i:0:100:100|0,50,100", "durée ms:i:0:3600000:1000|500,1000,2000"]],
    ["Réglages", "/vibro/query", "Demande l'état", []],
    ...RESEAU(false)] },
  BOITACLIK: { nom: "BOITACLIK", coul: "#4a6a7a", cmds: [...MEMOIRES, ...RESEAU(true)] },
  FS8: { nom: "FS8", coul: "#2f7d32", cmds: [...MEMOIRES, ...RESEAU(true)] },
  SONAR: { nom: "SONAR", coul: "#5b4fa0", cmds: [
    ["Mesure", "/time_loop", "Pause entre deux mesures", ["temps ms:i:0:60000:50"]],
    ["Réseau", "/IPCIBLE", "IP de destination des mesures", ["a:i:0:255:192", "b:i:0:255:168", "c:i:0:255:1", "d:i:0:255:20"]],
    ["Réglages", "/led", "LED de la carte", ["état:i:0:1:1|0,1"]],
    ["Réseau", "/helloworld", "L'appareil se ré-annonce", []],
    ["Réseau", "/POOL_REQUEST", "Demande sa configuration réseau", ["demande:i:1:1:1"]]] },
  SNIFFER: { nom: "SNIFFER (un autre)", coul: "#9a3b6a", cmds: [
    ["Séquences", "/memory/recall", "Lance une séquence", ["séquence:m"]],
    ["Séquences", "/memory/recall/{nom}", "Lance une séquence (nom dans l'adresse)", [], { cache: 1 }],
    ["Séquences", "/scan", "Relance le scan", []],
    ["Réglages", "/autostart", "Séquence autostart au démarrage", ["état:i:0:1:1|0,1"]],
    ...RESEAU(false)] },
  AUTRE: { nom: "Autre (OSC libre)", coul: "#5d6670", libre: 1, cmds: [] },
  LOCAL: { nom: "localhost (ce Sniffer)", coul: "#1b2026", interne: 1, cmds: [
    ["Séquences", "/memory/recall", "Enchaîne une autre séquence (termine celle-ci)", ["séquence:q"]],
    ["Séquences", "/scan", "Relance le scan des périphériques", []]] },
};
/* Masqué tant que l'utilisateur ne l'a pas coché */
const CAT_MASQUEES = ["Substicks", "Pas (scaleOne)", "Enregistrement", "Réglages", "Réseau", "Pixel par pixel"];
for (const k in TYPES) TYPES[k].cmds = TYPES[k].cmds.map(([cat, adr, desc, params, o = {}]) => {
  const ps = params.map(p => {
    let [tete, vals] = p.split("|"); let [n, t, min, max, def] = tete.split(":");
    const opt = n[0] === "?", rep = n[0] === "*"; if (opt || rep) n = n.slice(1);
    return { n, t, opt, rep, min: min === undefined ? null : +min, max: max === undefined ? null : +max, def: def ?? (vals ? vals.split(",")[0] : ""), vals: vals ? vals.split(",") : [] };
  });
  const re = new RegExp("^" + adr.replace(/[.*+?^$()|[\]\\]/g, "\\$&").replace("{n}", "(\\d+)").replace("{nom}", "([^/\\s]+)") + "$");
  return { cat, adr, desc, ps, re, ren: new RegExp(re.source, "i"), n: o.n, cache: o.cache, def: o.def };
});
