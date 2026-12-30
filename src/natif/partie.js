// SPDX-License-Identifier: AGPL-3.0-only
// Une partie sans chiaki-ng : réveil, ouverture de session, puis flux.
const { etatConsole } = require('../decouverte');
const { reveiller } = require('./reveil');
const { ouvrirSession } = require('./session');
const { Flux } = require('./flux');

const pause = (ms) => new Promise((r) => setTimeout(r, ms));

async function preparer(console_, { cle, cleRp }, dire, annulee) {
  let etat = await etatConsole(console_);
  if (etat === 'veille') {
    dire('Réveil de la console…');
    await reveiller(console_, cle);
    for (let i = 0; i < 30 && etat !== 'allumee' && !annulee(); i++) {
      await pause(1000);
      etat = await etatConsole(console_);
    }
    if (etat !== 'allumee') throw new Error('La console ne se réveille pas');
  }
  dire('Ouverture de la session…');
  for (let essai = 1; ; essai++) {
    try {
      return new Flux(console_, await ouvrirSession(console_, cle, cleRp));
    } catch (e) {
      if (essai === 3 || annulee()) throw e;
      await pause(2000);
    }
  }
}

module.exports = { preparer };
