# Jarvis

Poste de commande Mac aux couleurs d'Elave, dirigé avec les doigts devant la caméra.

## Installer ou mettre à jour

```bash
curl -fsSL https://raw.githubusercontent.com/isaak32/mon-projet/claude/brave-dijkstra-m6hp3z/jarvis/install.sh | bash
```

## Utiliser

- Lève la main ouverte devant la caméra une demi-seconde : Jarvis s'active. Vise une case, puis pince le pouce et l'index en tenant un court instant. Baisse la main pour le remettre en veille. Lever la main ramène aussi Jarvis devant les autres fenêtres. La souris marche aussi.
- Jarvis parle seulement quand tu demandes ton bilan.
- Autour de la boule : les 24 heures de la journée, les séances de Tokyo, Londres et New York à l'heure locale (épaisses quand elles sont ouvertes, jours fériés non pris en compte), et en rose les moments travaillés.
- `Cmd+Maj+J` affiche ou masque Jarvis. Le menu « Jarvis » en haut de l'écran permet de changer d'écran ou de quitter.
- Il s'installe sur l'écran externe le plus haut et s'ouvre avec le Mac.
- Les cases, les sites et ce qui compte comme du travail sont dans `config.json`.
- Si une case ne s'ouvre pas, la raison est notée dans `~/Library/Application Support/Jarvis/erreurs.log`.

Les images de la caméra ne sont ni enregistrées ni envoyées. Le temps par application reste sur le Mac, dans `~/Library/Application Support/Jarvis/activite`. Pour les navigateurs, seul le nom du site est gardé.

Le logo et le signe Elave appartiennent à Elave.
