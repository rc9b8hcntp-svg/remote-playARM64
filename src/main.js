const { app, BrowserWindow, ipcMain, dialog, net } = require('electron');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const { spawn } = require('child_process');
const { validerConsole, normaliser, migrerConfig, construireArguments, trouverChiaki } = require('./lancement');
const { etatConsole, chercher } = require('./decouverte');
const { derniereVersion, installer, installationLocale } = require('./installation');

const racine = () => app.getPath('userData');
const fichierConfig = () => path.join(racine(), 'config.json');
const fetchReseau = (url, options) => net.fetch(url, options);
let fenetre;
let enCours = false; // chiaki-ng est ouvert par le lanceur
let installationEnCours = false;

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

const etat = () => ({ consoles: lireConfig().consoles, chiaki: etatChiaki(), version: app.getVersion() });

function lancer(args, nom) {
  const { exe } = etatChiaki();
  if (!exe) return "Installe d'abord chiaki-ng (onglet Réglages).";
  if (enCours) return 'chiaki-ng est déjà ouvert.';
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
  const console_ = normaliser(donnees);
  const erreur = validerConsole(console_);
  if (erreur) return erreur;
  const config = lireConfig();
  const i = config.consoles.findIndex((c) => c.id === console_.id);
  if (i < 0) config.consoles.push({ ...console_, id: crypto.randomUUID() });
  else config.consoles[i] = console_;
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

ipcMain.handle('statut', (_e, id) => {
  const console_ = lireConfig().consoles.find((c) => c.id === id);
  return console_ ? etatConsole(console_) : 'inconnu';
});

ipcMain.handle('chercher', () => chercher().catch(() => []));
ipcMain.handle('ouvrir', () => lancer([]));

ipcMain.handle('installer', async () => {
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
    fenetre.webContents.on('before-input-event', (e, touche) => {
      if (touche.type === 'keyDown' && touche.key === 'F11') {
        e.preventDefault();
        fenetre.setFullScreen(!fenetre.isFullScreen());
      }
    });
    fenetre.loadFile(path.join(__dirname, 'index.html'));
  });
  app.on('window-all-closed', () => app.quit());
}
