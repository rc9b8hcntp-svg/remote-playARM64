// Logique sans interface : validation, configuration, arguments de chiaki-ng, recherche de l'exécutable.
const path = require('path');
const fs = require('fs');

const ADRESSE = /^[A-Za-z0-9.:][A-Za-z0-9.:-]*$/;

function validerConsole({ nom, ip, distante }) {
  if (!nom || !ip) return "Remplis le nom et l'adresse IP de la console.";
  if (nom.startsWith('-')) return 'Le nom ne peut pas commencer par un tiret.';
  if (!ADRESSE.test(ip)) return "L'adresse IP contient un caractère non autorisé.";
  if (distante && !ADRESSE.test(distante)) return "L'adresse à distance contient un caractère non autorisé.";
  return null;
}

// Met au propre une console venant de la page ou du fichier de configuration.
const normaliser = ({ id, nom, ip, type, plein, cles, distante, distanteAuto, codec, micro, qualite }) => ({
  id: String(id || ''),
  nom: String(nom || '').trim(),
  ip: String(ip || '').trim(),
  type: type === 'ps4' ? 'ps4' : 'ps5',
  plein: Boolean(plein),
  ...(type !== 'ps4' && ['h265', 'h265-hdr'].includes(codec) && { codec }), // H.265 : PS5 seulement
  ...(micro && { micro: true }),
  ...(['720', '1080'].includes(qualite) && { qualite }),
  ...(String(distante || '').trim() && { distante: String(distante).trim() }),
  ...(distanteAuto && distante && { distanteAuto: true }), // remplie par l'appli
  ...(typeof cles === 'string' && cles && { cles }), // clés d'association (chiffrées)
});

// Accepte aussi l'ancien format de la version 1.0 (une seule console à la racine).
function migrerConfig(brut = {}) {
  let consoles = Array.isArray(brut.consoles) ? brut.consoles : [];
  if (!Array.isArray(brut.consoles) && brut.nom && brut.ip) {
    consoles = [{ id: '1', nom: brut.nom, ip: brut.ip, plein: brut.plein !== false }];
  }
  return { exe: typeof brut.exe === 'string' ? brut.exe : '', consoles: consoles.map(normaliser), ...(brut.majAuto === false && { majAuto: false }) };
}

// Les options doivent précéder « stream » : chiaki-ng lit tout ce qui suit comme des arguments.
function construireArguments({ nom, ip, plein }) {
  return ['--exit-app-on-stream-exit', ...(plein ? ['--fullscreen'] : []), 'stream', nom, ip];
}

// L'exécutable de chiaki-ng s'appelle chiaki.exe.
function trouverChiaki(env, existe = fs.existsSync) {
  const dossiers = [
    env.ProgramFiles && path.join(env.ProgramFiles, 'chiaki-ng'),
    env.LOCALAPPDATA && path.join(env.LOCALAPPDATA, 'Programs', 'chiaki-ng'),
  ].filter(Boolean);
  return dossiers.map((d) => path.join(d, 'chiaki.exe')).find((p) => existe(p)) || '';
}

module.exports = { validerConsole, normaliser, migrerConfig, construireArguments, trouverChiaki };
