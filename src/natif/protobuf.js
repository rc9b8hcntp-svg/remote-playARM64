// SPDX-License-Identifier: AGPL-3.0-only
// Le strict nécessaire de protobuf pour les messages de takion.proto.
function varint(n) {
  const r = [];
  do { r.push((n % 128) | (n > 127 ? 128 : 0)); n = Math.floor(n / 128); } while (n);
  return Buffer.from(r);
}

// champs : [[numéro, nombre | texte | Buffer | champs imbriqués]]
function encoder(champs) {
  return Buffer.concat(champs.flatMap(([n, v]) => {
    if (typeof v === 'number') return [varint(n * 8), varint(v)];
    const b = Array.isArray(v) ? encoder(v) : Buffer.from(v);
    return [varint(n * 8 + 2), varint(b.length), b];
  }));
}

// Rend { numéro: [valeurs] }.
function decoder(b) {
  const champs = {};
  let i = 0;
  const lire = () => {
    let n = 0;
    let f = 1;
    let o;
    do {
      if (i >= b.length) throw new Error('Message tronqué');
      o = b[i++];
      n += (o & 127) * f;
      f *= 128;
    } while (o & 128);
    return n;
  };
  while (i < b.length) {
    const cle = lire();
    const genre = cle % 8;
    let valeur;
    if (genre === 0) valeur = lire();
    else {
      const taille = genre === 2 ? lire() : genre === 5 ? 4 : genre === 1 ? 8 : -1;
      if (taille < 0 || i + taille > b.length) throw new Error('Message invalide');
      valeur = b.subarray(i, i += taille);
    }
    (champs[Math.floor(cle / 8)] ||= []).push(valeur);
  }
  return champs;
}

module.exports = { encoder, decoder };
