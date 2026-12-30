const { contextBridge, ipcRenderer } = require('electron');

const ecoute = (canal) => (fn) => ipcRenderer.on(canal, (_e, valeur) => fn(valeur));
contextBridge.exposeInMainWorld('partie', {
  video: ecoute('video'),
  audio: ecoute('audio'),
  info: ecoute('info'),
  manette: (etat) => ipcRenderer.send('manette', etat),
  imageCle: () => ipcRenderer.send('image-cle'),
  quitter: () => ipcRenderer.send('quitter'),
});
