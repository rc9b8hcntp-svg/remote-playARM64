const test = require('node:test');
const assert = require('node:assert');
const path = require('path');
const { validerConsole, migrerConfig, construireArguments, trouverChiaki } = require('../src/lancement');
const { analyserReponse, adressesDiffusion } = require('../src/decouverte');
const { choisirArchive } = require('../src/installation');

test('validation', () => {
  assert.strictEqual(validerConsole({ nom: 'PS5 salon', ip: '192.168.1.20' }), null);
  assert.ok(validerConsole({ nom: '', ip: '192.168.1.20' }));
  assert.ok(validerConsole({ nom: 'PS5', ip: '1.2.3.4 & calc' }));
  assert.ok(validerConsole({ nom: '--x', ip: '1.2.3.4' }));
});

test('arguments', () => {
  assert.deepStrictEqual(construireArguments({ nom: 'PS5 salon', ip: '1.2.3.4', plein: true }),
    ['--exit-app-on-stream-exit', '--fullscreen', 'stream', 'PS5 salon', '1.2.3.4']);
  assert.deepStrictEqual(construireArguments({ nom: 'A', ip: 'b', plein: false }), ['--exit-app-on-stream-exit', 'stream', 'A', 'b']);
});

test('reprise de la configuration 1.0', () => {
  const c = migrerConfig({ exe: '', nom: 'PS5', ip: '1.2.3.4', plein: false });
  assert.deepStrictEqual(c.consoles, [{ id: '1', nom: 'PS5', ip: '1.2.3.4', type: 'ps5', plein: false }]);
  assert.deepStrictEqual(migrerConfig().consoles, []);
  assert.deepStrictEqual(migrerConfig({ consoles: [], nom: 'PS5', ip: '1.2.3.4' }).consoles, []);
});

test('recherche de chiaki.exe', () => {
  const attendu = path.join('PF', 'chiaki-ng', 'chiaki.exe');
  assert.strictEqual(trouverChiaki({ ProgramFiles: 'PF' }, (p) => p === attendu), attendu);
  assert.strictEqual(trouverChiaki({}, () => true), '');
});

test('réponses de découverte', () => {
  assert.deepStrictEqual(analyserReponse('HTTP/1.1 620 Server Standby\nhost-type:PS5\nhost-name:PS5-123\n'),
    { etat: 'veille', nom: 'PS5-123', type: 'ps5' });
  assert.strictEqual(analyserReponse('HTTP/1.1 200 Ok\nhost-type:PS4\n').etat, 'allumee');
  assert.strictEqual(analyserReponse('n importe quoi'), null);
  assert.deepStrictEqual(adressesDiffusion({ a: [{ family: 'IPv4', internal: false, address: '192.168.1.5', netmask: '255.255.255.0' }] }),
    ['255.255.255.255', '192.168.1.255']);
});

test('archive Windows ARM64', () => {
  const base = 'https://github.com/chiaki-ng/chiaki-ng/releases/download/v1/';
  const asset = (name) => ({ name, browser_download_url: base + name, size: 1 });
  const release = { tag_name: 'v1', assets: [asset('chiaki-ng-win_x64-MSYS2-portable-1.zip'), asset('chiaki-ng-win_arm64-MSYS2-installer.exe'), asset('chiaki-ng-win_arm64-MSYS2-portable-1.zip')] };
  assert.strictEqual(choisirArchive(release).url, `${base}chiaki-ng-win_arm64-MSYS2-portable-1.zip`);
  assert.strictEqual(choisirArchive({ assets: [] }), null);
});
