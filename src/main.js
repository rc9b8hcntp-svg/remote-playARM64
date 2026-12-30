const { app, BrowserWindow, ipcMain, dialog, net, safeStorage } = require('electron');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const { spawn } = require('child_process');
const { validerConsole, normaliser, migrerConfig, construireArguments, trouverChiaki } = require('./lancement');
const { joindre, chercher, memeReseau } = require('./decouverte');
const { derniereVersion, installer, installationLocale } = require('./installation');
const { appairer } = require('./natif/appairage');
const { preparer } = require('./natif/partie');
const { chercherMaj, telecharger } = require('./maj');

const racine = () => app.getPath('userData');
const fichierConfig = () => path.join(racine(), 'config.json');
const fetchReseau = (url, options) => net.fetch(url, options);
// chiaki-ng est désactivé : remettre true pour retrouver l'installation et le lancement.
const CHIAKI_ACTIF = false;
let fenetre;
let enCours = false; // chiaki-ng est ouvert par le lanceur
let installationEnCours = false;
let partie = null; // partie native : { fenetre, flux }

function lireConfig() {
  try {
    return migrerConfig(JSON.parse(fs.readFileSync(fichierConfig(), 'utf8')));
  } catch { return migrerConfig(); }
}

function ecrireConfig(config) {
  fs.mkdirSync(racine(), { recursive: true });
  fs.writeFileSync(fichierConfig(), JSON.stringify(config, null, 2));
}

// Ordre : exécutable choisi à la main, version installée par le lanceur, installation Windows.
function etatChiaki() {
  const choisi = lireConfig().exe;
  if (choisi && fs.existsSync(choisi)) return { exe: choisi, version: '', origine: 'choisi' };
  const local = installationLocale(racine());
  if (local.exe) return { ...local, origine: 'lanceur' };
  const systeme = trouverChiaki(process.env);
  return { exe: systeme, version: '', origine: systeme ? 'systeme' : '' };
}

// La page ne reçoit jamais les clés, seulement « associée ou non ».
const etat = () => ({ consoles: lireConfig().consoles.map(({ cles, ...c }) => ({ ...c, associee: Boolean(cles) })), chiakiActif: CHIAKI_ACTIF, chiaki: etatChiaki(), version: app.getVersion(), majAuto: lireConfig().majAuto !== false });

function lancer(args, nom) {
  if (!CHIAKI_ACTIF) return 'chiaki-ng est désactivé.';
  const { exe } = etatChiaki();
  if (!exe) return "Installe d'abord chiaki-ng (onglet Réglages).";
  if (enCours) return 'chiaki-ng est déjà ouvert.';
  if (partie) return 'Une partie est déjà ouverte.';
  if (installationEnCours) return 'Attends la fin de l’installation.';
  return new Promise((resolve) => {
    const echec = (e) => { enCours = false; resolve(`Impossible de lancer chiaki-ng : ${e.message}`); };
    try {
      enCours = true;
      const enfant = spawn(exe, args, { cwd: path.dirname(exe), detached: true, stdio: 'ignore' });
      const debut = Date.now();
      enfant.once('error', echec);
      enfant.once('spawn', () => { enfant.unref(); if (nom) fenetre.minimize(); resolve(null); });
      enfant.once('exit', (code) => {
        enCours = false;
        if (fenetre.isDestroyed()) return;
        fenetre.restore();
        fenetre.focus();
        const rate = nom && code && Date.now() - debut < 8000;
        fenetre.webContents.send('fin', rate ? `chiaki-ng s'est fermé : vérifie que « ${nom} » est associée sous ce nom.` : '');
      });
    } catch (e) { echec(e); }
  });
}

ipcMain.handle('etat', () => etat());

ipcMain.handle('enregistrer', (_e, donnees) => {
  const console_ = normaliser({ ...donnees, cles: '' });
  const erreur = validerConsole(console_);
  if (erreur) return erreur;
  const config = lireConfig();
  const i = config.consoles.findIndex((c) => c.id === console_.id);
  if (i < 0) config.consoles.push({ ...console_, id: crypto.randomUUID() });
  else {
    const { cles, distante, distanteAuto } = config.consoles[i];
    const auto = distanteAuto && distante === console_.distante;
    config.consoles[i] = { ...console_, cles, ...(auto && { distanteAuto }) };
  }
  ecrireConfig(config);
  return null;
});

