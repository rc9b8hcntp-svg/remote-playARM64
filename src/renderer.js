const $ = (id) => document.getElementById(id);
const tous = (s) => document.querySelectorAll(s);
const LIBELLES = { allumee: 'Allumée', veille: 'En veille', injoignable: 'Injoignable', inconnu: 'État inconnu',
  'allumee-loin': 'Allumée (à distance)', 'veille-loin': 'En veille (à distance)', 'inconnu-loin': 'État inconnu' };
let consoles = [];
let fiche = null; // console en cours de modification
let chiakiActif = false;

const dire = (texte) => { $('message').textContent = texte || ''; };

function creer(balise, texte, classe) {
  const e = document.createElement(balise);
  if (texte) e.textContent = texte;
  if (classe) e.className = classe;
  return e;
}

function bouton(texte, action, classe) {
  const b = creer('button', texte, classe);
  b.type = 'button';
  b.addEventListener('click', action);
  return b;
}

// Dessin simple d'une console vue de face, propre à l'appli.
const dessinConsole = () => {
  const e = creer('div', '', 'dessin');
  e.setAttribute('aria-hidden', 'true');
  e.append(creer('i'));
  return e;
};

function carte(c) {
  const article = creer('article');
  const statut = creer('p', 'Recherche…', 'statut');
  statut.dataset.id = c.id;
  const associer = () => {
    fiche = c;
    $('erreur-association').textContent = '';
    $('association').showModal();
  };
  const natif = async () => { dire(''); if (c.associee) dire(await window.salon.natif(c.id)); else associer(); };
  const jouer = bouton('JOUER', chiakiActif ? async () => { dire(''); dire(await window.salon.jouer(c.id)); } : natif, 'principal jouer');

  const titre = creer('div', '', 'identite');
  titre.append(creer('h2', c.nom), creer('p', `${c.type.toUpperCase()}, ${c.ip}`, 'aide'), statut);
  const haut = creer('div', '', 'haut');
  haut.append(dessinConsole(), titre);

  // Réglages de la console visibles d'un coup d'œil.
  const reglages = creer('ul', '', 'reglages');
  const video = { h265: 'H.265', 'h265-hdr': 'H.265 HDR' }[c.codec] || 'H.264';
  for (const t of [(c.qualite || (c.type === 'ps5' ? '1080' : '720')) + 'p', video, c.micro ? 'Micro' : 'Sans micro', c.plein ? 'Plein écran' : 'Fenêtre']) reglages.append(creer('li', t));

  const actions = creer('div', '', 'secondaires');
  actions.append(...(chiakiActif ? [bouton(c.associee ? 'Jouer sans chiaki-ng (bêta)' : 'Associer (bêta, sans chiaki-ng)', natif)]
    : [bouton(c.associee ? 'Associer à nouveau' : 'Associer', associer)]),
  bouton('Modifier', () => ouvrirFiche(c)));
  article.append(haut, reglages, jouer, actions);
  return article;
}

// Aucune console : on dit quoi faire.
function accueilVide() {
  const bloc = creer('div', '', 'vide');
  bloc.append(dessinConsole(), creer('h2', 'Ajoute ta console'),
    creer('p', 'Allume-la, puis recherche-la sur le réseau. Tu peux aussi saisir son adresse IP à la main.', 'aide'));
  return bloc;
}

async function actualiserStatuts() {
  for (const e of tous('.statut')) {
    const s = await window.salon.statut(e.dataset.id);
    e.textContent = LIBELLES[s];
    e.dataset.etat = s.replace('-loin', '');
  }
}

async function rafraichir() {
  const etat = await window.salon.etat();
  consoles = etat.consoles;
  chiakiActif = etat.chiakiActif;
  for (const e of tous('.chiaki')) e.hidden = !chiakiActif;
  $('consoles').replaceChildren(...(consoles.length ? consoles.map(carte)
    : [accueilVide()]));
  const { exe, version, origine } = etat.chiaki;
  $('alerte').hidden = !chiakiActif || Boolean(exe);
  const sources = { choisi: 'choisi à la main', lanceur: `installé par le lanceur ${version}`, systeme: 'installé sur Windows' };
  $('chemin').textContent = exe ? `${exe} (${sources[origine]})` : 'chiaki-ng non trouvé';
  $('maj-auto').checked = etat.majAuto;
  $('version').textContent = `Salon Distant ${etat.version}`;
  actualiserStatuts();
}

// H.265 et HDR n'existent que sur PS5.
function choixCodec() {
  for (const e of tous('.ps5')) e.hidden = $('type').value !== 'ps5';
}
$('type').addEventListener('change', choixCodec);

function ouvrirFiche(c = { id: '', nom: '', ip: '', distante: '', type: 'ps5', plein: true }) {
  fiche = c;
  $('titre-fiche').textContent = c.id ? 'Modifier la console' : 'Ajouter une console';
  for (const champ of ['nom', 'ip', 'distante', 'type']) $(champ).value = c[champ] || '';
  $('plein').checked = c.plein;
  $('codec').value = c.codec || 'h264';
  $('micro').checked = Boolean(c.micro);
  $('qualite').value = c.qualite || (c.type === 'ps4' ? '720' : '1080');
  choixCodec();
  $('erreur').textContent = '';
  $('supprimer').hidden = !c.id;
  $('fiche').showModal();
}

