# sniffer-tool — Séquenceur SNIFFER

Appli web pour écrire les séquences du Sniffer hardwareOSC : https://sniffer-tool.lacon.dev
Le texte obtenu se colle dans la page Sequences du Sniffer. Firmware de référence : sniffer-v0b24.

- `index.html` : l'appli, en une seule page. Généré par `python3 build.py` (dans `sources/`), ne pas le modifier à la main.
- `sources/commandes.js` : messages OSC proposés pour chaque appareil.
- `sources/app.js` : première ligne utile, `API_URL` = adresse `/exec` du stockage en ligne (vide = désactivé).
- Les sons ne sont jamais envoyés : le projet en ligne ne contient que le nom du fichier.
- `sources/notice.html` : texte de la page Notice, à mettre à jour avec chaque changement visible.
- `sources/comptes.js` : accueil, connexion, projets en ligne et administration. Parle au service de comptes commun aux outils hardwareOSC (script Apps Script, non publié ici).
