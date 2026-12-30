const test = require('node:test');
const assert = require('node:assert');
const { plusRecente, chercherMaj } = require('../src/maj');
const { profil } = require('../src/natif/partie');

test('compare les versions', () => {
  assert.ok(plusRecente('v1.10.0', '1.9.0'));
  assert.ok(!plusRecente('v1.1.0', '1.1.0'));
});
test('refuse un installeur venu d’ailleurs', async () => {
  const fetch = async () => ({ ok: true, json: async () => ({ tag_name: 'v9.0.0', assets: [{ name: 'Setup-arm64.exe', browser_download_url: 'https://exemple.fr/x.exe', digest: 'sha256:a' }] }) });
  await assert.rejects(chercherMaj(fetch, '1.0.0'));
});
test('1080p par défaut sur PS5, 720p sur PS4', () => {
  assert.equal(profil(false, 'h264', { type: 'ps5' }).hauteur, 1080);
  assert.equal(profil(false, 'h264', { type: 'ps4' }).hauteur, 720);
});
