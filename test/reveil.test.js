const test = require('node:test');
const assert = require('node:assert');
const { paquetReveil } = require('../src/natif/reveil');

test('paquet de réveil PS5', () => {
  const texte = paquetReveil('ps5', '1a2b3c4d').toString();
  assert.match(texte, /^WAKEUP \* HTTP\/1\.1\n/);
  assert.match(texte, /user-credential:439041101\n/);
  assert.match(texte, /protocol-version:00030010\n$/);
});

test('clé invalide refusée', () => {
  assert.throws(() => paquetReveil('ps4', 'xyz'));
});
