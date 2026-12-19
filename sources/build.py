# Assemble index.html (page autonome) à partir des sources
r=lambda f:open(f,encoding="utf8").read()
open("../index.html","w",encoding="utf8").write(f'''<!DOCTYPE html>
<html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Séquenceur SNIFFER — hardwareOSC</title>
<meta name="description" content="Écrire les séquences OSC du Sniffer hardwareOSC : périphériques, messages suggérés, calage sur un fichier audio.">
<style>
{r("style.css")}</style></head><body>
{r("corps.html").replace("<!--NOTICE-->", r("notice.html").rstrip())}<script>
{r("commandes.js")}
{r("app.js").replace("/* ===== Démarrage", r("comptes.js") + "/* ===== Démarrage")}</script></body></html>
''')
