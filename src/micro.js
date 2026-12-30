// Micro du PC ou de la manette, encodé en Opus (trames de 10 ms, 40 octets) pour la console.
(() => {
  const etatMicro = document.getElementById('etat-micro');
  let actif = false;
  let pret = false;

  function basculer(valeur = !actif) {
    if (!pret) return;
    actif = valeur;
    etatMicro.hidden = false;
    etatMicro.textContent = actif ? 'Micro activé (M)' : 'Micro coupé (M)';
    peripheriques.voyantMicro(!actif);
    window.partie.micro(actif);
  }

  async function demarrer() {
    const flux = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
    });
    let temps = 0;
    const encodeur = new AudioEncoder({
      output: (morceau) => {
        if (morceau.byteLength !== 40) return; // la console n'accepte que cette taille
        const trame = new Uint8Array(40);
        morceau.copyTo(trame);
        window.partie.trameMicro(trame);
      },
      error: (e) => { etatMicro.textContent = `Micro : ${e.message}`; },
    });
    encodeur.configure({
      codec: 'opus', sampleRate: 48000, numberOfChannels: 2, bitrate: 32000, bitrateMode: 'constant',
      opus: { frameDuration: 10000, application: 'lowdelay' },
    });
    // « son » (jeu.js) tourne à 48 kHz : le micro y est rééchantillonné si besoin.
    const source = son.createMediaStreamSource(flux);
    const lecteur = son.createScriptProcessor(512, 1, 1);
    let reste = new Float32Array(0);
    lecteur.onaudioprocess = (e) => {
      if (!actif) { reste = new Float32Array(0); return; }
      const entree = e.inputBuffer.getChannelData(0);
      const tout = new Float32Array(reste.length + entree.length);
      tout.set(reste);
      tout.set(entree, reste.length);
      let i = 0;
      for (; i + 480 <= tout.length; i += 480) {
        const stereo = new Float32Array(960);
        stereo.set(tout.subarray(i, i + 480));
        stereo.set(tout.subarray(i, i + 480), 480);
        const donnees = new AudioData({ format: 'f32-planar', sampleRate: 48000, numberOfFrames: 480, numberOfChannels: 2, timestamp: temps, data: stereo });
        temps += 10000;
        encodeur.encode(donnees);
        donnees.close();
      }
      reste = tout.slice(i);
    };
    source.connect(lecteur);
    lecteur.connect(son.destination); // sortie muette, nécessaire pour que le traitement tourne
    pret = true;
    basculer(true);
  }

  window.partie.options(({ codec, micro }) => {
    format = codec;
    if (micro) {
      demarrer().catch((e) => {
        etatMicro.hidden = false;
        etatMicro.textContent = `Micro indisponible : ${e.message}`;
      });
    }
  });
  addEventListener('keydown', (e) => { if (e.key.toLowerCase() === 'm' && !e.repeat) basculer(); });
  peripheriques.surBoutonMicro = () => basculer();
})();
