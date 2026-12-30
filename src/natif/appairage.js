// SPDX-License-Identifier: AGPL-3.0-only
// Appairage PS4 (10.0+) / PS5 par code PIN. Protocole porté de chiaki-ng (lib/src/regist.c, rpcrypt.c).
const crypto = require('crypto');
const dgram = require('dgram');
const net = require('net');
const TABLES = require('./tables');
const { cfb } = require('./crypto');

const PORT = 9295;
const DEBUT = 0x1e0; // début de la partie chiffrée
const P = {
  ps4: { version: '10.0', hmac: '20d66f5904ea7c14e557ffc52e488ac8', delta: 0x29, sonde: 'SRC2', reponse: 'RES2' },
  ps5: { version: '1.0', hmac: '464687b349ca8ce859c5270f5d7a69d6', delta: 0xd3, sonde: 'SRC3', reponse: 'RES3' },
};
const CLIENT = 'dabfa2ec873de5839bee8d3f4c0239c4282c07c25c6077a2931afcf0adc0d34f';

function chiffrer(type, { cle, ambassadeur }, donnees, dechiffrer = false) {
  const compteur = Buffer.alloc(8);
  const iv = crypto.createHmac('sha256', Buffer.from(P[type].hmac, 'hex'))
    .update(ambassadeur).update(compteur).digest().subarray(0, 16);
  return cfb(cle, iv, donnees, dechiffrer);
}

function preparer(type, pin, compte, ambassadeur = crypto.randomBytes(16)) {
  if (!P[type]) throw new Error('Type de console inconnu');
  if (!/^\d{8}$/.test(pin)) throw new Error('Le PIN doit contenir 8 chiffres');
  if (Buffer.from(compte, 'base64').length !== 8) throw new Error('Account ID PSN invalide (base64 de 8 octets)');
  const entete = Buffer.alloc(DEBUT, 'A');
  const off0 = entete[0x18d] & 0x1f;
  const off1 = entete[0] >> 3;
  const cle = Buffer.alloc(16);
  const pause = Buffer.alloc(16);
  for (let i = 0; i < 16; i++) {
    cle[i] = TABLES[type].k0[i * 32 + off0];
    pause[i] = ((ambassadeur[i] ^ TABLES[type].k1[i * 32 + off1]) + P[type].delta + i) & 0xff;
  }
  cle.writeUInt32BE((cle.readUInt32BE(12) ^ Number(pin)) >>> 0, 12);
  pause.copy(entete, 0xc7, 8);
  pause.copy(entete, 0x191, 0, 8);
  const chiffrement = { cle, ambassadeur };
  const clair = Buffer.from(`Client-Type: ${CLIENT}\r\nNp-AccountId: ${compte}\r\n`);
  const corps = Buffer.concat([entete, chiffrer(type, chiffrement, clair)]);
  return { corps, chiffrement };
}

// La console doit recevoir une sonde UDP avant d'accepter la connexion.
function sonder(ip, type, delai = 3000) {
  const socket = dgram.createSocket(net.isIPv6(ip) ? 'udp6' : 'udp4');
  return new Promise((resolve, reject) => {
    const fin = (e) => { clearTimeout(minuteur); socket.close(); e ? reject(e) : setTimeout(resolve, 100); };
    const minuteur = setTimeout(() => fin(new Error('Console muette : ouvre l’écran d’association')), delai);
    socket.on('error', fin);
    socket.on('message', (m) => { if (m.toString().startsWith(P[type].reponse)) fin(); });
    socket.send(`${P[type].sonde}\0`, PORT, ip, (e) => { if (e) fin(e); });
  });
}

function envoyer(ip, requete, delai = 5000) {
  return new Promise((resolve, reject) => {
    const socket = net.connect(PORT, ip, () => socket.write(requete));
    let recu = Buffer.alloc(0);
    const echec = (m) => { socket.destroy(); reject(new Error(m)); };
    socket.setTimeout(delai, () => echec('Délai dépassé'));
    socket.on('error', (e) => echec(e.message));
    socket.on('end', () => echec('Réponse incomplète'));
    socket.on('data', (d) => {
      recu = Buffer.concat([recu, d]);
      const fin = recu.indexOf('\r\n\r\n');
      if (fin < 0) return;
      const tete = recu.subarray(0, fin).toString();
      if (!tete.startsWith('HTTP/1.1 200')) {
        const raison = /RP-Application-Reason: *(\w+)/i.exec(tete);
        return echec(`Appairage refusé${raison ? ` (code ${raison[1]})` : ''}`);
      }
      const taille = Number(/Content-Length: *(\d+)/i.exec(tete)?.[1]);
      if (!taille) return echec('Réponse invalide');
      if (recu.length < fin + 4 + taille) return;
      socket.destroy();
      resolve(recu.subarray(fin + 4, fin + 4 + taille));
    });
  });
}

function lireReponse(texte, type) {
  const champs = Object.fromEntries(texte.split('\r\n').filter((l) => l.includes(':'))
    .map((l) => [l.slice(0, l.indexOf(':')), l.slice(l.indexOf(':') + 1).trim()]));
  const nom = type.toUpperCase();
  const hex = champs[`${nom}-RegistKey`];
  const cleRp = champs['RP-Key'];
  if (!hex || !cleRp) throw new Error('Clés absentes de la réponse');
  return {
    cle: Buffer.from(hex, 'hex').toString().replace(/\0.*$/, ''), // sert au réveil
    cleRp, // servira à ouvrir la session
    typeCleRp: Number(champs['RP-KeyType']),
    nom: champs[`${nom}-Nickname`] || '',
  };
}

async function appairer({ ip, type }, pin, compte) {
  const { corps, chiffrement } = preparer(type, pin, compte);
  await sonder(ip, type);
  const tete = `POST /sie/${type}/rp/sess/rgst HTTP/1.1\r\n HTTP/1.1\r\nHOST: 10.0.2.15\r\n`
    + 'User-Agent: remoteplay Windows\r\nConnection: close\r\n'
    + `Content-Length: ${corps.length}\r\nRP-Version: ${P[type].version}\r\n\r\n`;
  const reponse = await envoyer(ip, Buffer.concat([Buffer.from(tete), corps]));
  return lireReponse(chiffrer(type, chiffrement, reponse, true).toString(), type);
}

module.exports = { preparer, chiffrer, lireReponse, appairer };

// Essai en ligne de commande : node src/appairage.js <ip> <ps4|ps5> <accountId> <pin>
if (require.main === module) {
  const [ip, type, compte, pin] = process.argv.slice(2);
  appairer({ ip, type }, pin, compte)
    .then((r) => console.log(r))
    .catch((e) => { console.error(e.message); process.exitCode = 1; });
}
