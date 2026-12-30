// SPDX-License-Identifier: AGPL-3.0-only
// Transport UDP « Takion », porté de chiaki-ng (takion.c).
const dgram = require('dgram');
const net = require('net');
const crypto = require('crypto');
const { EventEmitter } = require('events');

const PORT = 9296;
const A_RWND = 0x19000;
const T = { CONTROLE: 0, HISTORIQUE: 1, VIDEO: 2, AUDIO: 3, CONGESTION: 5, ETAT: 6 };
const M = { DATA: 0, INIT: 1, INIT_ACK: 2, DATA_ACK: 3, COOKIE: 0xa, COOKIE_ACK: 0xb };
// Positions [MAC, position de clé] dans les paquets chiffrés.
const POSITIONS = { [T.CONTROLE]: [5, 9], [T.CONGESTION]: [7, 0xb] };

function lireAv(b, v12) {
  if (b.length < 0x15) return null;
  const video = (b[0] & 0xf) === T.VIDEO;
  const av = b.subarray(1);
  const d = av.readUInt32BE(4);
  const paquet = {
    video,
    paquet: av.readUInt16BE(0),
    image: av.readUInt16BE(2),
    unite: video ? (d >>> 21) & 0x7ff : d >>> 24,
    total: (video ? (d >>> 10) & 0x7ff : (d >>> 16) & 0xff) + 1,
    fec: video ? d & 0x3ff : d & 0xffff,
    codec: av[8],
    positionBasse: av.readUInt32BE(0xd),
    flux: video ? av[0x13] >> 5 : 0,
  };
  let debut = video ? 0x14 : 0x12;
  if (b[0] & 0x10) debut += 3;
  paquet.haptique = v12 && !video && av[debut] === 2;
  if (v12 && !video) debut += 1;
  paquet.donnees = av.subarray(debut);
  return paquet;
}

class Takion extends EventEmitter {
  constructor(ip, version) {
    super();
    this.ip = ip;
    this.version = version; // 12 : PS5, 9 : PS4
    this.local = null; // GKCrypt d'envoi
    this.distant = null; // GKCrypt de réception
    this.position = 0;
    this.positionRecue = 0;
    this.etiquette = crypto.randomBytes(4).readUInt32BE(0);
    this.etiquetteConsole = 0;
    this.sequence = this.etiquette;
    this.attente = new Map(); // messages non acquittés
    this.vus = new Set();
  }

  async connecter(port = PORT) {
    this.socket = dgram.createSocket({ type: net.isIPv6(this.ip) ? 'udp6' : 'udp4' });
    await new Promise((resolve, reject) => {
      this.socket.once('error', reject);
      this.socket.connect(port, this.ip, resolve);
    });
    try { this.socket.setRecvBufferSize(4 * 1024 * 1024); } catch { /* facultatif */ }
    this.socket.on('error', (e) => this.emit('erreur', e));
    const init = Buffer.alloc(16);
    init.writeUInt32BE(this.etiquette, 0);
    init.writeUInt32BE(A_RWND, 4);
    init.writeUInt16BE(100, 8);
    init.writeUInt16BE(100, 10);
    init.writeUInt32BE(this.sequence, 12);
    const ack = await this.echanger(this.bloc(M.INIT, 0, init), M.INIT_ACK);
    if (ack.length < 48) throw new Error('Réponse de flux invalide');
    this.etiquetteConsole = ack.readUInt32BE(0);
    await this.echanger(this.bloc(M.COOKIE, 0, ack.subarray(16, 48)), M.COOKIE_ACK);
    if (this.ferme) throw new Error('Connexion annulée');
    this.socket.on('message', (m) => this.recevoir(m));
    this.minuteur = setInterval(() => this.renvoyer(), 100);
  }

  // Envoie jusqu'à recevoir le type de bloc attendu.
  echanger(paquet, attendu) {
    return new Promise((resolve, reject) => {
      let essais = 0;
      const envoyer = () => {
        if (this.ferme) { fin(); reject(new Error('Connexion annulée')); return; }
        if (essais++ === 5) { fin(); reject(new Error('La console ne répond pas sur le port du flux (UDP 9296)')); return; }
        this.socket.send(paquet);
      };
      const lire = (m) => {
        if (m.length < 17 || (m[0] & 0xf) !== T.CONTROLE || m[13] !== attendu || m.readUInt32BE(1) !== this.etiquette) return;
        fin();
        resolve(m.subarray(17));
      };
      const minuteur = setInterval(envoyer, 1000);
      const fin = () => { clearInterval(minuteur); this.socket.off('message', lire); };
      this.socket.on('message', lire);
      envoyer();
    });
  }

  bloc(genre, drapeaux, contenu, position = 0) {
    const b = Buffer.alloc(17 + contenu.length);
    b.writeUInt32BE(this.etiquetteConsole, 1);
    b.writeUInt32BE(position % 0x100000000, 9);
    b[13] = genre;
    b[14] = drapeaux;
    b.writeUInt16BE(contenu.length + 4, 15);
    contenu.copy(b, 17);
    return b;
  }

  avancer(taille) {
    if (!this.local) return 0;
    const p = this.position;
    this.position += taille + (taille % 16);
    return p;
  }

  signer(b, position) {
    const [mac, pos] = POSITIONS[b[0] & 0xf];
    if (this.local) {
      const copie = Buffer.from(b);
      copie.fill(0, mac, mac + 4);
      copie.fill(0, pos, pos + 4);
      this.local.gmac(position, copie).copy(b, mac);
    }
    this.socket.send(b);
  }