$('formulaire').addEventListener('submit', async (e) => {
  e.preventDefault();
  const erreur = await window.salon.enregistrer({ id: fiche.id, nom: $('nom').value, ip: $('ip').value, distante: $('distante').value, type: $('type').value, plein: $('plein').checked, codec: $('codec').value, micro: $('micro').checked, qualite: $('qualite').value });
  $('erreur').textContent = erreur || '';
  if (!erreur) { $('fiche').close(); $('trouvees').replaceChildren(); rafraichir(); }
});
$('annuler').addEventListener('click', () => $('fiche').close());
$('supprimer').addEventListener('click', async () => {
  await window.salon.supprimer(fiche.id);
  $('fiche').close();
  rafraichir();
});
$('form-association').addEventListener('submit', async (e) => {
  e.preventDefault();
  $('erreur-association').textContent = 'Association en cours…';
  const erreur = await window.salon.associer({ id: fiche.id, compte: $('compte').value, pin: $('pin').value });
  $('erreur-association').textContent = erreur || '';
  if (!erreur) { $('association').close(); $('pin').value = ''; rafraichir(); }
});
$('annuler-association').addEventListener('click', () => $('association').close());
$('ajouter').addEventListener('click', () => ouvrirFiche());

$('chercher').addEventListener('click', async () => {
  dire('Recherche des consoles…');
  const trouvees = await window.salon.chercher();
  dire(trouvees.length ? '' : 'Aucune console trouvée. Vérifie qu’elle est sur le même réseau, allumée ou en veille.');
  $('trouvees').replaceChildren(...trouvees.map((t) => {
    const connue = consoles.find((c) => c.nom === t.nom);
    const libelle = `${connue ? 'Mettre à jour' : 'Ajouter'} ${t.nom} (${t.ip})`;
    return bouton(libelle, () => ouvrirFiche({ id: '', plein: true, ...connue, ...t }));
  }));
});

for (const b of tous('.ouvrir')) b.addEventListener('click', async () => { dire(''); dire(await window.salon.ouvrir()); });
for (const b of tous('.installer')) {
  b.addEventListener('click', async () => {
    for (const autre of tous('.installer')) autre.disabled = true;
    $('progres').hidden = false;
    $('progres').value = 0;
    dire('Téléchargement de chiaki-ng…');
    dire(await window.salon.installer());
    $('progres').hidden = true;
    for (const autre of tous('.installer')) autre.disabled = false;
    rafraichir();
  });
}
$('verifier').addEventListener('click', async () => { dire('Vérification…'); dire(await window.salon.verifier()); });
$('choisir').addEventListener('click', async () => { await window.salon.choisir(); rafraichir(); });

for (const onglet of tous('nav button')) {
  onglet.addEventListener('click', () => {
    for (const autre of tous('nav button')) autre.removeAttribute('aria-current');
    onglet.setAttribute('aria-current', 'page');
    for (const page of tous('main section')) page.hidden = page.id !== onglet.dataset.page;
  });
}

window.salon.progres((p) => { $('progres').hidden = p >= 100; $('progres').value = p; });
$('maj-auto').addEventListener('change', () => window.salon['maj-auto']($('maj-auto').checked));
$('maj').addEventListener('click', async () => {
  $('maj').disabled = true;
  dire('Recherche d’une mise à jour…');
  dire(await window.salon.maj());
  $('progres').hidden = true;
  $('maj').disabled = false;
});
window.salon.fin((texte) => { dire(texte); actualiserStatuts(); });
setInterval(() => { if (document.hasFocus() && !$('accueil').hidden) actualiserStatuts(); }, 15000);

// Manette : la croix ou le stick déplacent la sélection, A valide, B revient.
let avant = {};
function deplacer(sens) {
  const zone = document.querySelector('dialog[open]') || document;
  const elements = [...zone.querySelectorAll('button, input, select')].filter((e) => e.offsetParent !== null && !e.disabled);
  if (!elements.length) return;
  const i = elements.indexOf(document.activeElement);
  elements[i < 0 ? 0 : (i + sens + elements.length) % elements.length].focus();
}

function lireManette() {
  const m = [...navigator.getGamepads()].find(Boolean);
  if (m) {
    const appuye = (n) => Boolean(m.buttons[n] && m.buttons[n].pressed);
    const maintenant = {
      precedent: appuye(12) || appuye(14) || m.axes[0] < -0.6 || m.axes[1] < -0.6,
      suivant: appuye(13) || appuye(15) || m.axes[0] > 0.6 || m.axes[1] > 0.6,
      valider: appuye(0),
      retour: appuye(1),
    };
    const nouveau = (k) => maintenant[k] && !avant[k];
    // Pendant une partie, la fenêtre n'a pas le focus : on ignore la manette.
    if (document.hasFocus()) {
      if (nouveau('precedent')) deplacer(-1);
      if (nouveau('suivant')) deplacer(1);
      if (nouveau('valider') && document.activeElement) document.activeElement.click();
      if (nouveau('retour')) { const ouvert = document.querySelector('dialog[open]'); if (ouvert) ouvert.close(); else document.querySelector('nav button').click(); }
    }
    avant = maintenant;
  }
  requestAnimationFrame(lireManette);
}

rafraichir();
lireManette();
