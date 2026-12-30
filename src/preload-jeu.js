const { contextBridge, ipcRenderer } = require('electron');

const ecoute = (canal) => (fn) => ipcRenderer.on(canal, (_e, valeur) => fn(valeur));
contextBridge.exposeInMainWorld('partie', {
  video: ecoute('video'),
  audio: ecoute('audio'),
  info: ecoute('info'),
  options: ecoute('options'),
  vibration: ecoute('vibration'),
  gachettes: ecoute('gachettes'),
  demandeCode: ecoute('demande-code'),
  code: (code) => ipcRenderer.send('code', code),
  micro: (actif) => ipcRenderer.send('micro', actif),
  trameMicro: (trame) => ipcRenderer.send('trame-micro', trame),
  manette: (etat) => ipcRenderer.send('manette', etat),
  imageCle: () => ipcRenderer.send('image-cle'),
  quitter: () => ipcRenderer.send('quitter'),
});
