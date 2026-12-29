const $ = (id) => document.getElementById(id);
const reglages = () => ({ nom: $('nom').value, ip: $('ip').value, plein: $('plein').checked });
const montrerChemin = (exe) => { $('chemin').textContent = exe || 'chiaki-ng non trouvé'; };

window.salon.lire().then((c) => {
  $('nom').value = c.nom;
  $('ip').value = c.ip;
  $('plein').checked = c.plein;
  montrerChemin(c.exe);
});

async function agir(action) {
  $('message').textContent = '';
  $('message').textContent = (await action()) || '';
  montrerChemin((await window.salon.lire()).exe);
}

$('formulaire').addEventListener('submit', (e) => { e.preventDefault(); agir(() => window.salon.jouer(reglages())); });
$('ouvrir').addEventListener('click', () => agir(window.salon.ouvrir));
$('choisir').addEventListener('click', () => agir(async () => { await window.salon.choisir(); }));
for (const id of ['nom', 'ip', 'plein']) $(id).addEventListener('change', () => window.salon.sauver(reglages()));