ipcMain.handle('supprimer', (_e, id) => {
  const config = lireConfig();
  config.consoles = config.consoles.filter((c) => c.id !== id);
  ecrireConfig(config);
});

ipcMain.handle('jouer', (_e, id) => {
  const console_ = lireConfig().consoles.find((c) => c.id === id);
  if (!console_) return 'Console introuvable.';
  return validerConsole(console_) || lancer(construireArguments(console_), console_.nom);
});

// Retient l'IP publique de la box pour jouer à distance. Seulement depuis le réseau de la console,
// et sans écraser une adresse saisie à la main.
async function retenirIpPublique(id) {
  const trouver = (config) => config.consoles.find((c) => c.id === id && (!c.distante || c.distanteAuto) && memeReseau(c.ip));
  if (!trouver(lireConfig())) return;
  try {
    const r = await net.fetch('https://api.ipify.org', { signal: AbortSignal.timeout(5000) });
    const ip = (await r.text()).trim();
    if (!r.ok || !/^(\d{1,3}\.){3}\d{1,3}$/.test(ip)) return;
    const config = lireConfig();
    const console_ = trouver(config);
    if (!console_) return;
    Object.assign(console_, { distante: ip, distanteAuto: true });
    ecrireConfig(config);
  } catch { /* pas d'Internet : on réessaiera à la prochaine partie */ }
}

ipcMain.handle('associer', async (_e, { id, compte, pin }) => {
  const config = lireConfig();
  const console_ = config.consoles.find((c) => c.id === id);
  if (!console_) return 'Console introuvable.';
  if (!safeStorage.isEncryptionAvailable()) return 'Windows ne permet pas de protéger les clés.';
  try {
    const { cle, cleRp } = await appairer(console_, String(pin).trim(), String(compte).trim());
    console_.cles = safeStorage.encryptString(JSON.stringify({ cle, cleRp })).toString('base64');
    ecrireConfig(config);
    await retenirIpPublique(id);
    return null;
  } catch (e) { return e.message; }
});

function finPartie(p, texte) {
  if (partie !== p) return;
  partie = null;
  p.code?.(null);
  p.flux?.arreter();
  if (!p.fenetre.isDestroyed()) p.fenetre.destroy();
  if (fenetre.isDestroyed()) return;
  fenetre.restore();
  fenetre.focus();
  fenetre.webContents.send('fin', texte || '');
}

