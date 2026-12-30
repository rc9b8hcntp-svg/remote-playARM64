// SPDX-License-Identifier: AGPL-3.0-only
// Chiffrement porté de chiaki-ng (gkcrypt.c, ecdh.c).
// Electron utilise BoringSSL, sans AES-CFB ni secp256k1 : les deux sont donc écrits ici.
const crypto = require('crypto');

function cfb(cle, iv, donnees, dechiffrer = false) {
  const ecb = crypto.createCipheriv('aes-128-ecb', cle, null).setAutoPadding(false);
  const sortie = Buffer.alloc(donnees.length);
  let registre = Buffer.from(iv);
  for (let i = 0; i < donnees.length; i += 16) {
    const flux = ecb.update(registre);
    const n = Math.min(16, donnees.length - i);
    for (let j = 0; j < n; j++) sortie[i + j] = donnees[i + j] ^ flux[j];
    if (n === 16) registre = Buffer.from((dechiffrer ? donnees : sortie).subarray(i, i + 16));
  }
  return sortie;
}

// Addition petit-boutiste sur 128 bits.
function ajouter(base, v) {
  const r = Buffer.from(base);
  for (let i = 0; i < 16 && v; i++) {
    const s = r[i] + (v % 256);
    r[i] = s & 0xff;
    v = Math.floor(v / 256) + (s >> 8);
  }
  return r;
}

function cleGmac(index, base, iv) {
  const h = crypto.createHash('sha256').update(base).update(ajouter(iv, index * 44910)).digest();
  for (let i = 0; i < 16; i++) h[i] ^= h[i + 16];
  return h.subarray(0, 16);
}

class GKCrypt {
  constructor(index, cleEchange, secret) {
    const h = crypto.createHmac('sha256', secret)
      .update(Buffer.from([1, index, 0])).update(cleEchange).update(Buffer.from([1, 0])).digest();
    this.cle = h.subarray(0, 16);
    this.iv = h.subarray(16);
    this.base = cleGmac(0, this.cle, this.iv);
    this.ecb = crypto.createCipheriv('aes-128-ecb', this.cle, null).setAutoPadding(false);
    this.cache = [0, this.base];
  }

  // position doit être un multiple de 16.
  flux(position, taille) {
    const blocs = Buffer.alloc(Math.ceil(taille / 16) * 16);
    let compteur = ajouter(this.iv, position / 16);
    for (let i = 0; i < blocs.length; i += 16) {
      compteur.copy(blocs, i);
      compteur = ajouter(compteur, 1);
    }
    return this.ecb.update(blocs);
  }

  // Chiffre ou déchiffre sur place.
  xor(position, donnees) {
    const avance = position % 16;
    const flux = this.flux(position - avance, avance + donnees.length);
    for (let i = 0; i < donnees.length; i++) donnees[i] ^= flux[avance + i];
    return donnees;
  }

  gmac(position, donnees) {
    const index = Math.floor((position > 0 ? position - 1 : 0) / 45000);
    if (this.cache[0] !== index) this.cache = [index, index ? cleGmac(index, this.base, this.iv) : this.base];
    const c = crypto.createCipheriv('aes-128-gcm', this.cache[1], ajouter(this.iv, Math.floor(position / 16)), { authTagLength: 4 });
    c.setAAD(donnees);
    c.final();
    return c.getAuthTag();
  }
}

// --- ECDH secp256k1 (clé éphémère, une par partie) ---
const P = 2n ** 256n - 2n ** 32n - 977n;
const N = 0xfffffffffffffffffffffffffffffffebaaedce6af48a03bbfd25e8cd0364141n;
const G = [0x79be667ef9dcbbac55a06295ce870b07029bfcdb2dce28d959f2815b16f81798n,
  0x483ada7726a3c4655da4fbfc0e1108a8fd17b448a68554199c47d08ffb10d4b8n];
const mod = (a) => { const r = a % P; return r < 0n ? r + P : r; };
function inverse(a) {
  let [r, s, x, y] = [mod(a), P, 1n, 0n];
  while (r) { const q = s / r; [r, s] = [s - q * r, r]; [x, y] = [y - q * x, x]; }
  return mod(y);
}
function additionner(a, b) {
  if (!a) return b;
  if (!b) return a;
  if (a[0] === b[0] && mod(a[1] + b[1]) === 0n) return null;
  const l = mod(a[0] === b[0] ? 3n * a[0] * a[0] * inverse(2n * a[1]) : (b[1] - a[1]) * inverse(b[0] - a[0]));
  const x = mod(l * l - a[0] - b[0]);
  return [x, mod(l * (a[0] - x) - a[1])];
}
function multiplier(k, point) {
  let r = null;
  for (let p = point; k; k >>= 1n, p = additionner(p, p)) if (k & 1n) r = additionner(r, p);
  return r;
}
const entier = (b) => BigInt('0x' + b.toString('hex'));
const octets = (n) => Buffer.from(n.toString(16).padStart(64, '0'), 'hex');

function ecdh(privee = crypto.randomBytes(32)) {
  const k = entier(privee) % N || 1n;
  const [x, y] = multiplier(k, G);
  return {
    publique: Buffer.concat([Buffer.from([4]), octets(x), octets(y)]),
    secret(distante) {
      if (distante.length !== 65 || distante[0] !== 4) throw new Error('Clé publique invalide');
      const px = entier(distante.subarray(1, 33));
      const py = entier(distante.subarray(33));
      if (mod(py * py - px * px * px - 7n) !== 0n) throw new Error('Clé publique invalide');
      return octets(multiplier(k, [px, py])[0]);
    },
  };
}

const signer = (cleEchange, donnees) => crypto.createHmac('sha256', cleEchange).update(donnees).digest();

module.exports = { cfb, GKCrypt, ecdh, signer };
