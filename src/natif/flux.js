// SPDX-License-Identifier: AGPL-3.0-only
// Connexion du flux audio / vidéo, portée de chiaki-ng (streamconnection.c, launchspec.c, audioreceiver.c).
const crypto = require('crypto');
const { EventEmitter } = require('events');
const { Takion } = require('./takion');
const { GKCrypt, ecdh, signer } = require('./crypto');
const { encoder, decoder } = require('./protobuf');
const { Assembleur } = require('./video');
const { Manette } = require('./manette');
const { chiffrer } = require('./session');

// Paquets assez petits pour passer par Internet et les VPN.
const MTU = 1200;
const TYPE = { BIG: 0, BANG: 1, HEARTBEAT: 3, IMAGE_PERDUE: 5, FIN: 8, FLUX: 13, FLUX_OK: 14, MANETTE: 21, IDR: 25 };

function cahierDesCharges(ps5, cleEchange, { largeur, hauteur, images, debit, rtt = 1 }) {
  return JSON.stringify({
    sessionId: 'sessionId4321',
    streamResolutions: [{ resolution: { width: largeur, height: hauteur }, maxFps: images, score: 10 }],
    network: { bwKbpsSent: debit, bwLoss: 0.001, mtu: MTU, rtt, ports: [53, 2053] },
    slotId: 1,
    appSpecification: {
      minFps: 30, minBandwidth: 0, extTitleId: 'ps3', version: 1, timeLimit: 1,
      startTimeout: 100, afkTimeout: 100, afkTimeoutDisconnect: 100,
    },
    konan: { ps3AccessToken: 'accessToken', ps3RefreshToken: 'refreshToken' },
    requestGameSpecification: {
      model: 'bravia_tv', platform: 'android', audioChannels: '5.1', language: 'sp', acceptButton: 'X',
      connectedControllers: ['xinput', 'ds3', 'ds4'], yuvCoefficient: 'bt601', videoEncoderProfile: 'hw4.1',
      audioEncoderProfile: 'audio1', ...(ps5 && { adaptiveStreamMode: 'resize' }),
    },
    userProfile: { onlineId: 'psnId', npId: 'npId', region: 'US', languagesUsed: ['en', 'jp'] },
    ...(ps5 && { videoCodec: 'avc', dynamicRange: 'SDR' }),
    handshakeKey: cleEchange.toString('base64'),
  });
}

// Événements : 'video' (H.264 Annex B), 'audio' (trame Opus), 'pret', 'fin' (raison).
class Flux extends EventEmitter {
  constructor({ ip, type }, session, profil = { largeur: 1280, hauteur: 720, images: 60, debit: 10000 }) {
    super();
    Object.assign(this, { ps5: type === 'ps5', type, session, profil, etape: 'bang', entetes: [], entete: null, termine: false });
    this.takion = new Takion(ip, this.ps5 ? 12 : 9);
    this.cleEchange = crypto.randomBytes(16);
    this.echange = ecdh();
    this.assembleur = new Assembleur(
      (image) => this.emit('video', this.entete ? Buffer.concat([this.entete, image]) : image),
      (de, a) => {
        this.envoyer(2, [[1, TYPE.IMAGE_PERDUE], [6, [[1, de], [2, a]]]]);
        this.demanderImageCle();
      },
    );
  }

  envoyer(canal, champs) { this.takion.envoyer(canal, encoder(champs)); }

  demanderImageCle() {
    if (Date.now() - (this.dernierIdr || 0) < 500) return;
    this.dernierIdr = Date.now();
    this.envoyer(2, [[1, TYPE.IDR]]);
  }

  async demarrer() {
    this.takion.on('message', (m) => { try { this.lire(m); } catch (e) { this.arreter(e.message); } });
    this.takion.on('av', (p) => this.av(p));
    this.takion.on('erreur', (e) => this.arreter(e.message));
    this.session.socket?.on('close', () => this.arreter('La console a fermé la session'));
    await this.takion.connecter();
    if (this.termine) return;

    const json = Buffer.from(cahierDesCharges(this.ps5, this.cleEchange, this.profil) + '\0');
    const masque = chiffrer(this.type, this.session.chiffrement, 0, Buffer.alloc(json.length));
    const specification = Buffer.from(json.map((o, i) => o ^ masque[i])).toString('base64');
    this.takion.envoyerDecoupe(1, encoder([[1, TYPE.BIG], [2, [
      [1, this.takion.version], [2, this.session.idSession], [3, specification], [4, Buffer.alloc(4)],
      [5, this.echange.publique], [6, signer(this.cleEchange, this.echange.publique)],
    ]]]), MTU - 50);
    this.delai = setTimeout(() => this.arreter(`La console n'a pas lancé le flux (étape ${this.etape})`), 10000);
  }

