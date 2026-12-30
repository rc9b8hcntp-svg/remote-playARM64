const test = require('node:test');
const assert = require('node:assert');
const net = require('net');
const session = require('../src/natif/session');
const { Flux, cahierDesCharges, forceHaptique } = require('../src/natif/flux');
const { Takion } = require('../src/natif/takion');
const { GKCrypt } = require('../src/natif/crypto');
const { Manette } = require('../src/natif/manette');
const { normaliser } = require('../src/lancement');

test('H.265 et HDR demandés à la console', () => {
  const lire = (codec) => JSON.parse(cahierDesCharges(true, Buffer.alloc(16), { codec }));
  assert.deepStrictEqual([lire('h264').videoCodec, lire('h264').dynamicRange], ['avc', 'SDR']);
  assert.deepStrictEqual([lire('h265').videoCodec, lire('h265').dynamicRange], ['hevc', 'SDR']);
  assert.deepStrictEqual([lire('h265-hdr').videoCodec, lire('h265-hdr').dynamicRange], ['hevc', 'HDR']);
  assert.strictEqual(normaliser({ type: 'ps5', codec: 'h265', micro: true }).codec, 'h265');
  assert.strictEqual(normaliser({ type: 'ps4', codec: 'h265' }).codec, undefined);
});

test('vibrations et gâchettes reçues', () => {
  const recus = [];
  const faux = { emit: (nom, v) => recus.push([nom, v]) };
  Flux.prototype.retour.call(faux, 7, Buffer.from([0, 10, 20]));
  const g = Buffer.alloc(25);
  g.set([0, 0x21, 0x26]);
  g[5] = 1;
  g[15] = 2;
  Flux.prototype.retour.call(faux, 11, g);
  assert.deepStrictEqual(recus[0], ['vibration', { gauche: 10, droite: 20 }]);
  assert.deepStrictEqual([recus[1][1].typeGauche, recus[1][1].typeDroite, recus[1][1].gauche[0], recus[1][1].droite[0]], [0x21, 0x26, 1, 2]);
  const trames = Buffer.alloc(120);
  for (let i = 0; i < 30; i++) trames.writeInt16LE(16000, i * 4);
  assert.deepStrictEqual(forceHaptique(trames), { gauche: 125, droite: 0 });
});

test('doigt sur le pavé tactile', () => {
  const envois = [];
  const m = new Manette({ retour: (...a) => envois.push(a) }, true);
  const repos = { sticks: [0, 0, 0, 0], boutons: {} };
  m.maj({ ...repos, doigts: [{ id: 9, x: 1, y: 1 }, null] });
  assert.strictEqual(envois.at(-1)[3].toString('hex'), 'd00077f437'); // x 1919, y 1079
  m.maj({ ...repos, doigts: [null, null] });
  assert.strictEqual(envois.at(-1)[3].subarray(0, 5).toString('hex'), 'c00077f437');
  m.fermer();
});

test('paquet micro chiffré et signé', () => {
  for (const ps5 of [true, false]) {
    const t = new Takion('127.0.0.1', ps5 ? 12 : 9);
    const paquets = [];
    t.socket = { send: (b) => paquets.push(b) };
    t.local = new GKCrypt(2, Buffer.alloc(16, 1), Buffer.alloc(32, 2));
    const trame = Buffer.alloc(40, 7);
    t.micro(trame, ps5);
    t.micro(Buffer.alloc(40, 8), ps5);
    const tete = ps5 ? 20 : 19;
    const b = paquets[1];
    assert.strictEqual(b.length, tete + 120);
    assert.deepStrictEqual([b[0], b.readUInt16BE(1), b.readUInt16BE(3), b.readUInt32BE(5), b[9]], [3, 1, 2, 0x22821, 5]);
    const position = b.readUInt32BE(14);
    const nu = Buffer.from(b);
    nu.fill(0, 10, 14);
    assert.deepStrictEqual(t.local.gmac(position, nu), b.subarray(10, 14));
    const clair = t.local.xor(position + 16, Buffer.from(b.subarray(tete)));
    assert.deepStrictEqual([clair[0], clair[40], clair[80]], [8, 7, 7]);
  }
});

// Fausse console : demande le code de l'utilisateur, refuse le premier, accepte le second.
test('code de connexion utilisateur', async () => {
  const cleRp = '00112233445566778899aabbccddeeff';
  const nonce = Buffer.alloc(16, 5);
  const s = session.deriver('ps5', nonce, Buffer.from(cleRp, 'hex'));
  const codes = [];
  const serveur = net.createServer((c) => {
    let entetes = '';
    let tampon = Buffer.alloc(0);
    let envoyes = 0;
    let lus = 0;
    const dire = (genre, contenu) => c.write(session.message(genre, contenu && session.chiffrer('ps5', s, envoyes++, Buffer.from(contenu))));
    const controle = (d) => {
      tampon = Buffer.concat([tampon, d]);
      while (tampon.length >= 8 && tampon.length >= 8 + tampon.readUInt32BE(0)) {
        const fin = 8 + tampon.readUInt32BE(0);
        const genre = tampon.readUInt16BE(4);
        // 5 valeurs chiffrées dans les en-têtes HTTP avant le premier message.
        const contenu = session.chiffrer('ps5', s, 5 + lus++, tampon.subarray(8, fin), true);
        tampon = tampon.subarray(fin);
        if (genre !== 0x8004) continue;
        codes.push(contenu.toString());
        if (codes.length === 1) dire(0x5, [1]);
        else { dire(0x5, [0]); dire(0x33, Buffer.from('Jabc123')); }
      }
    };
    c.on('data', (d) => {
      if (entetes.includes('/ctrl')) return controle(d);
      entetes += d;
      if (!entetes.includes('\r\n\r\n')) return;
      if (entetes.includes('/init')) return c.end(`HTTP/1.1 200 OK\r\nRP-Nonce: ${nonce.toString('base64')}\r\n\r\n`);
      c.write('HTTP/1.1 200 OK\r\n\r\n');
      dire(0x4);
    });
    c.on('error', () => {});
  });
  await new Promise((r) => serveur.listen(9295, '127.0.0.1', r));
  const demandes = [];
  const ouverte = await session.ouvrirSession({ ip: '127.0.0.1', type: 'ps5' }, 'abcd1234', cleRp, {
    codec: 'h265',
    demanderCode: async (incorrect) => { demandes.push(incorrect); return incorrect ? '1234' : '0000'; },
  });
  assert.deepStrictEqual(demandes, [false, true]);
  assert.deepStrictEqual(codes, ['0000', '1234']);
  assert.strictEqual(ouverte.idSession, 'Jabc123');
  ouverte.socket.destroy();
  serveur.close();
});
