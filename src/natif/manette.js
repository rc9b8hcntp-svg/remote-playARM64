// SPDX-License-Identifier: AGPL-3.0-only
// Paquets manette, portés de chiaki-ng (feedback.c, feedbacksender.c).
const { T } = require('./takion');

const BOUTONS = {
  croix: [0x88], rond: [0x89], carre: [0x8a], triangle: [0x8b],
  haut: [0x80], bas: [0x81], gauche: [0x82], droite: [0x83], l1: [0x84], r1: [0x85],
  l3: [0x8f, 0xaf], r3: [0x90, 0xb0], options: [0x8c, 0xac], partage: [0x8d, 0xad], pave: [0x91, 0xb1], ps: [0x8e, 0xae],
};

// Appui ou relâchement d'un bouton ou d'une gâchette (valeur 0 à 255).
function evenement(nom, valeur) {
  if (nom === 'l2' || nom === 'r2') return Buffer.from([0x80, nom === 'l2' ? 0x86 : 0x87, valeur]);
  const [relache, appuye] = BOUTONS[nom];
  if (appuye) return Buffer.from([0x80, valeur ? appuye : relache]);
  return Buffer.from([0x80, relache, valeur]);
}

// Sticks (-32767..32767) ; capteurs de mouvement au repos.
function etatSticks([gx, gy, dx, dy], ps5) {
  const b = Buffer.alloc(ps5 ? 28 : 25);
  b[0] = 0xa0;
  [0, 0, 0].forEach((v, i) => b.writeUInt16LE(0x7fff, 1 + i * 2)); // gyroscope
  [0, 1, 0].forEach((v, i) => b.writeUInt16LE(Math.floor(0xffff * (v + 5) / 10), 7 + i * 2)); // accéléromètre
  // Quaternion identité compressé comme compress_quat : plus grande composante w.
  const zero = Math.floor(Math.SQRT1_2 * (0x1ff / (2 * Math.SQRT1_2)));
  b.writeUInt32LE((6 | (zero << 3) | (zero << 12) | (zero << 21)) >>> 0, 13);
  [gx, gy, dx, dy].forEach((v, i) => b.writeInt16BE(Math.max(-32767, Math.min(32767, Math.round(v) || 0)), 17 + i * 2));
  if (ps5) b[27] = 1;
  return b;
}

class Manette {
  constructor(takion, ps5) {
    Object.assign(this, { takion, ps5, sequenceEtat: 0, sequenceHistorique: 0, historique: [], boutons: {}, sticks: [0, 0, 0, 0] });
    this.minuteur = setInterval(() => this.envoyerSticks(), 200);
  }

  envoyerSticks() {
    this.takion.retour(T.ETAT, this.sequenceEtat++, 0, etatSticks(this.sticks, this.ps5));
  }

  // etat : { sticks: [4], boutons: { croix: 255, l2: 128, ... } }
  maj({ sticks, boutons }) {
    let change = false;
    for (const nom of [...Object.keys(BOUTONS), 'l2', 'r2']) {
      const gachette = nom === 'l2' || nom === 'r2';
      let v = Math.max(0, Math.min(255, Math.round(boutons[nom] || 0)));
      if (!gachette) v = v ? 255 : 0;
      if (v === (this.boutons[nom] || 0)) continue;
      this.boutons[nom] = v;
      this.historique.unshift(evenement(nom, v)); // le plus récent d'abord
      change = true;
    }
    this.historique.length = Math.min(this.historique.length, 16);
    if (change) {
      this.takion.retour(T.HISTORIQUE, this.sequenceHistorique++, this.historique.length - 1, Buffer.concat(this.historique));
    }
    if (sticks.some((v, i) => Math.abs(v - this.sticks[i]) > 200 || (v === 0 && this.sticks[i] !== 0))) {
      this.sticks = sticks.slice(0, 4);
      this.envoyerSticks();
    }
  }

  fermer() { clearInterval(this.minuteur); }
}

module.exports = { Manette, evenement, etatSticks };
