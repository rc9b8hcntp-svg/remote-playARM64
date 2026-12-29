const test = require('node:test');
const assert = require('node:assert');
const path = require('path');
const { validerConfig, construireArguments, trouverChiaki } = require('../src/lancement');

test('validation', () => {
  assert.strictEqual(validerConfig({ nom: 'PS5 salon', ip: '192.168.1.20' }), null);
  assert.ok(validerConfig({ nom: '', ip: '192.168.1.20' }));
  assert.ok(validerConfig({ nom: 'PS5', ip: '1.2.3.4 & calc' }));
  assert.ok(validerConfig({ nom: '--x', ip: '1.2.3.4' }));
});

test('arguments', () => {
  assert.deepStrictEqual(construireArguments({ nom: 'PS5 salon', ip: '1.2.3.4', plein: true }),
    ['--fullscreen', 'stream', 'PS5 salon', '1.2.3.4']);
  assert.deepStrictEqual(construireArguments({ nom: 'A', ip: 'b', plein: false }), ['stream', 'A', 'b']);
});

test('recherche de chiaki-ng', () => {
  const attendu = path.join('PF', 'chiaki-ng', 'chiaki-ng.exe');
  assert.strictEqual(trouverChiaki({ ProgramFiles: 'PF' }, (p) => p === attendu), attendu);
  assert.strictEqual(trouverChiaki({}, () => true), '');
});
