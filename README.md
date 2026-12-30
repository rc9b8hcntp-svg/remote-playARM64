# Salon Distant

Lanceur pour [chiaki-ng](https://github.com/chiaki-ng/chiaki-ng), sur Windows ARM64.
Projet non officiel, sans lien avec Sony. Par défaut, le streaming est assuré par chiaki-ng.

## Fonctions
- Installe et met à jour chiaki-ng (version ARM64) en un clic.
- Plusieurs consoles PS4 / PS5, avec leur état (allumée, en veille, injoignable).
- Recherche des consoles sur le réseau.
- **JOUER** en un clic ; le lanceur revient à la fin de la partie.
- Clavier, souris et manette. F11 pour le plein écran.

## Mode sans chiaki-ng (bêta)
Vidéo H.264 720p, son stéréo, manette et clavier, sans installer chiaki-ng.
**Jamais encore essayé sur une vraie console.** En cas de souci, le bouton JOUER (chiaki-ng) reste disponible.

Cliquer sur **Associer (bêta)**, puis **Jouer sans chiaki-ng**. Échap quitte la partie, F11 bascule le plein écran.
Clavier : ZQSD (stick gauche), IJKL (stick droit), flèches (croix directionnelle), Entrée (✕), Retour arrière (○),
C (□), V (△), A / E (L1 / R1), 1 / 3 (L2 / R2), O (options), P (partage), T (pavé tactile), Origine (PS).

Pas encore géré : H.265 / HDR, vibrations, gâchettes adaptatives, micro, pavé tactile au doigt, code de connexion utilisateur.

## Licence
AGPL-3.0 (fichier `LICENSE`) : le dossier `src/natif` est porté de chiaki-ng.

## Utilisation
1. Télécharger l'installeur ou la version portable depuis la [dernière release](../../releases/latest)
   (fichiers non signés : Windows peut afficher un avertissement).
2. Cliquer sur **Installer chiaki-ng**, puis **Associer dans chiaki-ng** (une seule fois par console).
3. Ajouter la console (ou la rechercher sur le réseau), puis **JOUER**.

## Développement
`npm ci`, puis `npm start`, `npm test` ou `npm run build`.
Pour publier : onglet **Actions** > **Construire et publier Salon Distant** > **Run workflow**, puis saisir le numéro de version.
La release est créée automatiquement.
