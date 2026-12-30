// Affichage (WebCodecs), son, manette et clavier d'une partie.
const info = document.getElementById('info');
const ecran = document.getElementById('ecran');
const dessin = ecran.getContext('2d');
const video = document.getElementById('hdr');
const saisie = document.getElementById('saisie-code');

let format = 'h264'; // 'h264', 'h265' ou 'h265-hdr'
let sortieHdr = null; // écrit les images HDR dans <video>, qui conserve la plage dynamique

let decodeur = null;
let horloge = 0;

// Configurations H.265 : profil Main, ou Main 10 pour le HDR.
function configHevc(nom) {
  return {
    codec: nom === 'h265-hdr' ? 'hev1.2.4.L150.B0' : 'hev1.1.6.L150.B0',
    optimizeForLatency: true,
    ...(nom === 'h265-hdr' && { colorSpace: { primaries: 'bt2020', transfer: 'pq', matrix: 'bt2020-ncl', fullRange: false } }),
  };
}

// Appelé par le processus principal avant d'ouvrir la session.
window.codecPris = async (nom) => {
  try { return (await VideoDecoder.isConfigSupported(configHevc(nom))).supported; } catch { return false; }
};

// Lit les unités NAL d'un flux « Annex B ».
function analyser(o) {
  const hevc = format !== 'h264';
  let codec = hevc ? configHevc(format).codec : null;
  let cle = false;
  for (let i = 0; i + 3 < o.length; i++) {
    if (o[i] || o[i + 1] || o[i + 2] !== 1) continue;
    if (hevc) {
      const nal = (o[i + 3] >> 1) & 0x3f;
      if (nal >= 16 && nal <= 21) cle = true;
      if (nal < 32) break;
      i += 3;
      continue;
    }
    const type = o[i + 3] & 0x1f;
    if (type === 7) codec = `avc1.${[4, 5, 6].map((j) => o[i + j].toString(16).padStart(2, '0')).join('')}`;
    if (type === 5) cle = true;
    if (type === 1 || type === 5) break;
    i += 3;
  }
  return { codec, cle };
}

function afficher(image) {
  info.textContent = '';
  if (format === 'h265-hdr') {
    if (!sortieHdr) {
      const piste = new MediaStreamTrackGenerator({ kind: 'video' });
      sortieHdr = piste.writable.getWriter();
      video.srcObject = new MediaStream([piste]);
      video.hidden = false;
      ecran.hidden = true;
    }
    sortieHdr.write(image).catch(() => image.close());
    return;
  }
  if (ecran.width !== image.displayWidth || ecran.height !== image.displayHeight) {
    ecran.width = image.displayWidth;
    ecran.height = image.displayHeight;
  }
  dessin.drawImage(image, 0, 0);
  image.close();
}

function perdu() {
  if (decodeur && decodeur.state !== 'closed') decodeur.close();
  decodeur = null;
  window.partie.imageCle();
}

window.partie.video((octets) => {
  const { codec, cle } = analyser(octets);
  if (!decodeur) {
    if (!cle || !codec) return window.partie.imageCle();
    decodeur = new VideoDecoder({
      output: afficher,
      error: (e) => { info.textContent = `Vidéo : ${e.message}`; perdu(); },
    });
    decodeur.configure(format === 'h264' ? { codec, optimizeForLatency: true } : configHevc(format));
  }
  try {
    decodeur.decode(new EncodedVideoChunk({ type: cle ? 'key' : 'delta', timestamp: horloge++ * 16667, data: octets }));
  } catch { perdu(); }
});