  lire(m) {
    const champs = decoder(m);
    const type = champs[1]?.[0];
    if (type === TYPE.FIN) {
      const raison = champs[10] && decoder(champs[10][0])[1]?.[0];
      this.arreter(`La console a fermé la partie${raison ? ` : ${raison}` : ''}`);
    } else if (type === TYPE.BANG && this.etape === 'bang') {
      const bang = decoder(champs[3][0]);
      if (!bang[3]?.[0] || !bang[4]?.[0]) throw new Error('La console refuse la version du protocole');
      const publique = bang[8]?.[0];
      if (!publique || !bang[9] || !signer(this.cleEchange, publique).equals(bang[9][0])) throw new Error('Signature de la console invalide');
      const secret = this.echange.secret(publique);
      this.takion.local = new GKCrypt(2, this.cleEchange, secret);
      this.takion.distant = new GKCrypt(3, this.cleEchange, secret);
      this.etape = 'infos';
      if (this.infosEnAvance) this.lire(this.infosEnAvance);
    } else if (type === TYPE.FLUX) {
      if (this.etape === 'bang') this.infosEnAvance = Buffer.from(m);
      else if (this.etape === 'infos') this.commencer(decoder(champs[15][0]));
    }
  }

  commencer(infos) {
    this.entetes = (infos[1] || []).map((r) => Buffer.from(decoder(r)[3][0]));
    this.etape = 'jeu';
    clearTimeout(this.delai);
    this.envoyer(9, [[1, TYPE.FLUX_OK]]);
    this.envoyer(1, [[1, TYPE.MANETTE], [22, [[2, 1], [3, this.ps5 ? 6 : 2]]]]);
    this.manette = new Manette(this.takion, this.ps5);
    this.battement = setInterval(() => {
      this.envoyer(1, [[1, TYPE.HEARTBEAT]]);
      if (Date.now() - this.dernierPaquet > 8000) this.arreter('Plus aucune donnée reçue de la console');
    }, 1000);
    this.rapport = setInterval(() => {
      this.takion.congestion(this.assembleur.recus, this.assembleur.perdus);
      this.assembleur.recus = this.assembleur.perdus = 0;
    }, 200);
    this.dernierPaquet = Date.now();
    this.emit('pret');
  }

  av(p) {
    if (this.etape !== 'jeu') return;
    this.dernierPaquet = Date.now();
    if (p.video) {
      this.entete = this.entetes[p.flux] || this.entetes[0];
      this.assembleur.ajouter(p);
    } else if (!p.haptique && p.codec === 5) {
      const taille = p.fec >> 8;
      const sources = p.fec & 0xf;
      for (let i = 0; i < sources && (i + 1) * taille <= p.donnees.length; i++) {
        const image = (p.image + i) & 0xffff;
        // La redondance répète d'anciennes trames : on ne joue que les nouvelles.
        const ecart = (image - (this.dernierSon ?? image - 1)) & 0xffff;
        if (!ecart || ecart > 0x8000) continue;
        this.dernierSon = image;
        this.emit('audio', p.donnees.subarray(i * taille, (i + 1) * taille));
      }
    }
  }

  arreter(raison = '') {
    if (this.termine) return;
    this.termine = true;
    clearTimeout(this.delai);
    clearInterval(this.battement);
    clearInterval(this.rapport);
    this.manette?.fermer();
    try { this.envoyer(1, [[1, TYPE.FIN], [10, [[1, 'Client Disconnecting']]]]); } catch { /* pas connecté */ }
    setTimeout(() => this.takion.fermer(), 100);
    this.session.socket?.destroy();
    this.emit('fin', raison);
  }
}

module.exports = { Flux, cahierDesCharges };
