// Schéma du trajet : les mêmes réglages que l'application (partie.js), à la maison ou à distance.
const trajet = document.querySelector('.trajet');
const boutons = trajet.querySelectorAll('button');
for (const bouton of boutons) {
  bouton.addEventListener('click', () => {
    const loin = bouton.dataset.lieu === 'loin';
    trajet.dataset.lieu = bouton.dataset.lieu;
    for (const b of boutons) b.setAttribute('aria-pressed', String(b === bouton));
    document.getElementById('ou').textContent = loin ? 'où que tu sois' : 'sur le même réseau';
    document.getElementById('debit').textContent = `Image en 720p, 60 images par seconde, jusqu'à ${loin ? 5 : 10} Mbit/s.`;
  });
}
