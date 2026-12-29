// Téléchargement et mise à jour de chiaki-ng (version portable Windows ARM64).
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const { execFile } = require('child_process');

const API = 'https://api.github.com/repos/chiaki-ng/chiaki-ng/releases/latest';
const PREFIXE = 'https://github.com/chiaki-ng/chiaki-ng/releases/download/';

function choisirArchive(release) {
  const fichier = (release.assets || []).find((a) => /win_arm64.*portable.*\.zip$/i.test(a.name));
  if (!fichier || !fichier.browser_download_url.startsWith(PREFIXE)) return null;
  return { version: release.tag_name, url: fichier.browser_download_url, taille: fichier.size, empreinte: fichier.digest || '' };
}

async function derniereVersion(fetch) {
  const r = await fetch(API, { headers: { Accept: 'application/vnd.github+json' } });
  if (!r.ok) throw new Error(`GitHub a répondu ${r.status}`);
  const archive = choisirArchive(await r.json());
  if (!archive) throw new Error('aucune version Windows ARM64 dans la dernière publication');
  return archive;
}

function trouverDansDossier(dossier) {
  const candidats = [dossier, ...fs.readdirSync(dossier).map((n) => path.join(dossier, n))];
  return candidats.map((d) => path.join(d, 'chiaki.exe')).find((p) => fs.existsSync(p)) || '';
}

const extraire = (zip, dossier) => new Promise((resolve, reject) => {
  // tar.exe est fourni avec Windows et sait lire les archives zip.
  const tar = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tar.exe');
  execFile(tar, ['-xf', zip, '-C', dossier], { windowsHide: true }, (e) => (e ? reject(e) : resolve()));
});

async function installer({ fetch, racine, progres }) {
  const archive = await derniereVersion(fetch);
  const cible = path.join(racine, 'chiaki-ng');
  const neuf = `${cible}.nouveau`;
  const zip = `${cible}.zip`;
  fs.rmSync(neuf, { recursive: true, force: true });
  fs.mkdirSync(neuf, { recursive: true });
  try {
    const r = await fetch(archive.url);
    if (!r.ok) throw new Error(`téléchargement refusé (${r.status})`);
    const somme = crypto.createHash('sha256');
    const sortie = await fs.promises.open(zip, 'w');
    let recu = 0;
    let dernier = -1;
    try {
      for await (const morceau of r.body) {
        somme.update(morceau);
        await sortie.write(morceau);
        recu += morceau.length;
        const pourcent = Math.min(100, Math.floor((recu / archive.taille) * 100));
        if (pourcent !== dernier) { dernier = pourcent; progres(pourcent); }
      }
    } finally { await sortie.close(); }
    if (recu !== archive.taille) throw new Error('téléchargement incomplet');
    if (archive.empreinte.startsWith('sha256:') && archive.empreinte.slice(7) !== somme.digest('hex')) {
      throw new Error("l'empreinte du fichier ne correspond pas");
    }
    await extraire(zip, neuf);
    if (!trouverDansDossier(neuf)) throw new Error("chiaki.exe est absent de l'archive");
    fs.rmSync(cible, { recursive: true, force: true });
    fs.renameSync(neuf, cible);
    fs.writeFileSync(path.join(racine, 'chiaki-ng.version'), archive.version);
    return archive.version;
  } finally {
    fs.rmSync(zip, { force: true });
    fs.rmSync(neuf, { recursive: true, force: true });
  }
}

function installationLocale(racine) {
  const dossier = path.join(racine, 'chiaki-ng');
  if (!fs.existsSync(dossier)) return { exe: '', version: '' };
  let version = '';
  try { version = fs.readFileSync(path.join(racine, 'chiaki-ng.version'), 'utf8').trim(); } catch { /* version inconnue */ }
  return { exe: trouverDansDossier(dossier), version };
}

module.exports = { choisirArchive, derniereVersion, installer, installationLocale };
