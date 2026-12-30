// SPDX-License-Identifier: AGPL-3.0-only
// Une partie sans chiaki-ng : réveil, ouverture de session, puis flux.
const { etatConsole, joindre } = require('../decouverte');
const { reveiller } = require('./reveil');
const { ouvrirSession } = require('./session');
const { Flux } = require('./flux');

const pause = (ms) => new Promise((r) => setTimeout(r, ms));

// À distance, on réduit le débit pour ménager la connexion.
const profil = (loin) => ({ largeur: 1280, hauteur: 720, images: 60, debit: loin ? 5000 : 10000, rtt: loin ? 50 : 1 });

async function preparer(console_, { cle, cleRp }, dire, annulee) {
  const trajet = await joindre(console_);
  const { cible, loin } = trajet;
  let { etat } = trajet;
  if (loin) {
    if (etat === 'injoignable') throw new Error('console injoignable à distance, vérifie l’adresse et les ports de la box ou le VPN');
    dire('Connexion à distance…');
  }
  if (etat === 'veille') {
    dire('Réveil de la console…');
    await reveiller(cible, cle);
    for (let i = 0; i < 30 && etat !== 'allumee' && !annulee(); i++) {
      await pause(1000);
      etat = await etatConsole(cible);
    }
    if (etat !== 'allumee') throw new Error('La console ne se réveille pas');
  }
  dire('Ouverture de la session…');
  for (let essai = 1; ; essai++) {
    try {
      const flux = new Flux(cible, await ouvrirSession(cible, cle, cleRp), profil(loin));
      flux.loin = loin;
      return flux;
    } catch (e) {
      if (essai === 3 || annulee()) throw e;
      await pause(2000);
    }
  }
}

module.exports = { preparer };
