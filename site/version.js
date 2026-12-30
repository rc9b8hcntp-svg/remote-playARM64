// Pointe les liens sur les fichiers de la dernière version ; sinon ils restent sur la page des releases.
fetch('https://api.github.com/repos/rc9b8hcntp-svg/remote-playARM64/releases/latest')
  .then((r) => (r.ok ? r.json() : Promise.reject()))
  .then(({ tag_name: version, assets, published_at: date }) => {
    // Une version publiée après l'ajout des nouvelles fonctions les contient.
    if (new Date(date) > new Date('2026-12-30T08:05:00Z')) {
      for (const e of document.querySelectorAll('.neuf, #bientot')) e.hidden = true;
    }
    for (const [id, motif] of [['installeur', /Setup.*\.exe$/], ['portable', /Portable.*\.exe$/]]) {
      const fichier = assets.find((a) => motif.test(a.name));
      if (fichier) document.getElementById(id).href = fichier.browser_download_url;
    }
    document.getElementById('version').textContent = `Version ${version.replace(/^v/, '')}`;
  })
  .catch(() => {});
