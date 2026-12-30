// SPDX-License-Identifier: AGPL-3.0-only
// Assemblage des images et correction d'erreurs (frameprocessor.c, fec.c de chiaki-ng ;
// matrice de Cauchy et corps GF(256) comme jerasure).
const EXP = new Uint8Array(512);
const LOG = new Uint8Array(256);
for (let i = 0, x = 1; i < 255; i++) {
  EXP[i] = EXP[i + 255] = x;
  LOG[x] = i;
  x <<= 1;
  if (x & 256) x ^= 0x11d;
}
const mul = (a, b) => (a && b ? EXP[LOG[a] + LOG[b]] : 0);
const inv = (a) => EXP[255 - LOG[a]];

// cible ^= coefficient × source
function accumuler(cible, source, coefficient) {
  if (!coefficient) return;
  const l = LOG[coefficient];
  for (let i = 0; i < cible.length; i++) if (source[i]) cible[i] ^= EXP[l + LOG[source[i]]];
}

// unites : k unités source puis m unités de parité (undefined si perdue), toutes de même taille.
function reparer(unites, k, m, taille) {
  const perdues = [];
  for (let i = 0; i < k; i++) if (!unites[i]) perdues.push(i);
  const parites = [];
  for (let i = 0; i < m && parites.length < perdues.length; i++) if (unites[k + i]) parites.push(i);
  if (parites.length < perdues.length) return false;
  const coefficient = (i, j) => inv(i ^ (m + j));
  const seconds = parites.map((i) => {
    const r = Buffer.from(unites[k + i]);
    for (let j = 0; j < k; j++) if (unites[j]) accumuler(r, unites[j], coefficient(i, j));
    return r;
  });
  const a = parites.map((i) => perdues.map((j) => coefficient(i, j)));
  // Élimination de Gauss dans GF(256).
  for (let c = 0; c < perdues.length; c++) {
    const pivot = a.findIndex((ligne, i) => i >= c && ligne[c]);
    if (pivot < 0) return false;
    [a[c], a[pivot]] = [a[pivot], a[c]];
    [seconds[c], seconds[pivot]] = [seconds[pivot], seconds[c]];
    const f = inv(a[c][c]);
    a[c] = a[c].map((v) => mul(v, f));
    const n = Buffer.alloc(taille);
    accumuler(n, seconds[c], f);
    seconds[c] = n;
    for (let i = 0; i < a.length; i++) {
      const g = a[i][c];
      if (i === c || !g) continue;
      a[i] = a[i].map((v, j) => v ^ mul(g, a[c][j]));
      accumuler(seconds[i], seconds[c], g);
    }
  }
  perdues.forEach((j, i) => { unites[j] = seconds[i]; });
  return true;
}

const suivant = (a, b) => { const d = (a - b) & 0xffff; return d !== 0 && d < 0x8000; }; // a après b

class Assembleur {
  // surImage(Buffer), surPerte(première, dernière)
  constructor(surImage, surPerte) {
    Object.assign(this, { surImage, surPerte, image: null, complete: null, recus: 0, perdus: 0 });
  }

  ajouter(p) {
    if (this.image !== null && p.image !== this.image && !suivant(p.image, this.image)) return;
    if (p.image !== this.image) {
      this.compter();
      const k = p.total - p.fec;
      if (k < 1 || p.total > 512) return;
      let taille = p.donnees.length;
      if (p.unite < k && taille >= 2) taille += p.donnees.readUInt16BE(0);
      Object.assign(this, { image: p.image, k, m: p.fec, taille, unites: new Array(p.total), nombre: 0, finie: false });
    }
    if (p.unite >= this.unites.length || this.unites[p.unite] || p.donnees.length > this.taille) return;
    const unite = Buffer.alloc(this.taille);
    p.donnees.copy(unite);
    this.unites[p.unite] = unite;
    this.nombre++;
    if (!this.finie && this.nombre >= this.k) this.assembler();
  }

  compter() {
    if (this.image === null) return;
    this.recus += this.nombre;
    this.perdus += this.unites.length - this.nombre;
  }

  assembler() {
    this.finie = true;
    if (!reparer(this.unites, this.k, this.m, this.taille)) return;
    // Chaque unité commence par 2 octets : la taille du remplissage à la fin.
    const morceaux = this.unites.slice(0, this.k).map((u) => u.subarray(2, Math.max(2, u.length - u.readUInt16BE(0))));
    const attendue = this.complete === null ? this.image : (this.complete + 1) & 0xffff;
    if (this.image !== attendue) this.surPerte(attendue, (this.image - 1) & 0xffff);
    this.complete = this.image;
    this.surImage(Buffer.concat(morceaux));
  }
}

module.exports = { reparer, Assembleur };
