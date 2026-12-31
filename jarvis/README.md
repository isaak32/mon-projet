# Jarvis

Poste de commande Mac aux couleurs d'Elave, dirigé avec les doigts devant la caméra.

## Installer ou mettre à jour

```bash
curl -fsSL https://raw.githubusercontent.com/isaak32/mon-projet/claude/brave-dijkstra-m6hp3z/jarvis/install.sh | bash
```

## Utiliser

- Lève la main ouverte devant la caméra une demi-seconde : Jarvis s'active. Vise une case, puis touche ton pouce avec ton index : un petit toucher suffit. Baisse la main pour le remettre en veille. Lever la main ramène aussi Jarvis devant les autres fenêtres. La souris marche aussi.
- Vise la boule et pince : toutes les applications du Mac s'affichent, les plus ouvertes en premier.
- « Jarvis, ouvre … » marche avec toutes les applications installées et les sites de `config.json`, même plusieurs à la fois (« ouvre Notes et Discord »). S'il n'est pas sûr du nom, il affiche les applications et le redemande.
- Dis une phrase avec « Jarvis » dedans : « Hey Jarvis, ouvre Spotify », « Jarvis, coupe le son », « Jarvis, lance un focus », « Jarvis, donne-moi mon bilan », ou n'importe quelle question. Tu peux enchaîner sans attendre : il ne répond pas « oui », il le fait. Si tu fais une pause après son nom, il écoute la suite quelques secondes, en silence. Sans son nom, il ne réagit pas. La voix et les doigts marchent en même temps.
- Jarvis parle seulement pour répondre à une question, lire ton bilan ou dire qu'il n'a pas réussi. Sa voix se choisit dans le menu « Jarvis », et l'écoute s'y coupe aussi.
- Les questions passent par Claude Code, avec ton compte Claude : il doit être installé et connecté sur le Mac. Les commandes marchent sans lui.
- Autour de la boule : les 24 heures de la journée, les séances de Tokyo, Londres et New York à l'heure locale (épaisses quand elles sont ouvertes, jours fériés non pris en compte), et en rose les moments travaillés.
- `Cmd+Maj+J` affiche ou masque Jarvis. Le menu « Jarvis » en haut de l'écran permet de changer d'écran ou de quitter.
- Il s'installe sur l'écran externe le plus haut et s'ouvre avec le Mac.
- Les cases, les sites et ce qui compte comme du travail sont dans `config.json`.
- Si une case ne s'ouvre pas, la raison est notée dans `~/Library/Application Support/Jarvis/erreurs.log`.

Les images de la caméra et le son du micro sont analysés sur le Mac, sans être enregistrés ni envoyés. Seuls le texte des questions posées à Jarvis et le nom des applications installées partent vers Claude, pour qu'il puisse ouvrir la bonne. Le temps par application reste sur le Mac, dans `~/Library/Application Support/Jarvis/activite`. Pour les navigateurs, seul le nom du site est gardé.

Le logo et le signe Elave appartiennent à Elave.

Reconnaissance vocale : NVIDIA Parakeet TDT 0.6b v3 (CC BY 4.0). Voix : Supertonic 3 (Supertone). Les deux tournent avec sherpa-onnx.
