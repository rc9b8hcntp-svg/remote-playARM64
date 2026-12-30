// Réveil d'une console PS4 / PS5 en veille (UDP), sans chiaki-ng.
const net = require('net');
const { CONSOLES, ouvrirSocket } = require('../decouverte');

// cle : clé d'enregistrement obtenue à l'appairage (1 à 16 caractères hexadécimaux).
function paquetReveil(type, cle) {
  if (!CONSOLES[type]) throw new Error('Type de console inconnu');
  if (!/^[0-9a-f]{1,16}$/i.test(cle)) throw new Error('Clé d’enregistrement invalide');
  return Buffer.from([
    'WAKEUP * HTTP/1.1',
    'client-type:vr',
    'auth-type:R',
    'model:w',
    'app-type:r',
    `user-credential:${BigInt('0x' + cle)}`,
    `device-discovery-protocol-version:${CONSOLES[type].version}`,
    '',
  ].join('\n'));
}

async function reveiller({ ip, type }, cle) {
  const paquet = paquetReveil(type, cle);
  const socket = await ouvrirSocket(net.isIPv6(ip) ? 'udp6' : 'udp4');
  try {
    await new Promise((resolve, reject) => {
      socket.send(paquet, CONSOLES[type].port, ip, (e) => (e ? reject(e) : resolve()));
    });
  } finally {
    socket.close();
  }
}

module.exports = { paquetReveil, reveiller };
