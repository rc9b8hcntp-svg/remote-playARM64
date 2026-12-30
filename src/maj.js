// Mise à jour de Salon Distant depuis les releases GitHub.
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');

const DEPOT = 'rc9b8hcntp-svg/remote-playARM64';
const API = `https://api.github.com/repos/${DEPOT}/releases/latest`;
const PREFIXE = `https://github.com/${DEPOT}/releases/download/`;

// Vrai si « a » (ex. v1.3.0) est plus récente que « b ».
function plusRecente(a, b) {
  const [x, y] = [a, b].map((v) => String(v).replace(/^v/, '').split('.').map(Number));
  for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0);
  return false;
}

// Renvoie l'installeur de la dernière version s'il est plus récent, sinon null.
async function chercherMaj(fetch, actuelle) {
  const r = await fetch(API, { headers: { Accept: 'application/vnd.github+json' } });
  if (!r.ok) throw new Error(`GitHub a répondu ${r.status}`);
  const release = await r.json();
  if (!plusRecente(release.tag_name, actuelle)) return null;
  const f = (release.assets || []).find((a) => /Setup.*arm64\.exe$/i.test(a.name));
  if (!f || !f.browser_download_url.startsWith(PREFIXE) || !f.digest?.startsWith('sha256:')) {
    throw new Error('installeur introuvable ou non vérifiable');
  }
  return { version: release.tag_name.replace(/^v/, ''), url: f.browser_download_url, taille: f.size, empreinte: f.digest.slice(7) };
}

async function telecharger(fetch, maj, dossier, progres) {
  const r = await fetch(maj.url);
  if (!r.ok) throw new Error(`téléchargement refusé (${r.status})`);
  const fichier = path.join(dossier, 'Salon-Distant-maj.exe');
  const somme = crypto.createHash('sha256');
  const sortie = await fs.promises.open(fichier, 'w');
  let recu = 0;
  try {
    for await (const morceau of r.body) {
      somme.update(morceau);
      await sortie.write(morceau);
      recu += morceau.length;
      progres(Math.min(100, Math.floor((recu / maj.taille) * 100)));
    }
  } finally { await sortie.close(); }
  if (recu !== maj.taille || somme.digest('hex') !== maj.empreinte) {
    fs.rmSync(fichier, { force: true });
    throw new Error('fichier téléchargé incorrect');
  }
  return fichier;
}

module.exports = { plusRecente, chercherMaj, telecharger };
