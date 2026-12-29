# Salon Distant

Lanceur pour [chiaki-ng](https://github.com/chiaki-ng/chiaki-ng), sur Windows ARM64.
Projet non officiel, sans lien avec Sony. Le streaming est assuré par chiaki-ng.

## Fonctions
- Installe et met à jour chiaki-ng (version ARM64) en un clic.
- Plusieurs consoles PS4 / PS5, avec leur état (allumée, en veille, injoignable).
- Recherche des consoles sur le réseau.
- **JOUER** en un clic ; le lanceur revient à la fin de la partie.
- Clavier, souris et manette. F11 pour le plein écran.

## Utilisation
1. Télécharger l'installeur ou la version portable depuis la [dernière release](../../releases/latest)
   (fichiers non signés : Windows peut afficher un avertissement).
2. Cliquer sur **Installer chiaki-ng**, puis **Associer dans chiaki-ng** (une seule fois par console).
3. Ajouter la console (ou la rechercher sur le réseau), puis **JOUER**.

## Développement
`npm ci`, puis `npm start`, `npm test` ou `npm run build`.
Pour publier : onglet **Actions** > **Construire et publier Salon Distant** > **Run workflow**, puis saisir le numéro de version.
La release est créée automatiquement.
