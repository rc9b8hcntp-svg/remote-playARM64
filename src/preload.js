const { contextBridge, ipcRenderer } = require('electron');

const appel = (canal) => (donnees) => ipcRenderer.invoke(canal, donnees);
contextBridge.exposeInMainWorld('salon', {
  lire: appel('lire'),
  sauver: appel('sauver'),
  choisir: appel('choisir'),
  ouvrir: appel('ouvrir'),
  jouer: appel('jouer'),
});