const son = new AudioContext({ sampleRate: 48000, latencyHint: 'interactive' });
let prochain = 0;
let tempsSon = 0;
const decodeurSon = new AudioDecoder({
  output: (trame) => {
    const tampon = son.createBuffer(trame.numberOfChannels, trame.numberOfFrames, trame.sampleRate);
    for (let c = 0; c < trame.numberOfChannels; c++) trame.copyTo(tampon.getChannelData(c), { planeIndex: c, format: 'f32-planar' });
    trame.close();
    if (prochain < son.currentTime) prochain = son.currentTime + 0.03;
    if (prochain - son.currentTime > 0.2) return; // trop de retard : on saute
    const source = son.createBufferSource();
    source.buffer = tampon;
    source.connect(son.destination);
    source.start(prochain);
    prochain += tampon.duration;
  },
  error: (e) => { info.textContent = `Son : ${e.message}`; },
});
decodeurSon.configure({ codec: 'opus', sampleRate: 48000, numberOfChannels: 2 });
window.partie.audio((octets) => {
  if (decodeurSon.state === 'configured') {
    decodeurSon.decode(new EncodedAudioChunk({ type: 'key', timestamp: tempsSon++ * 10000, data: octets }));
  }
});

window.partie.info((texte) => { info.textContent = texte; });

// Ordre des boutons d'une manette « standard » ('l2' et 'r2' sont analogiques).
const MANETTE = ['croix', 'rond', 'carre', 'triangle', 'l1', 'r1', 'l2', 'r2', 'partage', 'options', 'l3', 'r3', 'haut', 'bas', 'gauche', 'droite', 'ps', 'pave'];
// Codes physiques : KeyW/A/S/D correspondent à ZQSD sur un clavier français.
const CLAVIER = {
  ArrowUp: 'haut', ArrowDown: 'bas', ArrowLeft: 'gauche', ArrowRight: 'droite',
  Enter: 'croix', Backspace: 'rond', KeyC: 'carre', KeyV: 'triangle', KeyQ: 'l1', KeyE: 'r1',
  Digit1: 'l2', Digit3: 'r2', KeyO: 'options', KeyP: 'partage', KeyT: 'pave', Home: 'ps',
};
const STICKS = { KeyA: [0, -1], KeyD: [0, 1], KeyW: [1, -1], KeyS: [1, 1], KeyJ: [2, -1], KeyL: [2, 1], KeyI: [3, -1], KeyK: [3, 1] };
const touches = new Set();
let dernier = '';

function envoyer() {
  // Manette PlayStation lue directement si possible, sinon par l'API Gamepad.
  const directe = peripheriques.etat;
  const boutons = { ...directe?.boutons };
  const sticks = directe ? [...directe.sticks] : [0, 0, 0, 0];
  const m = !directe && [...navigator.getGamepads()].find(Boolean);
  if (m) {
    MANETTE.forEach((nom, i) => { if (m.buttons[i]) boutons[nom] = Math.round(m.buttons[i].value * 255); });
    for (let i = 0; i < 4; i++) sticks[i] = Math.abs(m.axes[i] || 0) < 0.08 ? 0 : Math.round(m.axes[i] * 32767);
  }
  for (const code of touches) {
    if (CLAVIER[code]) boutons[CLAVIER[code]] = 255;
    if (STICKS[code]) sticks[STICKS[code][0]] = STICKS[code][1] * 32767;
  }
  const etat = { sticks, boutons, doigts: peripheriques.doigts };
  const texte = JSON.stringify(etat);
  if (texte !== dernier) { dernier = texte; window.partie.manette(etat); }
}

// Code de connexion de l'utilisateur, demandé par la console.
window.partie.demandeCode((incorrect) => {
  info.textContent = '';
  document.getElementById('erreur-code').textContent = incorrect ? 'Code incorrect, réessaie.' : '';
  saisie.reset();
  saisie.hidden = false;
  document.getElementById('code').focus();
});
saisie.addEventListener('submit', (e) => {
  e.preventDefault();
  window.partie.code(document.getElementById('code').value);
  saisie.hidden = true;
  info.textContent = 'Vérification du code…';
});
document.getElementById('abandon').addEventListener('click', () => window.partie.quitter());

addEventListener('keydown', (e) => {
  if (e.code === 'Escape') return window.partie.quitter();
  if (!saisie.hidden) return; // les touches vont au champ du code
  if (CLAVIER[e.code] || STICKS[e.code]) { e.preventDefault(); touches.add(e.code); envoyer(); }
});
addEventListener('keyup', (e) => { touches.delete(e.code); envoyer(); });
addEventListener('blur', () => { touches.clear(); envoyer(); });
peripheriques.surChangement = envoyer;
setInterval(envoyer, 8);
