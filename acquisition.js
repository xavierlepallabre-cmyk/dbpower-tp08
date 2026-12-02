'use strict';
// Acquisition en lecture seule (banc réel) ou simulation. Aucune commande n'est envoyée au banc.

const BANC_URL = 'http://192.168.0.254:5000/data';
const viaRelais = location.protocol.startsWith('http') && location.port === '8766';

function parseBanc(d) {
  const ok = x => typeof x === 'number' && Number.isFinite(x);
  if (!d || !Array.isArray(d.vis) || d.vis.length !== 8 || !d.vis.every(ok) || !ok(d.joint)) {
    throw Error('Réponse du banc invalide : 8 efforts et un joint attendus');
  }
  return [...d.vis, d.joint];
}

// Simulateur pédagogique : lois arbitraires, efforts en daN.
const simulateur = {
  charges: Array(8).fill(0),
  cibles: Array(8).fill(0),
  desserrer() { this.charges.fill(0); this.cibles.fill(0); },
  serrer(vis, couple) {
    const i = vis - 1;
    const cible = Math.min(8000, couple * 75) * (1 + (Math.random() - 0.5) * 0.06);
    const gain = Math.max(0, cible - this.cibles[i]);
    this.cibles[i] += gain;
    for (let j = 0; j < 8; j++) {
      if (j === i) continue;
      const d = Math.min(Math.abs(i - j), 8 - Math.abs(i - j));
      this.cibles[j] = Math.max(0, this.cibles[j] - gain * 0.06 / d);
    }
  },
  lire() {
    for (let i = 0; i < 8; i++) this.charges[i] += (this.cibles[i] - this.charges[i]) * 0.6;
    const vis = this.charges.map((c, i) => 500 + i * 18 + c + (Math.random() - 0.5) * 2);
    const total = this.charges.reduce((s, c) => s + c, 0);
    return [...vis, 0.63 - total * 0.000003];
  }
};

const acquisition = {
  source: 'real',
  actif: false,
  generation: 0,
  derniere: null,      // {raw, t (ms), ok}
  historique: [],      // dernières mesures valides
  erreur: '',
  valides: 0,
  tentatives: 0,
  ecouteurs: [],
  demarrer(source) {
    this.arreter();
    this.source = source;
    this.actif = true;
    this.generation++;
    this.derniere = null;
    this.historique = [];
    this.valides = this.tentatives = 0;
    this.boucle(this.generation);
  },
  arreter() { this.actif = false; this.generation++; clearTimeout(this.timer); },
  async boucle(g) {
    if (!this.actif || g !== this.generation) return;
    const debut = performance.now();
    let raw = null;
    this.tentatives++;
    try {
      if (this.source === 'sim') raw = simulateur.lire();
      else {
        const ctrl = new AbortController();
        const to = setTimeout(() => ctrl.abort(), 3000);
        try {
          const r = await fetch(viaRelais ? '/api/data' : BANC_URL,
            // targetAddressSpace : depuis une page https (tablette), Chrome demande l'autorisation
            // « réseau local » et accepte alors la lecture du banc en http (Local Network Access).
            {method: 'GET', cache: 'no-store', credentials: 'omit', redirect: 'error', signal: ctrl.signal,
             ...(location.protocol === 'https:' ? {targetAddressSpace: 'local'} : {})});
          if (!r.ok) throw Error('HTTP ' + r.status);
          raw = parseBanc(await r.json());
        } finally { clearTimeout(to); }
      }
      this.erreur = '';
    } catch (e) {
      this.erreur = e.name === 'AbortError' ? 'pas de réponse du banc'
        : /Failed to fetch|NetworkError|Load failed/i.test(e.message)
          ? (location.protocol === 'https:' ? 'banc injoignable (Wi-Fi du banc ? accès au réseau local autorisé ?)' : 'banc injoignable (Wi-Fi du banc ?)')
          : (e.message || String(e));
    }
    if (!this.actif || g !== this.generation) return;
    if (raw) {
      this.valides++;
      this.derniere = {raw, t: Date.now(), ok: true};
      this.historique.push(this.derniere);
      if (this.historique.length > 20) this.historique.shift();
    } else if (this.derniere) this.derniere = {...this.derniere, ok: false};
    this.ecouteurs.forEach(f => f());
    this.timer = setTimeout(() => this.boucle(g), Math.max(0, 1000 - (performance.now() - debut)));
  },
  fraiche() { return !!(this.derniere && this.derniere.ok && Date.now() - this.derniere.t < 2500); }
};
