const { app, BrowserWindow, ipcMain, dialog } = require('electron');
const path = require('path');
const fs = require('fs');
const { spawn } = require('child_process');
const { validerConfig, construireArguments, trouverChiaki } = require('./lancement');

const fichierConfig = () => path.join(app.getPath('userData'), 'config.json');
let fenetre;

function lireConfig() {
  let config = { exe: '', nom: '', ip: '', plein: true };
  try {
    config = { ...config, ...JSON.parse(fs.readFileSync(fichierConfig(), 'utf8')) };
  } catch { /* premier lancement ou fichier illisible : valeurs par défaut */ }
  if (!config.exe || !fs.existsSync(config.exe)) config.exe = trouverChiaki(process.env);
  return config;
}

function sauver(changements) {
  const config = { ...lireConfig(), ...changements };
  fs.mkdirSync(path.dirname(fichierConfig()), { recursive: true });
  fs.writeFileSync(fichierConfig(), JSON.stringify(config, null, 2));
  return config;
}

async function choisirExe() {
  const r = await dialog.showOpenDialog(fenetre, {
    title: 'Où est chiaki-ng.exe ?',
    properties: ['openFile'],
    filters: [{ name: 'Programmes', extensions: ['exe'] }],
  });
  return r.canceled ? lireConfig().exe : sauver({ exe: r.filePaths[0] }).exe;
}

async function lancer(args) {
  const exe = lireConfig().exe || await choisirExe();
  if (!exe) return 'chiaki-ng est introuvable.';
  return new Promise((resolve) => {
    const echec = (e) => resolve(`Impossible de lancer chiaki-ng : ${e.message}`);
    try {
      const enfant = spawn(exe, args, { cwd: path.dirname(exe), detached: true, stdio: 'ignore' });
      enfant.once('error', echec);
      enfant.once('spawn', () => { enfant.unref(); resolve(null); });
    } catch (e) { echec(e); }
  });
}

// Le chemin de l'exécutable ne vient que de la boîte de dialogue, jamais de la page.
const reglages = ({ nom, ip, plein }) => ({ nom: String(nom).trim(), ip: String(ip).trim(), plein: Boolean(plein) });

ipcMain.handle('lire', () => lireConfig());
ipcMain.handle('sauver', (_e, r) => { sauver(reglages(r)); });
ipcMain.handle('choisir', () => choisirExe());
ipcMain.handle('ouvrir', () => lancer([]));
ipcMain.handle('jouer', (_e, r) => {
  const config = sauver(reglages(r));
  return validerConfig(config) || lancer(construireArguments(config));
});

app.whenReady().then(() => {
  fenetre = new BrowserWindow({
    width: 440, height: 560, useContentSize: true, resizable: false, maximizable: false,
    autoHideMenuBar: true, backgroundColor: '#181a20', title: 'Salon Distant',
    webPreferences: { preload: path.join(__dirname, 'preload.js') },
  });
  fenetre.removeMenu();
  fenetre.loadFile(path.join(__dirname, 'index.html'));
});
app.on('window-all-closed', () => app.quit());
