# Salon Distant

Lecture à distance PS4 / PS5 sur Windows ARM64. Projet non officiel, sans lien avec Sony.

**Version bêta, jamais encore essayée sur une vraie console.** Vidéo 720p (H.264, ou H.265 / HDR sur PS5), son stéréo, manette et clavier.

Site : <https://rc9b8hcntp-svg.github.io/remote-playARM64/>

## Utilisation
1. Ajouter la console (ou la rechercher sur le réseau).
2. **Associer** (une seule fois) : Account ID PSN et code à 8 chiffres affiché par la console.
3. **JOUER**. Échap quitte la partie, F11 bascule le plein écran.

Clavier : ZQSD (stick gauche), IJKL (stick droit), flèches (croix directionnelle), Entrée (✕), Retour arrière (○),
C (□), V (△), A / E (L1 / R1), 1 / 3 (L2 / R2), O (options), P (partage), T (pavé tactile), Origine (PS).

Touche M : couper ou rouvrir le micro (s'il est activé dans la fiche de la console).

## Fonctions
- **H.265 / HDR** (PS5) : à choisir dans la fiche de la console (« Vidéo »). Si le PC ne décode pas le H.265, la
  partie continue en H.264. Le HDR demande un écran HDR avec le HDR activé dans Windows.
- **Vibrations** : DualSense, DualShock 4 et manettes compatibles. Les vibrations haptiques de la PS5 sont converties
  en vibrations classiques.
- **Gâchettes adaptatives** : DualSense.
- **Pavé tactile au doigt** : DualSense et DualShock 4, deux doigts.
- **Micro** : à activer dans la fiche de la console ; bouton micro de la DualSense ou touche M.
- **Code de connexion utilisateur** : demandé à l'écran si ton compte sur la console en a un.

## Jouer loin de chez soi
Chez toi : associe la console, vérifie que **JOUER** marche, puis mets la console en mode repos avec Internet et
l'allumage par le réseau activés.

Sur la box : donne une adresse IP locale fixe à la console et redirige vers elle **TCP 9295**, **UDP 9295**,
**UDP 9296** et **UDP 9302** (PS5) ou **UDP 987** (PS4). Il faut une IPv4 publique non partagée (chez certains
opérateurs, c'est une option à demander). L'appli remplit seule **Adresse à distance** avec cette IP (demandée à
api.ipify.org) après une association ou une partie jouée chez toi. Une adresse saisie à la main n'est pas remplacée.
L'appli essaie d'abord la maison, puis cette adresse, avec un débit réduit à 5 Mbit/s.

Ouvrir ces ports rend la console visible depuis Internet. Un VPN vers chez toi (Tailscale, WireGuard) évite cela :
aucune redirection n'est nécessaire.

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