// Partie sans chiaki-ng.
ipcMain.handle('natif', (_e, id) => {
  const console_ = lireConfig().consoles.find((c) => c.id === id);
  if (!console_?.cles) return 'Associe d’abord la console.';
  if (partie || enCours) return 'Une partie est déjà ouverte.';
  if (majEnCours) return 'Mise à jour en cours, patiente.';
  let cles;
  try { cles = JSON.parse(safeStorage.decryptString(Buffer.from(console_.cles, 'base64'))); }
  catch { return 'Clés illisibles : associe de nouveau la console.'; }

  const vue = new BrowserWindow({
    width: 1280, height: 720, useContentSize: true, fullscreen: console_.plein,
    autoHideMenuBar: true, backgroundColor: '#000000', title: console_.nom,
    webPreferences: { preload: path.join(__dirname, 'preload-jeu.js'), backgroundThrottling: false },
  });
  vue.removeMenu();
  pleinEcranF11(vue);
  const p = { fenetre: vue, flux: null, code: null };
  partie = p;
  autoriserManette(vue);
  const envoyer = (canal, valeur) => { if (!vue.isDestroyed()) vue.webContents.send(canal, valeur); };
  vue.on('closed', () => finPartie(p));
  vue.webContents.once('did-finish-load', async () => {
    try {
      // Ouvre la manette PlayStation (vibrations, gâchettes, pavé tactile) : demande un « geste ».
      vue.webContents.executeJavaScript('brancherManette()', true).catch(() => {});
      let codec = console_.codec || 'h264';
      if (codec !== 'h264' && !(await vue.webContents.executeJavaScript(`codecPris('${codec === 'h265-hdr' ? 'h265-hdr' : 'h265'}')`))) {
        codec = 'h264';
        dialog.showMessageBox(vue, { message: 'Ce PC ne décode pas le H.265 : la partie continue en H.264.' });
      }
      const demanderCode = (incorrect) => new Promise((resolve) => {
        if (partie !== p) return resolve(null);
        p.code = resolve;
        envoyer('demande-code', incorrect);
      });
      const flux = await preparer(console_, cles, (t) => envoyer('info', t), () => partie !== p,
        { codec, micro: Boolean(console_.micro), demanderCode });
      if (partie !== p) return flux.arreter();
      p.flux = flux;
      if (!flux.loin) retenirIpPublique(console_.id);
      envoyer('options', { codec, micro: Boolean(console_.micro) });
      flux.on('vibration', (v) => envoyer('vibration', v));
      flux.on('gachettes', (g) => envoyer('gachettes', g));
      flux.on('video', (image) => envoyer('video', image));
      flux.on('audio', (trame) => envoyer('audio', trame));
      flux.on('pret', () => {
        envoyer('info', 'En attente de la première image…');
        if (p.micro !== undefined) flux.micro(p.micro); // micro prêt avant la console
      });
      flux.on('fin', (raison) => finPartie(p, raison));
      envoyer('info', 'Démarrage du flux…');
      await flux.demarrer();
    } catch (e) { finPartie(p, `Partie impossible : ${e.message}`); }
  });
  vue.loadFile(path.join(__dirname, 'jeu.html'));
  return null;
});

// Messages acceptés de la seule fenêtre de jeu.
const deLaPartie = (e) => partie && !partie.fenetre.isDestroyed() && e.sender === partie.fenetre.webContents;
ipcMain.on('manette', (e, m) => {
  if (deLaPartie(e) && Array.isArray(m?.sticks) && m.boutons) partie.flux?.manette?.maj(m);
});
ipcMain.on('image-cle', (e) => { if (deLaPartie(e) && partie.flux?.manette) partie.flux.demanderImageCle(); });
ipcMain.on('code', (e, code) => {
  if (!deLaPartie(e) || !partie.code || !/^\d{4}$/.test(code)) return;
  const repondre = partie.code;
  partie.code = null;
  repondre(code);
});
ipcMain.on('micro', (e, actif) => {
  if (!deLaPartie(e)) return;
  partie.micro = Boolean(actif);
  partie.flux?.micro(partie.micro);
});
ipcMain.on('trame-micro', (e, trame) => { if (deLaPartie(e) && trame instanceof Uint8Array) partie.flux?.trameMicro(trame); });
ipcMain.on('quitter', (e) => { if (deLaPartie(e)) finPartie(partie); });

// WebHID : seules les manettes Sony sont ouvertes à la fenêtre de jeu.
function autoriserManette(vue) {
  const s = vue.webContents.session;
  s.setDevicePermissionHandler((d) => d.deviceType === 'hid' && d.device.vendorId === 0x054c);
  s.removeAllListeners('select-hid-device');
  s.on('select-hid-device', (e, details, choisir) => {
    e.preventDefault();
    choisir(details.deviceList.find((d) => d.vendorId === 0x054c)?.deviceId || '');
  });
}

function pleinEcranF11(f) {
  f.webContents.on('before-input-event', (e, touche) => {
    if (touche.type === 'keyDown' && touche.key === 'F11') {
      e.preventDefault();
      f.setFullScreen(!f.isFullScreen());
    }
  });
}

let majEnCours = false;
const prevenir = (texte) => { if (!fenetre.isDestroyed()) fenetre.webContents.send('fin', texte); };

