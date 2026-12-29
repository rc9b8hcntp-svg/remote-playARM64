// Logique sans interface : validation, arguments de chiaki-ng, recherche de l'exécutable.
const path = require('path');
const fs = require('fs');

function validerConfig({ nom, ip }) {
  if (!nom || !ip) return "Remplis le nom et l'adresse IP de la console.";
  if (nom.startsWith('-')) return 'Le nom ne peut pas commencer par un tiret.';
  if (!/^[A-Za-z0-9.:][A-Za-z0-9.:-]*$/.test(ip)) return "L'adresse IP contient un caractère non autorisé.";
  return null;
}

function construireArguments({ nom, ip, plein }) {
  return [...(plein ? ['--fullscreen'] : []), 'stream', nom, ip];
}

function trouverChiaki(env, existe = fs.existsSync) {
  const essais = [
    env.ProgramFiles && path.join(env.ProgramFiles, 'chiaki-ng', 'chiaki-ng.exe'),
    env.LOCALAPPDATA && path.join(env.LOCALAPPDATA, 'Programs', 'chiaki-ng', 'chiaki-ng.exe'),
  ];
  return essais.find((p) => p && existe(p)) || '';
}

module.exports = { validerConfig, construireArguments, trouverChiaki };
