// Protocole de découverte PlayStation (UDP) : état d'une console et recherche sur le réseau.
const dgram = require('dgram');
const net = require('net');
const os = require('os');

const CONSOLES = {
  ps5: { port: 9302, version: '00030010' },
  ps4: { port: 987, version: '00020020' },
};

const requete = (type) => Buffer.from(`SRCH * HTTP/1.1\ndevice-discovery-protocol-version:${CONSOLES[type].version}\n`);

function analyserReponse(texte) {
  const [premiere, ...lignes] = texte.split(/\r?\n/);
  const code = /^HTTP\/1\.1 (\d{3})/.exec(premiere);
  if (!code) return null;
  const champs = {};
  for (const ligne of lignes) {
    const i = ligne.indexOf(':');
    if (i > 0) champs[ligne.slice(0, i).trim().toLowerCase()] = ligne.slice(i + 1).trim();
  }
  const etat = code[1] === '200' ? 'allumee' : code[1] === '620' ? 'veille' : null;
  if (!etat) return null;
  return { etat, nom: champs['host-name'] || '', type: champs['host-type'] === 'PS4' ? 'ps4' : 'ps5' };
}

// La console répond aux ports 9303 à 9319 ; on prend le premier libre.
function ouvrirSocket(famille, port = 9303) {
  return new Promise((resolve, reject) => {
    const socket = dgram.createSocket(famille);
    socket.once('error', (e) => {
      socket.close();
      if (port >= 9319) reject(e);
      else ouvrirSocket(famille, port + 1).then(resolve, reject);
    });
    socket.bind(port, () => { socket.removeAllListeners('error'); socket.on('error', () => {}); resolve(socket); });
  });
}

// Les recherches passent l'une après l'autre pour ne pas se disputer les ports.
let file = Promise.resolve();
function enFile(tache) {
  const suite = file.then(tache, tache);
  file = suite.catch(() => {});
  return suite;
}

const etatConsole = ({ ip, type }, delai = 1500) => enFile(async () => {
  let socket;
  try { socket = await ouvrirSocket(net.isIPv6(ip) ? 'udp6' : 'udp4'); } catch { return 'inconnu'; }
  return new Promise((resolve) => {
    let minuteur;
    const finir = (etat) => { clearTimeout(minuteur); socket.close(); resolve(etat); };
    minuteur = setTimeout(() => finir('injoignable'), delai);
    socket.on('message', (m) => { const r = analyserReponse(m.toString()); if (r) finir(r.etat); });
    socket.send(requete(type), CONSOLES[type].port, ip, (e) => { if (e) finir('injoignable'); });
  });
});

// Essaie l'adresse de la maison, puis l'adresse à distance (« loin »).
async function joindre(console_, tester = etatConsole) {
  const etat = await tester(console_);
  if (etat !== 'injoignable' || !console_.distante) return { cible: console_, etat, loin: false };
  const cible = { ...console_, ip: console_.distante };
  return { cible, etat: await tester(cible, 3000), loin: true };
}

function adressesDiffusion(interfaces = os.networkInterfaces()) {
  const adresses = new Set(['255.255.255.255']);
  for (const i of Object.values(interfaces).flat()) {
    if (!i || i.internal || i.family !== 'IPv4') continue;
    const masque = i.netmask.split('.').map(Number);
    adresses.add(i.address.split('.').map((n, k) => (Number(n) | (~masque[k] & 255))).join('.'));
  }
  return [...adresses];
}

// Vrai si la console est sur un réseau directement relié au PC (ni VPN routé, ni Internet).
function memeReseau(ip, interfaces = os.networkInterfaces()) {
  if (!net.isIPv4(ip)) return false;
  const nombre = (a) => a.split('.').reduce((n, o) => n * 256 + Number(o), 0);
  return Object.values(interfaces).flat().some((i) => i && !i.internal && i.family === 'IPv4'
    && (nombre(i.address) & nombre(i.netmask)) === (nombre(ip) & nombre(i.netmask)));
}

const chercher = (delai = 2500) => enFile(async () => {
  const socket = await ouvrirSocket('udp4');
  socket.setBroadcast(true);
  const trouvees = new Map();
  socket.on('message', (m, origine) => {
    const r = analyserReponse(m.toString());
    if (r && r.nom) trouvees.set(origine.address, { nom: r.nom, ip: origine.address, type: r.type });
  });
  for (const adresse of adressesDiffusion()) {
    for (const type of Object.keys(CONSOLES)) socket.send(requete(type), CONSOLES[type].port, adresse, () => {});
  }
  await new Promise((r) => setTimeout(r, delai));
  socket.close();
  return [...trouvees.values()];
});

module.exports = { CONSOLES, ouvrirSocket, analyserReponse, adressesDiffusion, etatConsole, chercher, joindre, memeReseau };
