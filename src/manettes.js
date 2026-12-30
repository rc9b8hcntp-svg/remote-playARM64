// Les manettes PlayStation passent devant les autres (manettes virtuelles, Xbox…),
// et l'écran d'accueil indique celle qui est détectée.
(() => {
  const lire = navigator.getGamepads.bind(navigator);
  const sony = (m) => /054c|dualsense|dualshock/i.test(m.id);
  navigator.getGamepads = () => [...lire()].filter(Boolean).sort((a, b) => sony(b) - sony(a));

  const pied = document.querySelector('footer');
  if (!pied) return; // fenêtre de jeu
  const etat = document.createElement('p');
  etat.className = 'aide';
  etat.setAttribute('role', 'status');
  pied.prepend(etat);

  function nom({ id }) {
    if (/0ce6|0df2|dualsense/i.test(id)) return 'DualSense';
    if (/05c4|09cc|0ba0|dualshock/i.test(id)) return 'DualShock 4';
    return id.replace(/\s*\(.*\)/, '');
  }
  function actualiser() {
    const m = navigator.getGamepads()[0];
    const texte = m ? `Manette détectée : ${nom(m)}` : 'Manette : branche-la puis appuie sur un bouton';
    if (etat.textContent !== texte) etat.textContent = texte;
  }
  actualiser();
  setInterval(actualiser, 500);
})();
