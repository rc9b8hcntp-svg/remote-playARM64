const test = require('node:test');
const assert = require('node:assert');
const { preparer, chiffrer, lireReponse } = require('../src/natif/appairage');

test('requête d’appairage chiffrée et relisible', () => {
  for (const type of ['ps4', 'ps5']) {
    const { corps, chiffrement } = preparer(type, '12345678', 'AQIDBAUGBwg=');
    assert.match(chiffrer(type, chiffrement, corps.subarray(0x1e0), true).toString(), /Np-AccountId: AQIDBAUGBwg=/);
  }
});

test('réponse de la console', () => {
  const r = lireReponse('PS5-RegistKey: 3161326233633464\r\nRP-Key: 00ff\r\nRP-KeyType: 2\r\n', 'ps5');
  assert.strictEqual(r.cle, '1a2b3c4d');
});

test('PIN invalide refusé', () => {
  assert.throws(() => preparer('ps5', '12', 'AQIDBAUGBwg='));
});
