// Manettes PlayStation via WebHID : vibrations, gâchettes adaptatives, pavé tactile au doigt et
// voyant du micro. Les autres manettes vibrent par l'API Gamepad.
// Formats des rapports : pilote hid-playstation de Linux et chiaki-ng (controllermanager.cpp).
const peripheriques = (() => {
  const SONY = 0x054c;
  const DUALSENSE = [0x0ce6, 0x0df2];
  const DUALSHOCK4 = [0x05c4, 0x09cc, 0x0ba0];
  const api = { etat: null, doigts: [null, null], surChangement: () => {}, surBoutonMicro: () => {} };
  let appareil = null;
  let genre = ''; // 'ds5' ou 'ds4'
  let bluetooth = false;
  let ancienVibreur = false; // DualSense au micrologiciel antérieur à 2.24
  let sequence = 0;
  let boutonMicro = false;

  function crc32(octets) {
    let c = 0xffffffff;
    for (const o of octets) {
      c ^= o;
      for (let i = 0; i < 8; i++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
    }
    return (c ^ 0xffffffff) >>> 0;
  }

  // En Bluetooth, le rapport se termine par un CRC qui couvre aussi un préfixe et son numéro.
  function signer(numero, donnees) {
    const n = donnees.length - 4;
    new DataView(donnees.buffer).setUint32(n, crc32([0xa2, numero, ...donnees.subarray(0, n)]), true);
    return donnees;
  }

  const envoyer = (numero, donnees) => appareil.sendReport(numero, donnees).catch(() => {});

  // Partie commune du rapport de sortie DualSense (47 octets).
  function ds5(commun) {
    if (!bluetooth) return envoyer(0x02, commun);
    const d = new Uint8Array(77);
    d[0] = (sequence = (sequence + 1) & 0xf) << 4;
    d[1] = 0x10;
    d.set(commun, 2);
    return envoyer(0x31, signer(0x31, d));
  }

  function vibrer(gauche, droite) {
    if (!appareil) {
      const moteur = [...navigator.getGamepads()].find(Boolean)?.vibrationActuator;
      if (!moteur) return;
      if (!gauche && !droite) return moteur.reset().catch(() => {});
      return moteur.playEffect('dual-rumble', { duration: 5000, strongMagnitude: gauche / 255, weakMagnitude: droite / 255 }).catch(() => {});
    }
    if (genre === 'ds5') {
      const c = new Uint8Array(47);
      c[0] = ancienVibreur ? 0x03 : 0x02;
      if (!ancienVibreur) c[38] = 0x04;
      c[2] = ancienVibreur ? droite >> 1 : droite;
      c[3] = ancienVibreur ? gauche >> 1 : gauche;
      return ds5(c);
    }
    if (!bluetooth) {
      const d = new Uint8Array(31);
      d[0] = 0x01;
      d[3] = droite;
      d[4] = gauche;
      return envoyer(0x05, d);
    }
    const d = new Uint8Array(77);
    d[0] = 0xc0;
    d[2] = 0x01;
    d[5] = droite;
    d[6] = gauche;
    return envoyer(0x11, signer(0x11, d));
  }

  // effet : { typeGauche, typeDroite, gauche: 10 octets, droite: 10 octets }
  function gachettes(effet) {
    if (!appareil || genre !== 'ds5') return;
    const c = new Uint8Array(47);
    c[0] = 0x0c;
    c[10] = effet.typeDroite;
    c.set(effet.droite.slice(0, 10), 11);
    c[21] = effet.typeGauche;
    c.set(effet.gauche.slice(0, 10), 22);
    ds5(c);
  }

  function voyantMicro(coupe) {
    if (!appareil || genre !== 'ds5') return;
    const c = new Uint8Array(47);
    c[1] = 0x03;
    c[8] = coupe ? 1 : 0;
    c[9] = coupe ? 0x08 : 0;
    ds5(c);
  }

  function doigt(vue, debut, hauteur) {
    const contact = vue.getUint8(debut);
    if (contact & 0x80) return null;
    const a = vue.getUint8(debut + 1);
    const b = vue.getUint8(debut + 2);
    const c = vue.getUint8(debut + 3);
    return { id: contact & 0x7f, x: (a | ((b & 0x0f) << 8)) / 1919, y: ((b >> 4) | (c << 4)) / (hauteur - 1) };
  }

  // En Bluetooth, les rapports complets ne sont plus compris par l'API Gamepad :
  // boutons et sticks sont donc lus ici.
  function commandes(vue, base) {
    const ds = genre === 'ds5';
    const octet = (i) => vue.getUint8(base + i);
    const [a, b, c] = ds ? [octet(7), octet(8), octet(9)] : [octet(4), octet(5), octet(6)];
    const boutons = { l2: octet(ds ? 4 : 7), r2: octet(ds ? 5 : 8) };
    const appui = (nom, oui) => { if (oui) boutons[nom] = 255; };
    const croix = a & 0x0f; // 0 = haut, puis dans le sens des aiguilles ; 8 = rien
    appui('haut', croix === 7 || croix === 0 || croix === 1);
    appui('droite', croix >= 1 && croix <= 3);
    appui('bas', croix >= 3 && croix <= 5);
    appui('gauche', croix >= 5 && croix <= 7);
    ['carre', 'croix', 'rond', 'triangle'].forEach((n, i) => appui(n, a & (0x10 << i)));
    ['l1', 'r1'].forEach((n, i) => appui(n, b & (1 << i)));
    ['partage', 'options', 'l3', 'r3'].forEach((n, i) => appui(n, b & (0x10 << i)));
    appui('ps', c & 0x01);
    appui('pave', c & 0x02);
    const sticks = [0, 1, 2, 3].map((i) => {
      const v = Math.max(-1, (octet(i) - 128) / 127);
      return Math.abs(v) < 0.08 ? 0 : Math.round(v * 32767);
    });
    return { sticks, boutons };
  }

  function lire({ reportId, data }) {
    let debut;
    if (genre === 'ds5') {
      if (reportId === 0x31) debut = 1;
      else if (reportId === 0x01 && data.byteLength >= 63) debut = 0;
      else return;
      api.etat = commandes(data, debut);
      api.doigts = [doigt(data, debut + 32, 1080), doigt(data, debut + 36, 1080)];
      const appuye = Boolean(data.getUint8(debut + 9) & 0x04);
      if (appuye && !boutonMicro) api.surBoutonMicro();
      boutonMicro = appuye;
    } else {
      if (reportId === 0x11) debut = 36;
      else if (reportId === 0x01 && data.byteLength >= 42) debut = 34;
      else return;
      api.etat = commandes(data, debut - 34);
      api.doigts = [doigt(data, debut, 942), doigt(data, debut + 4, 942)];
    }
    api.surChangement();
  }

  async function ouvrir(d) {
    if (appareil || d.vendorId !== SONY) return;
    const type = DUALSENSE.includes(d.productId) ? 'ds5' : DUALSHOCK4.includes(d.productId) ? 'ds4' : '';
    if (!type) return;
    try { if (!d.opened) await d.open(); } catch { return; }
    appareil = d;
    genre = type;
    const rapportBt = type === 'ds5' ? 0x31 : 0x11;
    bluetooth = d.collections.some((c) => c.outputReports.some((r) => r.reportId === rapportBt));
    d.addEventListener('inputreport', lire);
    try {
      // En Bluetooth, lire l'étalonnage fait passer la manette aux rapports complets (avec le pavé).
      if (bluetooth) await d.receiveFeatureReport(type === 'ds5' ? 0x05 : 0x02);
      if (type === 'ds5' && d.productId === 0x0ce6) {
        const v = await d.receiveFeatureReport(0x20);
        const version = v.byteLength >= 46 ? v.getUint16(44, true) : 0;
        ancienVibreur = version !== 0 && version < 0x0224;
      }
    } catch { /* la manette reste utilisable */ }
  }

  window.brancherManette = async () => {
    if (!navigator.hid) return;
    for (const d of await navigator.hid.getDevices()) await ouvrir(d);
    if (!appareil) {
      for (const d of await navigator.hid.requestDevice({ filters: [{ vendorId: SONY }] })) await ouvrir(d);
    }
  };
  navigator.hid?.addEventListener('connect', (e) => ouvrir(e.device));
  navigator.hid?.addEventListener('disconnect', (e) => {
    if (e.device !== appareil) return;
    appareil = null;
    api.etat = null;
    api.doigts = [null, null];
  });
  // En quittant : moteurs arrêtés et gâchettes relâchées.
  addEventListener('pagehide', () => {
    vibrer(0, 0);
    gachettes({ typeGauche: 0x05, typeDroite: 0x05, gauche: new Uint8Array(10), droite: new Uint8Array(10) });
    voyantMicro(false);
  });

  window.partie.vibration(({ gauche, droite }) => vibrer(gauche, droite));
  window.partie.gachettes(gachettes);
  api.voyantMicro = voyantMicro;
  return api;
})();
