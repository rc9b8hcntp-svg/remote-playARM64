// Vecteurs repris des tests de chiaki-ng (test/gkcrypt.c, takion.c, fec_test_cases.inl).
const test = require('node:test');
const assert = require('node:assert');
const { GKCrypt, ecdh, signer } = require('../src/natif/crypto');
const { reparer, Assembleur } = require('../src/natif/video');
const { lireAv } = require('../src/natif/takion');
const { encoder, decoder } = require('../src/natif/protobuf');
const { evenement, etatSticks } = require('../src/natif/manette');
const V = require(process.env.VECTEURS || './vecteurs.json');

const h = (s) => Buffer.from(s, 'hex');
const HAUT = 2 ** 32 + 0x420;

test('ECDH secp256k1', () => {
  const v = V.ecdh;
  const e = ecdh(h(v.local_private_key));
  assert.strictEqual(e.publique.toString('hex'), v.local_public_key);
  assert.strictEqual(signer(h(v.handshake_key), e.publique).toString('hex'), v.local_public_key_sig);
  assert.strictEqual(e.secret(h(v.remote_public_key)).toString('hex'), v.secret);
});

test('clés et flux du chiffrement', () => {
  const v = V.key_stream;
  const g = new GKCrypt(42, h(v.handshake_key), h(v.ecdh_secret));
  assert.strictEqual(g.cle.toString('hex'), v.gkcrypt_key);
  assert.strictEqual(g.iv.toString('hex'), v.gkcrypt_iv);
  assert.strictEqual(g.flux(0x30, 32).toString('hex'), v.key_stream);
  assert.strictEqual(g.flux(HAUT, 32).toString('hex'), v.key_stream_high);
});

test('chiffrement à une position non alignée', () => {
  const v = V.endecrypt;
  const g = new GKCrypt(0, h(v.handshake_key), h(v.ecdh_secret));
  Object.assign(g, { iv: h(v.gkcrypt_iv) });
  g.ecb = require('crypto').createCipheriv('aes-128-ecb', h(v.gkcrypt_key), null).setAutoPadding(false);
  assert.strictEqual(g.xor(0x11, h(v.clear_data)).toString('hex'), v.enc_data);
  assert.strictEqual(g.xor(HAUT, h(v.clear_data)).toString('hex'), v.enc_data_high);
});

test('GMAC', () => {
  const v = V.gmac;
  const g = new GKCrypt(0, Buffer.alloc(16), Buffer.alloc(32));
  Object.assign(g, { iv: h(v.gkcrypt_iv), base: Buffer.alloc(16), cache: [0, h(v.gkcrypt_key)] });
  assert.strictEqual(g.gmac(0x69a0, h(v.buf)).toString('hex'), v.gmac_expected);
  assert.strictEqual(g.gmac(HAUT, h(v.buf)).toString('hex'), v.gmac_expected_high);
});

test('paquet vidéo', () => {
  const b = h(V.av.packet);
  const p = lireAv(b, false);
  assert.deepStrictEqual([p.video, p.paquet, p.image, p.unite, p.total, p.fec, p.codec, p.flux], [true, 45, 5, 6, 8, 1, 3, 0]);
  assert.strictEqual(p.donnees.length, 0x99);
});

test('correction d’erreurs', () => {
  for (const { k, m, e, b, u } of V.fec) {
    const brut = Buffer.from(b, 'base64');
    const unites = Array.from({ length: k + m }, (_, i) => (e.includes(i) ? undefined : brut.subarray(i * u, (i + 1) * u)));
    assert.ok(reparer(unites, k, m, u));
    assert.deepStrictEqual(Buffer.concat(unites.slice(0, k)), brut.subarray(0, k * u));
  }
});

test('assemblage d’images et perte signalée', () => {
  const images = [];
  const pertes = [];
  const a = new Assembleur((i) => images.push(i.toString()), (de, jusqua) => pertes.push([de, jusqua]));
  const unite = (image, unite_, texte) => ({
    image, unite: unite_, total: 2, fec: 0,
    donnees: Buffer.concat([Buffer.from([0, 0]), Buffer.from(texte)]),
  });
  a.ajouter(unite(1, 0, 'ab'));
  a.ajouter(unite(1, 1, 'cd'));
  a.ajouter(unite(3, 1, 'gh'));
  a.ajouter(unite(3, 0, 'ef'));
  assert.deepStrictEqual(images, ['abcd', 'efgh']);
  assert.deepStrictEqual(pertes, [[2, 2]]);
});

test('messages et manette', () => {
  const m = decoder(encoder([[1, 5], [6, [[1, 300], [2, 'x']]]]));
  assert.strictEqual(m[1][0], 5);
  assert.strictEqual(decoder(m[6][0])[1][0], 300);
  assert.deepStrictEqual([...evenement('croix', 255)], [0x80, 0x88, 255]);
  assert.deepStrictEqual([...evenement('options', 255)], [0x80, 0xac]);
  assert.deepStrictEqual([...evenement('l2', 90)], [0x80, 0x86, 90]);
  assert.strictEqual(etatSticks([0, 0, 0, 0], true).length, 28);
});

test('clé de session PS4 (vecteur rpcrypt.c)', () => {
  const { deriver } = require('../src/natif/session');
  const r = deriver('ps4', h('ae92e764882651ef89018cfa696c6938'), h('74a59c9693c2083ba6a84ba050fa8e5a'));
  assert.strictEqual(r.ambassadeur.toString('hex'), '92bee219b9d5b1abc6494577a421e9bd');
  assert.strictEqual(r.cle.toString('hex'), '67408c5e65665ad291a832ebe2d90abb');
});

test('adresse à distance essayée seulement si la maison ne répond pas', async () => {
  const { joindre } = require('../src/decouverte');
  const { validerConsole, normaliser } = require('../src/lancement');
  const c = { ip: '192.168.1.20', distante: 'maison.example' };
  const chez = await joindre(c, async () => 'allumee');
  assert.deepStrictEqual([chez.cible.ip, chez.loin], ['192.168.1.20', false]);
  const loin = await joindre(c, async (x) => (x.ip === 'maison.example' ? 'veille' : 'injoignable'));
  assert.deepStrictEqual([loin.cible.ip, loin.etat, loin.loin], ['maison.example', 'veille', true]);
  assert.ok(validerConsole({ nom: 'PS5', ip: '1.2.3.4', distante: 'a b' }));
  assert.strictEqual(normaliser({ distante: ' x.fr ' }).distante, 'x.fr');
});

test('même réseau que la console', () => {
  const { memeReseau } = require('../src/decouverte');
  const reseaux = { wifi: [{ family: 'IPv4', internal: false, address: '192.168.1.5', netmask: '255.255.255.0' }] };
  assert.ok(memeReseau('192.168.1.20', reseaux));
  assert.ok(!memeReseau('10.0.0.2', reseaux));
  assert.ok(!memeReseau('maison.example', reseaux));
});