// Cherche, télécharge et installe la nouvelle version sans rien demander ; l'appli redémarre.
async function mettreAJour() {
  if (majEnCours) return 'Mise à jour déjà en cours.';
  if (!app.isPackaged) return 'Mises à jour indisponibles en développement.';
  majEnCours = true;
  try {
    const maj = await chercherMaj(fetchReseau, app.getVersion());
    if (!maj) return 'Tu as la dernière version.';
    if (process.env.PORTABLE_EXECUTABLE_FILE) return `Version ${maj.version} disponible : la version portable ne se met pas à jour seule, utilise l'installeur.`;
    prevenir(`Téléchargement de la version ${maj.version}…`);
    const fichier = await telecharger(fetchReseau, maj, app.getPath('temp'), (p) => { if (!fenetre.isDestroyed()) fenetre.webContents.send('progres', p); });
    if (partie) return 'Mise à jour téléchargée : relance la recherche après ta partie.';
    await new Promise((resolve, reject) => {
      const enfant = spawn(fichier, ['--updated', '/S', '--force-run'], { detached: true, stdio: 'ignore' });
      enfant.once('error', reject);
      enfant.once('spawn', () => { enfant.unref(); resolve(); });
    });
    app.quit();
    return 'Installation…';
  } catch (e) {
    return `Mise à jour impossible : ${e.message}`;
  } finally { majEnCours = false; }
}

ipcMain.handle('maj', () => mettreAJour());
ipcMain.handle('maj-auto', (_e, actif) => ecrireConfig({ ...lireConfig(), majAuto: Boolean(actif) }));

ipcMain.handle('statut', async (_e, id) => {
  const console_ = lireConfig().consoles.find((c) => c.id === id);
  if (!console_) return 'inconnu';
  const { etat, loin } = await joindre(console_);
  return loin && etat !== 'injoignable' ? `${etat}-loin` : etat;
});

ipcMain.handle('chercher', () => chercher().catch(() => []));
ipcMain.handle('ouvrir', () => lancer([]));

ipcMain.handle('installer', async () => {
  if (!CHIAKI_ACTIF) return 'chiaki-ng est désactivé.';
  if (enCours) return "Ferme chiaki-ng avant de l'installer.";
  if (installationEnCours) return 'Installation déjà en cours.';
  installationEnCours = true;
  try {
    const version = await installer({ fetch: fetchReseau, racine: racine(), progres: (p) => fenetre.webContents.send('progres', p) });
    ecrireConfig({ ...lireConfig(), exe: '' });
    return `chiaki-ng ${version} installé.`;
  } catch (e) {
    return `Installation impossible : ${e.message}`;
  } finally { installationEnCours = false; }
});

ipcMain.handle('verifier', async () => {
  try {
    const { version } = await derniereVersion(fetchReseau);
    return version === etatChiaki().version ? `chiaki-ng ${version} est à jour.` : `Version disponible : ${version}. Clique sur « Installer / mettre à jour ».`;
  } catch (e) { return `Vérification impossible : ${e.message}`; }
});

// Le chemin de l'exécutable ne vient que de la boîte de dialogue, jamais de la page.
ipcMain.handle('choisir', async () => {
  const r = await dialog.showOpenDialog(fenetre, {
    title: 'Où est chiaki.exe ?',
    properties: ['openFile'],
    filters: [{ name: 'Programmes', extensions: ['exe'] }],
  });
  if (!r.canceled) ecrireConfig({ ...lireConfig(), exe: r.filePaths[0] });
});

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => { if (fenetre) { fenetre.restore(); fenetre.focus(); } });
  app.whenReady().then(() => {
    fenetre = new BrowserWindow({
      width: 1100, height: 720, minWidth: 720, minHeight: 520,
      autoHideMenuBar: true, backgroundColor: '#10131a', title: 'Salon Distant',
      webPreferences: { preload: path.join(__dirname, 'preload.js') },
    });
    fenetre.removeMenu();
    pleinEcranF11(fenetre);
    fenetre.loadFile(path.join(__dirname, 'index.html'));
    fenetre.webContents.once('did-finish-load', async () => {
      if (!app.isPackaged || lireConfig().majAuto === false) return;
      const texte = await mettreAJour();
      if (texte !== 'Tu as la dernière version.') prevenir(texte);
    });
  });
  app.on('window-all-closed', () => app.quit());
}