  envoyer(canal, donnees, drapeaux = 1, suite = false) {
    const tete = Buffer.alloc(suite ? 8 : 9);
    const seq = this.sequence;
    this.sequence = (this.sequence + 1) >>> 0;
    tete.writeUInt32BE(seq, 0);
    tete.writeUInt16BE(canal, 4);
    const position = this.avancer(donnees.length);
    const b = this.bloc(M.DATA, drapeaux, Buffer.concat([tete, donnees]), position);
    this.signer(b, position);
    this.attente.set(seq, { paquet: b, essais: 0, date: Date.now() });
  }

  // Découpe les gros messages (BIG) pour tenir dans le MTU.
  envoyerDecoupe(canal, donnees, mtu = 1404) {
    let suite = false;
    while (donnees.length > mtu - 26) {
      const n = mtu - (suite ? 25 : 26);
      this.envoyer(canal, donnees.subarray(0, n), 0, suite);
      donnees = donnees.subarray(n);
      suite = true;
    }
    this.envoyer(canal, donnees, 1, suite);
  }

  renvoyer() {
    for (const [seq, e] of this.attente) {
      if (Date.now() - e.date < 200) continue;
      if (++e.essais > 20) { this.attente.delete(seq); continue; }
      e.date = Date.now();
      this.socket.send(e.paquet);
    }
  }

  acquitter(seq) {
    const contenu = Buffer.alloc(12);
    contenu.writeUInt32BE(seq, 0);
    contenu.writeUInt32BE(A_RWND, 4);
    const position = this.avancer(29);
    this.signer(this.bloc(M.DATA_ACK, 0, contenu, position), position);
  }

  congestion(recus, perdus) {
    const b = Buffer.alloc(15);
    b[0] = T.CONGESTION;
    b.writeUInt16BE(Math.min(recus, 0xffff), 3);
    b.writeUInt16BE(Math.min(perdus, 0xffff), 5);
    const position = this.avancer(15);
    b.writeUInt32BE(position % 0x100000000, 0xb);
    this.signer(b, position);
  }

  // Manette : contenu chiffré, position et MAC en tête (12 octets).
  retour(genre, sequence, nombre, contenu) {
    if (!this.local) return;
    const b = Buffer.alloc(12 + contenu.length);
    b[0] = genre;
    b.writeUInt16BE(sequence & 0xffff, 1);
    b[3] = nombre;
    contenu.copy(b, 12);
    const position = this.avancer(contenu.length + 16);
    this.local.xor(position + 16, b.subarray(12));
    b.writeUInt32BE(position % 0x100000000, 4);
    this.local.gmac(position, b).copy(b, 8);
    this.socket.send(b);
  }

  // Micro (audiosender.c) : la nouvelle trame, puis les deux précédentes en cas de perte.
  micro(trame, ps5) {
    if (!this.local) return;
    const [avant, encoreAvant] = this.anciennes || [trame, trame];
    this.anciennes = [trame, avant];
    const tete = ps5 ? 20 : 19;
    const b = Buffer.alloc(tete + 3 * trame.length);
    const n = this.trameMicro || 0;
    this.trameMicro = (n + 1) & 0xffff;
    b[0] = T.AUDIO;
    b.writeUInt16BE(n, 1);
    b.writeUInt16BE((n + 1) & 0xffff, 3);
    b.writeUInt32BE(0x22821, 5); // 3 unités de 40 octets, dont 2 de redondance
    b[9] = 5; // Opus
    Buffer.concat([trame, encoreAvant, avant]).copy(b, tete);
    const position = this.avancer(b.length - tete + 16);
    this.local.xor(position + 16, b.subarray(tete));
    b.writeUInt32BE(position % 0x100000000, 14);
    this.local.gmac(position, b).copy(b, 10);
    this.socket.send(b);
  }

  // Les positions arrivent sur 32 bits : on suit les débordements.
  positionComplete(basse) {
    const base = this.positionRecue - (this.positionRecue % 0x100000000);
    let p = base + basse;
    if (p + 0x80000000 < this.positionRecue) p += 0x100000000;
    else if (p > this.positionRecue + 0x80000000 && base) p -= 0x100000000;
    if (p > this.positionRecue) this.positionRecue = p;
    return p;
  }

  recevoir(m) {
    const genre = m[0] & 0xf;
    if (genre === T.VIDEO || genre === T.AUDIO) {
      if (!this.distant) return;
      const av = lireAv(m, this.version >= 12);
      if (!av || !av.donnees.length) return;
      this.distant.xor(this.positionComplete(av.positionBasse) + 16, av.donnees);
      this.emit('av', av);
      return;
    }
    if (genre !== T.CONTROLE || m.length < 17 || m.readUInt32BE(1) !== this.etiquette) return;
    const contenu = m.subarray(17, 13 + m.readUInt16BE(15));
    if (m[13] === M.DATA_ACK && contenu.length >= 12) {
      const jusqua = contenu.readUInt32BE(0);
      for (const seq of this.attente.keys()) if (((jusqua - seq) | 0) >= 0) this.attente.delete(seq);
    } else if (m[13] === M.DATA && contenu.length >= 9) {
      const seq = contenu.readUInt32BE(0);
      this.acquitter(seq);
      if (this.vus.has(seq)) return;
      this.vus.add(seq);
      if (this.vus.size > 256) this.vus.delete(this.vus.values().next().value);
      if (contenu[8] === 0) this.emit('message', contenu.subarray(9)); // 0 : protobuf
      else this.emit('retour', contenu[8], contenu.subarray(9)); // vibrations, gâchettes…
    }
  }

  fermer() {
    this.ferme = true;
    clearInterval(this.minuteur);
    try { this.socket.close(); } catch { /* déjà fermé */ }
  }
}

module.exports = { Takion, lireAv, T };
