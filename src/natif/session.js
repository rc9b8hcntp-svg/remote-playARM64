// SPDX-License-Identifier: AGPL-3.0-only
// Ouverture de session et canal de contrôle. Protocole porté de chiaki-ng (session.c, ctrl.c, rpcrypt.c).
const crypto = require('crypto');
const net = require('net');
const TABLES = require('./tables-session');
const { cfb } = require('./crypto');

const PORT = 9295;
const VERSIONS = { ps4: '10.0', ps5: '1.0' };
const HMAC = {
  ps4: '20d66f5904ea7c14e557ffc52e488ac8',
  ps5: '464687b349ca8ce859c5270f5d7a69d6',
};

// nonce : RP-Nonce de la console ; cleRp : clé obtenue à l'appairage.
function deriver(type, nonce, cleRp) {
  const ps5 = type === 'ps5';
  const a = (nonce[0] >> 3) * 0x70;
  const b = (nonce[7] >> 3) * 0x70;
  const ambassadeur = Buffer.alloc(16);
  const cle = Buffer.alloc(16);
  for (let i = 0; i < 16; i++) {
    ambassadeur[i] = (ps5 ? nonce[i] - 0x2d - i : nonce[i] + 0x36 + i) & 0xff;
    ambassadeur[i] ^= TABLES[type].a[a + i];
    const k = TABLES[type].b[b + i];
    cle[i] = ps5 ? ((cleRp[i] + 0x18 + i) & 0xff) ^ nonce[i] ^ k : (((k ^ cleRp[i]) + 0x21 + i) & 0xff) ^ nonce[i];
  }
  return { cle, ambassadeur };
}

function chiffrer(type, { cle, ambassadeur }, compteur, donnees, dechiffrer = false) {
  const n = Buffer.alloc(8);
  n.writeBigUInt64BE(BigInt(compteur));
  const iv = crypto.createHmac('sha256', Buffer.from(HMAC[type], 'hex'))
    .update(ambassadeur).update(n).digest().subarray(0, 16);
  return cfb(cle, iv, donnees, dechiffrer);
}

function message(type, contenu = Buffer.alloc(0)) {
  const tete = Buffer.alloc(8);
  tete.writeUInt32BE(contenu.length, 0);
  tete.writeUInt16BE(type, 4);
  return Buffer.concat([tete, contenu]);
}

// GET HTTP ; rend la socket, les en-têtes et les octets déjà reçus après eux.
function requete(ip, chemin, lignes, delai = 5000) {
  return new Promise((resolve, reject) => {
    const socket = net.connect(PORT, ip, () => socket.write([
      `GET ${chemin} HTTP/1.1`, `Host: ${ip}:${PORT}`, 'User-Agent: remoteplay Windows', ...lignes, '', '',
    ].join('\r\n')));
    let recu = Buffer.alloc(0);
    const echec = (m) => { socket.destroy(); reject(new Error(m)); };
    socket.setTimeout(delai, () => echec('Délai dépassé'));
    socket.on('error', (e) => echec(e.message));
    socket.on('close', () => reject(new Error('Connexion fermée par la console')));
    const lire = (d) => {
      recu = Buffer.concat([recu, d]);
      const fin = recu.indexOf('\r\n\r\n');
      if (fin < 0) return;
      socket.off('data', lire);
      socket.pause();
      const [statut, ...suite] = recu.subarray(0, fin).toString().split('\r\n');
      const entetes = Object.fromEntries(suite.map((l) => [l.slice(0, l.indexOf(':')).toLowerCase(), l.slice(l.indexOf(':') + 1).trim()]));
      if (!statut.startsWith('HTTP/1.1 200')) return echec(`Session refusée (code ${entetes['rp-application-reason'] || statut})`);
      resolve({ socket, entetes, reste: recu.subarray(fin + 4) });
    };
    socket.on('data', lire);
  });
}

