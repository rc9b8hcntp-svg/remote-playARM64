const test = require('node:test');
const assert = require('node:assert');
const { deriver, chiffrer, message } = require('../src/natif/session');

test('chiffrement de session réversible', () => {
  for (const type of ['ps4', 'ps5']) {
    const s = deriver(type, Buffer.alloc(16, 7), Buffer.alloc(16, 9));
    const c = chiffrer(type, s, 3, Buffer.from('bonjour'));
    assert.strictEqual(chiffrer(type, s, 3, c, true).toString(), 'bonjour');
  }
});

test('message de contrôle', () => {
  assert.strictEqual(message(0x1fe).toString('hex'), '0000000001fe0000');
});
