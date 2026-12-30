# Salon Distant

Lecture à distance PS4 / PS5 sur Windows ARM64. Projet non officiel, sans lien avec Sony.

**Version bêta, jamais encore essayée sur une vraie console.** Vidéo H.264 720p, son stéréo, manette et clavier.

## Utilisation
1. Ajouter la console (ou la rechercher sur le réseau).
2. **Associer** (une seule fois) : Account ID PSN et code à 8 chiffres affiché par la console.
3. **JOUER**. Échap quitte la partie, F11 bascule le plein écran.

Clavier : ZQSD (stick gauche), IJKL (stick droit), flèches (croix directionnelle), Entrée (✕), Retour arrière (○),
C (□), V (△), A / E (L1 / R1), 1 / 3 (L2 / R2), O (options), P (partage), T (pavé tactile), Origine (PS).

Pas encore géré : H.265 / HDR, vibrations, gâchettes adaptatives, micro, pavé tactile au doigt, code de connexion utilisateur.

## chiaki-ng
Désactivé. Pour le réactiver (installation et lancement de [chiaki-ng](https://github.com/chiaki-ng/chiaki-ng)),
mettre `CHIAKI_ACTIF` à `true` dans `src/main.js`.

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