// L'identifiant peut être précédé d'un octet de longueur (ctrl.c).
const lireIdSession = (b) => (b[0] === 0x4a ? b : b.subarray(1)).toString().replace(/[^A-Za-z0-9].*$/s, '');

// cle : clé d'enregistrement ; cleRp : en hexadécimal (résultat de l'appairage).
async function ouvrirSession({ ip, type }, cle, cleRp) {
  const init = await requete(ip, `/sie/${type}/rp/sess/init`, [
    'Connection: close', 'Content-Length: 0',
    `RP-Registkey: ${Buffer.from(cle).toString('hex')}`, `Rp-Version: ${VERSIONS[type]}`,
  ]);
  init.socket.destroy();
  if (!init.entetes['rp-nonce']) throw new Error('Nonce absent de la réponse');
  const s = deriver(type, Buffer.from(init.entetes['rp-nonce'], 'base64'), Buffer.from(cleRp, 'hex'));

  let envois = 0;
  const b64 = (donnees) => chiffrer(type, s, envois++, donnees).toString('base64');
  const auth = Buffer.alloc(16);
  auth.write(cle);
  const did = Buffer.concat([Buffer.from('00180000000700400080', 'hex'), crypto.randomBytes(16), Buffer.alloc(6)]);
  const lignes = [
    'Connection: keep-alive', 'Content-Length: 0',
    `RP-Auth: ${b64(auth)}`, `RP-Version: ${VERSIONS[type]}`, `RP-Did: ${b64(did)}`,
    'RP-ControllerType: 3', 'RP-ClientType: 11', `RP-OSType: ${b64(Buffer.from('Win10.0.0\0'))}`,
    'RP-ConPath: 1', `RP-StartBitrate: ${b64(Buffer.alloc(4))}`,
  ];
  if (type === 'ps5') lignes.push('RP-PadProcNo: 3', `RP-StreamingType: ${b64(Buffer.from([1, 0, 0, 0]))}`); // H.264
  const { socket, entetes, reste } = await requete(ip, `/sie/${type}/rp/sess/ctrl`, lignes);
  let recus = entetes['rp-server-type'] ? 1 : 0;

  return new Promise((resolve, reject) => {
    let tampon = Buffer.alloc(0);
    socket.setTimeout(10000, () => { socket.destroy(); reject(new Error('Pas d’identifiant de session')); });
    socket.removeAllListeners('close');
    socket.on('close', () => reject(new Error('Canal de contrôle fermé')));
    const lire = (d) => {
      tampon = Buffer.concat([tampon, d]);
      while (tampon.length >= 8 && tampon.length >= 8 + tampon.readUInt32BE(0)) {
        const fin = 8 + tampon.readUInt32BE(0);
        const genre = tampon.readUInt16BE(4);
        const contenu = fin > 8 ? chiffrer(type, s, recus++, tampon.subarray(8, fin), true) : Buffer.alloc(0);
        tampon = tampon.subarray(fin);
        if (genre === 0xfe) socket.write(message(0x1fe));
        if (genre === 0x4) { socket.destroy(); return reject(new Error('La console demande le code de connexion de l’utilisateur')); }
        if (genre === 0x33) {
          socket.on('error', () => {}); socket.setTimeout(0); resolve({ socket, idSession: lireIdSession(contenu), chiffrement: s }); }
      }
    };
    socket.on('data', lire);
    lire(reste);
    socket.resume();
  });
}

module.exports = { deriver, chiffrer, message, ouvrirSession };

// Essai : node src/session.js <ip> <ps4|ps5> <cle> <cleRp>
if (require.main === module) {
  const [ip, type, cle, cleRp] = process.argv.slice(2);
  ouvrirSession({ ip, type }, cle, cleRp)
    .then(({ socket }) => { console.log('Session ouverte'); socket.destroy(); })
    .catch((e) => { console.error(e.message); process.exitCode = 1; });
}
