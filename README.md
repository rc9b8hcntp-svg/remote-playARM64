# Salon Distant

Lecture à distance PS4 / PS5 sur Windows ARM64. Projet non officiel, sans lien avec Sony.

**Version bêta, essayée sur une vraie console : tout fonctionne.**

Site : <https://rc9b8hcntp-svg.github.io/remote-playARM64/>

## Installation
Télécharge l'installeur ou la version portable depuis la [dernière release](../../releases/latest).
Les fichiers ne sont pas signés : Windows peut afficher un avertissement.

## Utilisation
1. **Ajoute la console** : « Rechercher sur le réseau », ou « Ajouter une console » avec son adresse IP.
2. **Associer** (une seule fois) : ton Account ID PSN (en base64) et le code à 8 chiffres affiché par la console.
   - PS5 : Réglages > Système > Lecture à distance > Associer un appareil.
   - PS4 : Réglages > Réglages de lecture à distance > Ajouter un appareil.
3. **JOUER** : la console est réveillée si elle est en mode repos, puis le jeu s'affiche.

La carte de chaque console indique son état (allumée, en veille, injoignable) et ses réglages : vidéo, micro,
plein écran. Ils se changent avec **Modifier**.

Dans l'appli, la manette fonctionne aussi : croix ou stick pour se déplacer, A pour valider, B pour revenir.

## Fonctions
- Vidéo 720p à 60 images par seconde, son stéréo.
- **H.265 / HDR** (PS5) : à choisir dans la fiche de la console (« Vidéo »). Si le PC ne décode pas le H.265, la
  partie continue en H.264. Le HDR demande un écran HDR avec le HDR activé dans Windows.
- **Vibrations** : DualSense, DualShock 4 et manettes compatibles. Les vibrations haptiques de la PS5 sont converties
  en vibrations classiques.
- **Gâchettes adaptatives** : DualSense.
- **Pavé tactile au doigt** : DualSense et DualShock 4, deux doigts.
- **Micro** : à activer dans la fiche de la console ; bouton micro de la DualSense ou touche M.
- **Code de connexion utilisateur** : demandé à l'écran si ton compte sur la console en a un.

## Clavier
| Touche | Action |
| --- | --- |
| Z Q S D | stick gauche |
| I J K L | stick droit |
| Flèches | croix directionnelle |
| Entrée / Retour arrière | ✕ / ○ |
| C / V | □ / △ |
| A / E | L1 / R1 |
| 1 / 3 | L2 / R2 |
| O / P | options / partage |
| T / Origine | pavé tactile / PS |
| M | couper ou rouvrir le micro |
| Échap | quitter la partie |
| F11 | plein écran |

## Jouer loin de chez soi
Chez toi : associe la console, vérifie que **JOUER** marche, puis active en mode repos la connexion à Internet et
l'allumage par le réseau.

Sur la box : donne une adresse IP locale fixe à la console et redirige vers elle ces ports.

| Console | TCP | UDP |
| --- | --- | --- |
| PS5 | 9295 | 9295, 9296, 9302 |
| PS4 | 9295 | 9295, 9296, 987 |

Il faut une IPv4 publique non partagée (chez certains opérateurs, c'est une option à demander). L'appli remplit seule
**Adresse à distance** avec cette IP (demandée à api.ipify.org) après une association ou une partie jouée chez toi.
Une adresse saisie à la main n'est pas remplacée. L'appli essaie d'abord la maison, puis cette adresse, avec un débit
réduit de 10 à 5 Mbit/s.

Ouvrir ces ports rend la console visible depuis Internet. Un VPN vers chez toi (Tailscale, WireGuard) évite cela :
aucune redirection n'est nécessaire.

## Développement
`npm ci`, puis `npm start`, `npm test` ou `npm run build`.

Pour publier : onglet **Actions** > **Construire et publier Salon Distant** > **Run workflow**, puis saisir le numéro
de version. La release est créée automatiquement.

| Dossier | Contenu |
| --- | --- |
| `src/` | l'application Electron |
| `src/natif/` | le protocole de lecture à distance |
| `test/` | les tests |
| `site/` | le site, publié à chaque changement sur `main` |

### chiaki-ng
L'ancien mode avec [chiaki-ng](https://github.com/chiaki-ng/chiaki-ng) (installation et lancement depuis l'appli) est
désactivé. Pour le réactiver, mets `CHIAKI_ACTIF` à `true` dans `src/main.js`.

## Licence
AGPL-3.0 (fichier `LICENSE`) : le dossier `src/natif` est porté de chiaki-ng. La police Bricolage Grotesque est sous
licence OFL (`src/polices/LICENSE`).
