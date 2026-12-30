const { contextBridge, ipcRenderer } = require('electron');

const appel = (canal) => (donnees) => ipcRenderer.invoke(canal, donnees);
const ecoute = (canal) => (fn) => ipcRenderer.on(canal, (_e, valeur) => fn(valeur));
const canaux = ['etat', 'enregistrer', 'supprimer', 'jouer', 'statut', 'chercher', 'ouvrir', 'installer', 'verifier', 'choisir', 'associer', 'natif', 'maj', 'maj-auto'];
contextBridge.exposeInMainWorld('salon', {
  ...Object.fromEntries(canaux.map((c) => [c, appel(c)])),
  fin: ecoute('fin'),
  progres: ecoute('progres'),
});
