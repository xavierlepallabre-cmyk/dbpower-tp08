'use strict';
// DBPower · TP08 — parcours élève guidé. Lecture seule du banc.

const $ = id => document.getElementById(id);
const METHODES = {
  rond:   {nom: 'En tournant en rond', court: 'En rond', ordre: [1, 2, 3, 4, 5, 6, 7, 8]},
  hasard: {nom: 'Au hasard (tiré au sort)', court: 'Au hasard', ordre: null},
  croix:  {nom: 'En croix', court: 'En croix', ordre: [1, 5, 3, 7, 2, 6, 4, 8]},
  etoile: {nom: 'En étoile', court: 'En étoile', ordre: [1, 4, 7, 2, 5, 8, 3, 6]}
};
const ESSAIS = ['rond', 'hasard', 'croix', 'etoile'];
const PALIERS = [30, 70, 100];
const ETAPES = [
  ['prep', 'Préparation', '1'], ['stopA', 'STOP A · visa enseignant', 'A'],
  ['e1', 'Essai 1 · En rond', '1'], ['e2', 'Essai 2 · Au hasard', '2'], ['e3', 'Essai 3 · En croix', '3'],
  ['e4', 'Essai 4 · En étoile', '4'], ['stopB', 'STOP B · visa enseignant', 'B'], ['e5', 'Essai 5 · Paliers', '5'],
  ['exploit', 'Exploitation', 'E'], ['stopC', 'STOP C · fin du TP', 'C']
];
// Page en https (tablette, GitHub Pages) : Chrome demande l'autorisation « réseau local » avant de lire le banc.
const TABLETTE = location.protocol === 'https:';
// Application Android (APK) : la page tourne dans une WebView qui fournit window.DBPowerAndroid.
const ANDROID = typeof window.DBPowerAndroid === 'object' && window.DBPowerAndroid !== null;
const CLE_SESSION = 'TP08.session', CLE_REGLAGES = 'TP08.reglages', CLE_ARCHIVES = 'TP08.archives';
const SEUIL_STABLE = 0.0015;   // mm, variation maximale sur 3 mesures
const SEUIL_MOUVEMENT = 0.002; // mm, allongement minimal attendu pour la vis serrée

// ---------- Utilitaires ----------
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
const fin = x => typeof x === 'number' && Number.isFinite(x);
const f3 = v => fin(v) ? (Math.abs(v) < 0.0005 ? 0 : v).toFixed(3).replace('.', ',') : '—';
const r3 = v => Math.round(v * 1000) / 1000; // valeurs telles que lues par l'élève
const f1 = v => fin(v) ? v.toFixed(1).replace('.', ',') : '—';
const f0 = v => fin(v) ? Math.round(v).toLocaleString('fr-FR') : '—';
const nombre = s => { const n = Number(String(s ?? '').trim().replace(',', '.')); return String(s ?? '').trim() && Number.isFinite(n) ? n : null; };
const heure = t => { const d = new Date(t); return String(d.getHours()).padStart(2, '0') + ' h ' + String(d.getMinutes()).padStart(2, '0'); };
const lire = (cle, defaut) => { try { const v = JSON.parse(localStorage.getItem(cle)); return v ?? defaut; } catch { return defaut; } };
let erreurSauvegarde = '';
const ecrire = (cle, v) => { try { localStorage.setItem(cle, JSON.stringify(v)); erreurSauvegarde = ''; } catch (e) { erreurSauvegarde = e.message; } };

let R = Object.assign({code: 'TP08', codeModifie: false, coef: 0.00003175, tol: 0.005}, lire(CLE_REGLAGES, {}));
let S = lire(CLE_SESSION, null);
let alerte = null; // alerte en attente sur une étape de serrage
let pourProf = false; // valeurs de contrôle visibles au STOP B
let surAccueil = true; // l'application s'ouvre toujours sur l'accueil

function sauver() { if (S) ecrire(CLE_SESSION, S); }
function journal(msg) { if (S) { S.journal.push({t: Date.now(), msg}); } }

function nouvelleSession(apprentis, source) {
  if (S) { const a = lire(CLE_ARCHIVES, []); a.push(S); ecrire(CLE_ARCHIVES, a.slice(-30)); }
  S = {version: 1, id: new Date().toISOString().replace(/[:.]/g, '-'), cree: Date.now(), source, apprentis,
    coupleFinal: '', etape: 'prep', essai: 0, hasard: null, zero: null, zeros: [], essais: [],
    stopB: {etendues: ['', '', '', ''], ordre: '', paliers: ['', '', '']}, ordre5: null,
    visas: {}, reprises: [], resultats: null, journal: []};
  journal('Début de session · ' + (source === 'sim' ? 'simulation' : 'banc réel'));
  sauver();
}

// ---------- Mesures dérivées ----------
function allongements(raw) {
  if (!raw || !S?.zero) return null;
  return raw.slice(0, 8).map((v, i) => (v - S.zero[i]) * R.coef);
}
function effortsRelatifs(raw) { return raw && S?.zero ? raw.slice(0, 8).map((v, i) => v - S.zero[i]) : null; }
function actuel() { return acquisition.fraiche() ? acquisition.derniere.raw : null; }
function stable(vis) {
  const h = acquisition.historique.slice(-3);
  if (h.length < 3 || !S.zero) return false;
  const vals = h.map(m => (m.raw[vis - 1] - S.zero[vis - 1]) * R.coef);
  return Math.max(...vals) - Math.min(...vals) < SEUIL_STABLE;
}
function toutStable() { for (let v = 1; v <= 8; v++) if (!stable(v)) return false; return true; }
function indicateurs(brut) {
  if (!brut) return null;
  const a = brut.map(r3); // calcul sur les valeurs affichées, comme sur le dossier
  const moy = a.reduce((s, x) => s + x, 0) / 8;
  let min = 0, max = 0;
  a.forEach((x, i) => { if (x < a[min]) min = i; if (x > a[max]) max = i; });
  const et = a[max] - a[min];
  return {moy, min: a[min], minV: min + 1, max: a[max], maxV: max + 1, et, rel: moy > 0 ? 100 * et / moy : null};
}
function ordreDe(m) { return m === 'hasard' ? S.hasard?.ordre : METHODES[m].ordre; }
function essaiCourant() { return S.essais[S.essai]; }
function etapesSerrage(e) { return e.paliers.flatMap((pct, p) => e.ordre.map(vis => ({passe: p + 1, pct, vis}))); }
function coupleDe(pct) { const c = nombre(S.coupleFinal); return c ? c * pct / 100 : null; }
function roles(n) {
  const [a1, a2] = S.apprentis;
  if (!a2) return {op: a1, ctrl: a1};
  return n % 2 === 1 ? {op: a1, ctrl: a2} : {op: a2, ctrl: a1};
}

// ---------- Bride ----------
function bride({vals = null, etats = null, rangs = null}) {
  const cx = 330, cy = 210;
  let g = '<svg viewBox="0 0 620 420" role="img" aria-label="Bride vue de dessus, vis 1 en haut, sens horaire">' +
    '<rect x="6" y="120" width="64" height="64" rx="10" fill="#EDE6DC" stroke="#B9AD9E"/>' +
    '<text x="38" y="112" text-anchor="middle" font-size="13" fill="#5B6680">Vérin</text>' +
    '<path d="M70 152 H200" stroke="#B9AD9E" stroke-width="8"/>' +
    `<circle cx="${cx}" cy="${cy}" r="165" fill="#F1ECE5" stroke="#CFC4B6" stroke-width="2"/>` +
    `<circle cx="${cx}" cy="${cy}" r="86" fill="#FBF7F2" stroke="#CFC4B6" stroke-width="2"/>`;
  for (let i = 0; i < 8; i++) {
    const a = i * Math.PI / 4, s = Math.sin(a), c = Math.cos(a);
    const x = cx + 126 * s, y = cy - 126 * c, lx = cx + 200 * s, ly = cy - 194 * c + 6;
    const etat = etats?.[i] ?? 'none';
    const fond = {done: '#1C3D8A', now: '#EE8A52', todo: '#DCD3C7', none: '#DCD3C7', rang: '#EE8A52'}[etat];
    const encre = etat === 'todo' || etat === 'none' ? '#1B2540' : '#FFFFFF';
    if (etat === 'now') g += `<circle cx="${x}" cy="${y}" r="36" fill="none" stroke="#EE8A52" stroke-width="4"/>`;
    g += `<circle cx="${x}" cy="${y}" r="26" fill="${fond}"/>`;
    if (rangs) {
      g += `<text x="${x}" y="${y - 6}" text-anchor="middle" font-size="11" fill="${encre}">V${i + 1}</text>` +
        `<text x="${x}" y="${y + 13}" text-anchor="middle" font-size="18" font-weight="700" fill="${encre}">${rangs[i] ?? ''}</text>`;
    } else {
      g += `<text x="${x}" y="${y + 6}" text-anchor="middle" font-size="16" font-weight="700" fill="${encre}">V${i + 1}</text>`;
    }
    if (vals) g += `<text x="${lx}" y="${ly}" text-anchor="middle" font-size="${etat === 'now' ? 19 : 17}" font-weight="700" fill="${etat === 'now' ? '#A6501E' : '#1B2540'}">${f3(vals[i])}</text>`;
  }
  return g + '</svg>';
}

// ---------- Barre latérale ----------
function cleCourante() {
  if (!S) return null;
  return S.etape === 'essai' ? 'e' + (S.essai + 1) : S.etape;
}
function renderNav() {
  const cle = cleCourante();
  const idx = ETAPES.findIndex(e => e[0] === cle);
  const fini = S?.etape === 'fin';
  $('steps').innerHTML = S && !surAccueil ? ETAPES.map(([id, label, dot], i) => {
    const cls = fini || i < idx ? 'done' : i === idx ? 'current' : '';
    return `<li class="${cls}"><span class="dot">${cls === 'done' ? '✓' : dot}</span><span class="lbl">${esc(label)}</span></li>`;
  }).join('') : '';
  $('who').textContent = S && !surAccueil ? 'TP08 · ' + S.apprentis.filter(Boolean).join(' et ') : 'Serrage contrôlé et allongement des vis';
  document.body.classList.toggle('sim', !!S && S.source === 'sim' && !surAccueil);
}
function renderConn() {
  const c = $('conn');
  if (!acquisition.actif) { c.className = ''; c.lastElementChild.textContent = 'Aucune mesure'; return; }
  const ok = acquisition.fraiche();
  c.className = ok ? (acquisition.source === 'sim' ? 'sim' : 'ok') : 'bad';
  c.lastElementChild.textContent = acquisition.source === 'sim'
    ? (ok ? 'Simulation · mesures fictives' : 'Simulation…')
    : ok ? 'Banc réel · mesures reçues' : 'Banc : ' + (acquisition.erreur || 'en attente');
}

// ---------- Écrans ----------
let live = null; // mise à jour légère de l'écran courant à chaque mesure

function render() {
  alerte = alerte && S?.etape === 'essai' ? alerte : null;
  renderNav();
  renderConn();
  live = null;
  const ecrans = {accueil: vAccueil, prep: vPrep, stopA: () => vStop('A'), essai: vEssai, stopB: () => vStop('B'),
    exploit: vExploit, stopC: () => vStop('C'), fin: vFin};
  $('main').innerHTML = (surAccueil || !S ? vAccueil : ecrans[S.etape] || vAccueil)() +
    (erreurSauvegarde ? `<div class="note bad">Sauvegarde locale impossible : ${esc(erreurSauvegarde)}. Exportez la session depuis l’espace professeur.</div>` : '');
  live?.();
  window.scrollTo(0, 0);
}

function vAccueil() {
  const enCours = S && S.etape !== 'fin' ? S : null;
  const src = vAccueil.source || 'real';
  return `
  <div><h1>Bonjour ! Que voulez-vous faire ?</h1><p class="sub">DBPower vous guide étape par étape, en suivant votre dossier.</p></div>
  ${enCours ? `<div class="card hot"><div class="spread"><div><h2>TP en cours sur ce poste</h2>
    <span class="muted">${esc(enCours.apprentis.filter(Boolean).join(' et '))} · commencé à ${heure(enCours.cree)} · ${enCours.source === 'sim' ? 'simulation' : 'banc réel'}</span></div>
    <button class="btn orange" data-act="reprendre">Reprendre là où nous en étions</button></div></div>` : ''}
  <div class="card"><h2>Choisir le TP</h2>
    <div class="grid2">
      <div class="choice sel"><span class="row"><span class="badge warn">TP08</span><b>Serrage contrôlé et allongement des vis</b></span><span class="muted">5 essais · 3 points d’arrêt · 4 h · en binôme</span></div>
      <div class="choice" style="opacity:.55"><span class="row"><span class="badge">TP09</span><b>Compression du joint central</b></span><span class="muted">Bientôt disponible</span></div>
    </div>
    <div class="grid2">
      <label class="field">Apprenti 1<input id="a1" placeholder="Prénom Nom" autocomplete="off"></label>
      <label class="field">Apprenti 2 (laisser vide si seul)<input id="a2" placeholder="Prénom Nom" autocomplete="off"></label>
    </div>
    <div class="row"><span class="muted">Source des mesures :</span>
      <button class="btn ${src === 'real' ? '' : 'ghost'}" data-act="source" data-v="real">Banc réel</button>
      <button class="btn ${src === 'sim' ? 'orange' : 'ghost'}" data-act="source" data-v="sim">Simulation</button>
      <span class="muted small">${src === 'sim' ? 'Mesures fictives, pour s’entraîner sans le banc.' : ANDROID ? 'Tablette connectée au Wi-Fi du banc.' : TABLETTE ? 'Tablette sur le Wi-Fi du banc. Si Chrome demande l’accès aux appareils du réseau local, répondez « Autoriser ».' : 'Le banc doit être allumé, PC sur son Wi-Fi.'}</span></div>
    ${enCours ? '<p class="small muted">Commencer un nouveau TP range le TP en cours dans les archives (espace professeur).</p>' : ''}
    <div class="row"><button class="btn big" data-act="commencer">Commencer le TP08</button><span id="msgAccueil" class="muted"></span></div>
  </div>
  <p class="small muted">DBPower lit les mesures du banc (GET /data, une fois par seconde). Il ne commande ni le serrage, ni le vérin, ni le Raspberry Pi.</p>
  <p class="attrib">Conception originale : Xavier Le Pallabre<br>Ressource pédagogique développée à titre personnel, avec l’assistance d’outils d’intelligence artificielle.<br>
  © 2026 Xavier Le Pallabre — Attribution de l’auteur original à conserver lors des réutilisations et adaptations, conformément à la licence applicable (CC BY-NC-SA 4.0).</p>`;
}

function vPrep() {
  const tire = !!S.hasard;
  const rangs = tire ? Array.from({length: 8}, (_, i) => S.hasard.ordre.indexOf(i + 1) + 1) : null;
  const chips = o => o.map(v => `<span>${v}</span>`).join('');
  return `
  <div><h1>Préparation · données et ordres de serrage <small>étape 1 et Q5</small></h1>
  <p class="sub">Les questions Q1 à Q4 se font sur le dossier papier. Ici : les données de l’essai et les quatre ordres de serrage.</p></div>
  <div class="card"><h2>Données de l’essai (recopiées du tableau)</h2>
    <div class="row">
      <label class="field">Nombre de vis<input class="inp" value="8" disabled style="width:110px"></label>
      <label class="field">Couple final (N·m)<input id="couple" inputmode="decimal" value="${esc(S.coupleFinal)}" style="width:170px"></label>
      <label class="field">Unité, résolution<input value="mm · 0,001 mm" disabled style="width:200px"></label>
    </div>
    <span class="small muted">L’allongement est calculé à partir de l’effort mesuré (zone élastique de la vis), compté depuis le point zéro.</span>
  </div>
  <div class="grid-wide">
    <div class="card">
      <h2>Essai 1 · ${METHODES.rond.nom}</h2><div class="chips">${chips(METHODES.rond.ordre)}</div>
      <div class="card hot" style="background:var(--warnbg)">
        <div class="spread"><h2>Essai 2 · ${METHODES.hasard.nom}</h2><span class="badge warn">${tire ? 'Tirage fait à ' + heure(S.hasard.t) : 'À tirer'}</span></div>
        <div class="chips">${tire ? S.hasard.ordre.map(v => `<span class="now">${v}</span>`).join('') : '<span class="unknown">?</span>'.repeat(8)}</div>
        ${tire ? '<span class="small" style="color:#7A3A12">Le tirage est enregistré. Seul l’enseignant peut le refaire.</span>'
          : '<button class="btn orange" data-act="tirer">Tirer l’ordre au sort</button>'}
      </div>
      <h2>Essai 3 · ${METHODES.croix.nom}</h2><div class="chips">${'<span class="unknown">?</span>'.repeat(8)}</div>
      <h2>Essai 4 · ${METHODES.etoile.nom}</h2><div class="chips">${'<span class="unknown">?</span>'.repeat(8)}</div>
      <div class="note">Les ordres en croix et en étoile, c’est à vous de les trouver (Q5). DBPower les affiche après le visa du point d’arrêt A.</div>
    </div>
    <div class="card"><h2>Ordre tiré, sur la bride</h2>
      <span class="muted small">Le chiffre dans chaque vis indique quand la serrer. Vérin à gauche, V1 en haut, sens horaire.</span>
      <div class="flange-wrap">${bride({rangs: rangs || Array(8).fill(''), etats: Array(8).fill(tire ? 'rang' : 'none')})}</div>
    </div>
  </div>
  <div class="spread"><span id="msgPrep" class="muted"></span>
    <button class="btn big" data-act="versStopA">Ordres recopiés · appeler l’enseignant (STOP A)</button></div>`;
}

const STOPS = {
  A: {titre: 'Point d’arrêt A · préparation', consigne: 'Aucun serrage avant l’accord de l’enseignant.',
    verifs: ['Vis repérées sur le schéma du dossier (A1)', 'Clé dynamométrique vérifiée et réglée (Q2)', 'Risques et parade contre le ripage (Q3)', 'Quatre ordres de serrage écrits (Q5)']},
  B: {titre: 'Point d’arrêt B · quatre essais faits', consigne: 'Ne commencez pas l’essai 5 avant le visa. En attendant, complétez vos calculs.',
    verifs: ['Les quatre séries complètes', 'L’ordre retenu, justifié par les étendues', 'Les couples des trois paliers']},
  C: {titre: 'Point d’arrêt C · fin du TP', consigne: 'Ne quittez pas le poste avant le visa.',
    verifs: ['Banc dans sa configuration de départ (A11)', 'Clé ramenée au minimum de son échelle et rangée, douilles rangées', 'Compte rendu Q16 complet']}
};
function vStop(x) {
  const st = STOPS[x];
  const reprise = S.reprises.filter(r => r.stop === x).at(-1);
  let eleve = '';
  if (x === 'A') {
    eleve = `<div class="card"><h2>Récapitulatif</h2>
      <p>Couple final : <b>${esc(S.coupleFinal)} N·m</b></p>
      ${ESSAIS.map((m, i) => `<div class="row"><span style="width:200px">Essai ${i + 1} · ${METHODES[m].court}</span><b>${ordreDe(m).join(' – ')}</b></div>`).join('')}
      <button class="btn ghost" data-act="retourPrep">Revenir à la préparation</button></div>`;
  } else if (x === 'B') {
    const b = S.stopB;
    eleve = `<div class="card"><h2>Q9 · Étendue de chaque essai <small class="muted">(max − min, en mm)</small></h2>
      <div class="row">${ESSAIS.map((m, i) => `<label class="field">${i + 1} · ${METHODES[m].court}<input data-bind="etendue" data-i="${i}" value="${esc(b.etendues[i])}" inputmode="decimal" style="width:130px"></label>`).join('')}</div>
      <label class="field">Ordre retenu pour l’essai 5<select data-bind="ordre5" style="width:240px"><option value="">Choisir…</option>${ESSAIS.map(m => `<option value="${m}" ${b.ordre === m ? 'selected' : ''}>${METHODES[m].court}</option>`).join('')}</select></label></div>
      <div class="card"><h2>Q10 · Couple à régler pour chaque palier <small class="muted">(N·m, couple final ${esc(S.coupleFinal)} N·m)</small></h2>
      <div class="row">${PALIERS.map((p, i) => `<label class="field">Palier ${i + 1} · ${p} %<input data-bind="palier" data-i="${i}" value="${esc(b.paliers[i])}" inputmode="decimal" style="width:130px"></label>`).join('')}</div>
      <span class="small muted">Vérifiez que chaque couple est dans la plage de votre clé. Vos réponses sont enregistrées avec le TP.</span></div>`;
  } else {
    eleve = `<div class="card"><h2>Avant d’appeler l’enseignant</h2><ul class="check">${st.verifs.map(v => `<li><span style="color:var(--orange)">●</span>${esc(v)}</li>`).join('')}</ul>
      <button class="btn ghost" data-act="imprimer">Imprimer le rapport du TP</button></div>`;
  }
  let controle = '';
  if (x === 'B' && pourProf) {
    const calc = ESSAIS.map((m, i) => indicateurs(S.essais[i]?.releve?.allong));
    const best = calc.reduce((b, c, i) => c && (b < 0 || c.et < calc[b].et) ? i : b, -1);
    controle = `<div class="note ok small">Valeurs DBPower · étendues : ${calc.map((c, i) => (i + 1) + ' : ' + f3(c?.et)).join(' · ')}<br>
      Plus faible étendue : <b>${best >= 0 ? METHODES[ESSAIS[best]].court : '—'}</b> · paliers : ${PALIERS.map(p => f1(coupleDe(p))).join(' / ')} N·m</div>`;
  }
  return `
  <div class="banner"><span class="stop">STOP</span><div><b>${st.titre} · appelez l’enseignant</b>${st.consigne}</div></div>
  ${reprise ? `<div class="note">À reprendre (${heure(reprise.t)}) : l’enseignant a demandé des corrections avant de continuer.</div>` : ''}
  <div class="grid-wide"><div style="display:flex;flex-direction:column;gap:16px">${eleve}</div>
    <div class="card prof"><h2>Réservé à l’enseignant</h2><span class="muted">L’enseignant vérifie :</span>
      <ul style="margin:0;padding-left:20px;display:flex;flex-direction:column;gap:6px">${st.verifs.map(v => `<li>${esc(v)}</li>`).join('')}</ul>
      ${x === 'B' ? `<button class="btn ghost" data-act="voirControle">${pourProf ? 'Masquer' : 'Voir'} les valeurs calculées par DBPower</button>${controle}` : ''}
      <div class="grid2" style="margin-top:auto"><button class="btn" data-act="visa" data-stop="${x}">Visa · autorisé</button>
        <button class="btn ghost" data-act="reprise" data-stop="${x}" style="color:var(--brick);border:2px solid var(--orange);font-weight:700">À reprendre</button></div>
    </div></div>`;
}

function tableauReleves() {
  const enCours = S.etape === 'essai' ? S.essai : -1;
  const lignes = [0, 1, 2, 3, 4].map(i => {
    const e = S.essais[i];
    const nom = i < 4 ? METHODES[ESSAIS[i]].court : 'Paliers' + (S.ordre5 ? ' (' + METHODES[S.ordre5].court.toLowerCase() + ')' : '');
    const cellules = e?.releve ? e.releve.allong.map(v => `<td>${f3(v)}</td>`).join('')
      : `<td colspan="8" class="muted">${i === enCours ? 'en cours' : '—'}</td>`;
    return `<tr class="${i === enCours ? 'cur' : ''}"><td>${i + 1} · ${nom}</td>${cellules}</tr>`;
  }).join('');
  return `<div class="card"><div class="spread"><h2>Tableau des relevés · allongement (mm)</h2><span class="small muted">à recopier dans le dossier réponses, dans l’ordre des numéros</span></div>
    <table><thead><tr><th>Essai</th>${[1, 2, 3, 4, 5, 6, 7, 8].map(v => `<th>V${v}</th>`).join('')}</tr></thead><tbody>${lignes}</tbody></table></div>`;
}

function vEssai() {
  const e = essaiCourant();
  const r = roles(e.n);
  const etapes = etapesSerrage(e);
  const k = e.pas.length;
  const multi = e.paliers.length > 1;
  const sous = multi ? 'trois passes : 30 %, 70 %, puis 100 % du couple final' : 'une seule passe, directement au couple final';
  let carte = '';

  if (e.phase === 'init') {
    if (!S.zero) {
      carte = `<h2>Avant l’essai · point zéro</h2>
        <p>La bride doit être <b>entièrement desserrée</b>. Le point zéro sert de référence : les allongements seront comptés à partir de cet état, pour tout le TP.</p>
        <button class="btn big" data-act="zero" id="btnZero">Prendre le point zéro</button>
        <span class="small muted" id="liveMsg"></span>`;
    } else {
      carte = `<h2>Avant l’essai · état initial (A2, Q6)</h2>
        <p>Toutes les vis doivent être revenues à l’état initial (écart inférieur à ${f3(R.tol)} mm).</p>
        <div id="liveInit"></div>
        <button class="btn big" data-act="commencerEssai" id="btnStart">Commencer l’essai ${e.n}</button>
        <div class="grid2"><button class="btn ghost" data-act="rezero">Remettre à zéro (procédure de la notice)</button>
        <button class="btn ghost" data-act="forcer">Commencer quand même (anomalie notée)</button></div>`;
    }
  } else if (e.phase === 'serrage') {
    const pas = etapes[k];
    const passe = etapes.filter(x => x.passe === pas.passe);
    const iDansPasse = passe.findIndex(x => x.vis === pas.vis);
    const couple = coupleDe(pas.pct);
    carte = `<span class="small" style="color:var(--brick);font-weight:700">${multi ? `PASSE ${pas.passe} SUR 3 · PALIER ${pas.pct} % · ` : ''}VIS ${iDansPasse + 1} SUR 8</span>
      <span class="big-instr">Serre la vis <em>V${pas.vis}</em></span>
      <div class="chips">${passe.map((x, i) => `<span class="${i < iDansPasse ? 'done' : i === iDansPasse ? 'now' : 'todo'}">${x.vis}</span>`).join('')}</div>
      <ul class="check">
        <li><span style="color:var(--ok)">✓</span>Clé réglée à <b>${f1(couple)} N·m</b>${multi ? '' : ' (couple final)'}</li>
        <li><span style="color:var(--orange)">●</span><span><b>${esc(r.op)}</b> (opérateur) : serre jusqu’au déclenchement, sans dépasser</span></li>
        <li id="liveStable"><span>○</span>Attendre que l’allongement de V${pas.vis} ne bouge plus</li>
        <li><span>○</span><span><b>${esc(r.ctrl)}</b> (contrôleur) : vérifie que c’est la bonne vis</span></li>
      </ul>
      ${alerte ? `<div class="note bad"><b>Vérifiez avant de continuer.</b> ${esc(alerte.texte)}
        <div class="row" style="margin-top:10px"><button class="btn" data-act="confirmerPas">Oui, V${pas.vis} est bien serrée</button><button class="btn ghost" data-act="annulerPas">Je vérifie</button></div></div>` : ''}
      ${S.source === 'sim' ? `<button class="btn ghost" data-act="simSerrer">Simulation : serrer V${pas.vis}</button>` : ''}
      <button class="btn big orange" data-act="pasSuivant" id="btnPas" ${alerte ? 'disabled' : ''}>V${pas.vis} serrée · ${k + 1 === etapes.length ? 'terminer le serrage' : 'vis suivante'}</button>
      <button class="btn ghost" data-act="anomalie">Signaler une anomalie</button>`;
  } else if (e.phase === 'releve') {
    carte = `<h2>Relevé de fin d’essai (A4${e.n === 5 ? ', A8' : ''})</h2>
      <p>Serrage terminé. Attendez que les valeurs ne bougent plus, puis enregistrez le relevé.</p>
      <div id="liveReleve" class="note">Mesures en cours…</div>
      <button class="btn big" data-act="enregistrerReleve" id="btnReleve">Enregistrer le relevé</button>`;
  } else if (e.phase === 'recopie') {
    carte = `<h2>Recopiez le relevé</h2>
      <p>Recopiez ces valeurs dans la <b>colonne ${e.n}</b> du tableau des relevés, dans l’ordre des numéros, sans les modifier.</p>
      <div style="overflow-x:auto"><table style="font-size:15px"><thead><tr><th></th>${e.releve.allong.map((_, i) => `<th>V${i + 1}</th>`).join('')}</tr></thead>
        <tbody><tr><td>mm</td>${e.releve.allong.map(v => `<td style="font-size:16px;font-weight:700">${f3(v)}</td>`).join('')}</tr>
        <tr><td class="small muted">daN</td>${effortsRelatifs(e.releve.raw).map(v => `<td class="small muted">${f0(v)}</td>`).join('')}</tr></tbody></table></div>
      <span class="small muted">Ligne mm : allongement · ligne daN : force, comptée depuis le point zéro.${e.n === 5 ? ' Pour Q11, relevez la force de la vis la plus allongée et de la moins allongée.' : ''}</span>
      <button class="btn big" data-act="recopie">Valeurs recopiées</button>`;
  } else if (e.phase === 'desserrage') {
    carte = `<h2>Desserrer et remettre à l’état initial (A5)</h2>
      <p>Desserrez <b>progressivement, en croix</b>, comme indiqué par la notice. Un desserrage brusque peut libérer d’un coup l’effort accumulé.</p>
      ${S.source === 'sim' ? '<button class="btn ghost" data-act="simDesserrer">Simulation : desserrer la bride</button>' : ''}
      <button class="btn big" data-act="essaiSuivant">Bride desserrée · ${e.n === 4 ? 'appeler l’enseignant (STOP B)' : 'essai ' + (e.n + 1)}</button>`;
  }

  const etats = Array(8).fill('none');
  if (e.phase === 'serrage') {
    const pas = etapes[k];
    etapes.filter(x => x.passe === pas.passe).forEach((x, i, arr) => {
      const iCur = arr.findIndex(y => y.vis === pas.vis);
      etats[x.vis - 1] = i < iCur ? 'done' : i === iCur ? 'now' : 'todo';
    });
  } else if (e.phase !== 'init') etats.fill('done');
  live = () => majEssai(e, etats);
  return `
  <div class="spread"><div><h1>Essai ${e.n} · ${METHODES[e.methode].nom} <small>${sous}</small></h1>
    <p class="sub">Ordre : ${e.ordre.join(' – ')} · ${r.op === r.ctrl ? 'Opérateur et contrôleur : <b>' + esc(r.op) + '</b>' : 'Opérateur : <b>' + esc(r.op) + '</b> · Contrôleur : <b>' + esc(r.ctrl) + '</b>'}</p></div></div>
  <div class="grid2">
    <div class="card"><div class="spread"><h2>Allongement des vis <small class="muted">(mm, depuis le point zéro)</small></h2><span id="liveBadge"></span></div>
      <div class="flange-wrap" id="flange">${bride({etats})}</div>
      <div class="legend"><span><i style="height:12px;width:12px;border-radius:50%;background:#1C3D8A"></i>serrée</span>
        <span><i style="height:12px;width:12px;border-radius:50%;background:#EE8A52"></i>à serrer maintenant</span>
        <span><i style="height:12px;width:12px;border-radius:50%;background:#DCD3C7"></i>pas encore serrée</span></div>
    </div>
    <div class="card ${e.phase === 'serrage' ? 'hot' : ''}">${carte}</div>
  </div>
  ${tableauReleves()}`;
}

function majEssai(e, etats) {
  const raw = actuel();
  const a = allongements(raw);
  $('flange').innerHTML = bride({vals: a, etats});
  $('liveBadge').innerHTML = raw ? '<span class="badge ok">Mesures reçues</span>' : '<span class="badge warn">En attente de mesure</span>';
  const btn = id => $(id);
  if (e.phase === 'init' && !S.zero) {
    btn('btnZero').disabled = !raw;
    $('liveMsg').textContent = raw ? '' : 'Attendre une mesure valide.';
  }
  if (e.phase === 'init' && S.zero) {
    const hors = a ? a.map((v, i) => [i + 1, v]).filter(([, v]) => Math.abs(v) > R.tol) : null;
    $('liveInit').innerHTML = !a ? '<div class="note">Attendre une mesure valide.</div>'
      : hors.length ? `<div class="note bad">Pas revenu à l’état initial : ${hors.map(([v, x]) => 'V' + v + ' (' + f3(x) + ' mm)').join(', ')}.</div>`
      : '<div class="note ok">Toutes les vis sont revenues à l’état initial.</div>';
    btn('btnStart').disabled = !a || hors.length > 0;
  }
  if (e.phase === 'serrage') {
    const pas = etapesSerrage(e)[e.pas.length];
    const ok = stable(pas.vis);
    $('liveStable').innerHTML = `<span style="color:${ok ? 'var(--ok)' : 'var(--muted)'}">${ok ? '✓' : '○'}</span>${ok ? 'Allongement de V' + pas.vis + ' stable : ' + f3(a?.[pas.vis - 1]) + ' mm' : 'Attendre que l’allongement de V' + pas.vis + ' ne bouge plus'}`;
    btn('btnPas').disabled = !raw || !!alerte;
  }
  if (e.phase === 'releve') {
    const ok = toutStable();
    $('liveReleve').className = 'note' + (ok ? ' ok' : '');
    $('liveReleve').textContent = !raw ? 'Attendre une mesure valide.' : ok ? 'Toutes les valeurs sont stables.' : 'Les valeurs bougent encore… patientez.';
    btn('btnReleve').disabled = !raw;
  }
}

function graphique(series) {
  const vals = series.flatMap(s => s.a);
  let lo = Math.min(...vals), hi = Math.max(...vals);
  if (hi - lo < 0.01) { const m = (hi + lo) / 2; lo = m - 0.005; hi = m + 0.005; }
  const pad = (hi - lo) * 0.1; lo -= pad; hi += pad;
  const X = i => 70 + i * 78, Y = v => 20 + (hi - v) / (hi - lo) * 240;
  let g = '<svg viewBox="0 0 680 310" style="width:100%" role="img" aria-label="Allongement de chaque vis pour chaque essai">';
  for (let n = 0; n <= 4; n++) {
    const v = hi - (hi - lo) * n / 4;
    g += `<path d="M70 ${Y(v)} H630" stroke="#EFE8DF"/><text x="62" y="${Y(v) + 4}" text-anchor="end" font-size="12" fill="#5B6680">${f3(v)}</text>`;
  }
  g += '<path d="M70 20 V260 H630" fill="none" stroke="#B9AD9E" stroke-width="1.5"/>';
  for (let i = 0; i < 8; i++) g += `<text x="${X(i)}" y="280" text-anchor="middle" font-size="13" fill="#1B2540">V${i + 1}</text>`;
  g += '<text x="350" y="302" text-anchor="middle" font-size="13" fill="#5B6680">numéro de vis</text>';
  series.forEach(s => {
    g += `<polyline points="${s.a.map((v, i) => X(i) + ',' + Y(v).toFixed(1)).join(' ')}" fill="none" stroke="${s.c}" stroke-width="${s.w}" ${s.d ? 'stroke-dasharray="5 4"' : ''}/>`;
    s.a.forEach((v, i) => { g += `<circle cx="${X(i)}" cy="${Y(v).toFixed(1)}" r="3.5" fill="${s.c}"/>`; });
  });
  return g + '</svg>';
}
const STYLES_SERIES = [{c: '#9AA2B4', w: 2, d: true}, {c: '#C79A3B', w: 2}, {c: '#3E7CB1', w: 2}, {c: '#1C3D8A', w: 2.5}, {c: '#EE8A52', w: 4}];

function vExploit() {
  const noms = i => i < 4 ? METHODES[ESSAIS[i]].court : 'Paliers';
  let bloc;
  if (!S.resultats) {
    bloc = `<div class="card hot"><h2>À vous de calculer</h2>
      <p>Sur votre dossier réponses : moyenne, minimum, maximum et étendue relative de chaque essai (A9), le graphique des cinq séries (A10), puis la question Q13.</p>
      <p class="muted">Quand c’est fait, appelez l’enseignant : il débloquera les valeurs calculées par DBPower pour que vous puissiez vérifier.</p>
      <button class="btn" data-act="debloquer">Vérifier avec l’enseignant</button></div>`;
  } else {
    const ind = S.essais.map(e => indicateurs(e?.releve?.allong));
    const ligne = (titre, f) => `<tr><td>${titre}</td>${ind.map((x, i) => `<td ${i === 4 ? 'style="font-weight:700"' : ''}>${x ? f(x) : '—'}</td>`).join('')}</tr>`;
    const i5 = ESSAIS.indexOf(S.ordre5);
    const avant = ind[i5], apres = ind[4];
    const sens = avant && apres ? (apres.rel < avant.rel - 1 ? 'a diminué' : apres.rel > avant.rel + 1 ? 'a augmenté' : 'a peu changé') : '—';
    bloc = `<span class="badge ok" style="align-self:flex-start">Mode vérification · débloqué par l’enseignant à ${heure(S.resultats.t)}</span>
      <p class="sub" style="margin-top:-6px">Comparez avec vos calculs. Corrigez d’une autre couleur, sans effacer.</p>
      <div class="grid2">
        <div class="card"><h2>Indicateurs <small class="muted">(allongement en mm)</small></h2>
          <table><thead><tr><th></th>${ind.map((_, i) => `<th>${i + 1} ${noms(i)}</th>`).join('')}</tr></thead><tbody>
          ${ligne('Moyenne', x => f3(x.moy))}${ligne('Minimum (vis)', x => f3(x.min) + ' (V' + x.minV + ')')}
          ${ligne('Maximum (vis)', x => f3(x.max) + ' (V' + x.maxV + ')')}${ligne('Étendue', x => f3(x.et))}
          ${ligne('Étendue relative', x => f1(x.rel) + ' %')}</tbody></table></div>
        <div class="card"><h2>Graphique des allongements <small class="muted">(A10)</small></h2>
          ${graphique(S.essais.map((e, i) => e?.releve ? {a: e.releve.allong, ...STYLES_SERIES[i]} : null).filter(Boolean))}
          <div class="legend">${S.essais.map((e, i) => `<span><i style="border-top:${STYLES_SERIES[i].w + 1}px ${STYLES_SERIES[i].d ? 'dashed' : 'solid'} ${STYLES_SERIES[i].c}"></i>${i + 1} ${noms(i)}</span>`).join('')}</div></div>
      </div>
      <div class="card hot"><div class="spread"><div><h2>Q13 · Même ordre (${METHODES[S.ordre5].court.toLowerCase()}), une passe ou trois paliers ?</h2>
        <span class="muted">Étendue relative de l’essai ${i5 + 1} comparée à l’essai 5</span></div>
        <div class="row" style="font-size:28px;font-weight:700"><span style="color:var(--navy)">${f1(avant?.rel)} %</span><span class="muted">→</span><span style="color:var(--brick)">${f1(apres?.rel)} %</span>
        <span class="badge ok">${sens}</span></div></div></div>`;
  }
  return `<div><h1>Exploitation des résultats <small>A9, A10, Q13</small></h1>
    <p class="sub">Q14, Q15 et le compte rendu Q16 se rédigent sur le dossier papier.</p></div>
    ${tableauReleves()}${bloc}
    <div class="spread"><button class="btn ghost" data-act="imprimer">Imprimer le rapport</button>
      <button class="btn big" data-act="versStopC">Exploitation terminée · STOP C</button></div>`;
}

function vFin() {
  return `<div class="card" style="align-items:flex-start"><h1>TP08 terminé</h1>
    <p>Visa de fin à ${S.visas.C ? heure(S.visas.C.t) : '—'}. Merci de laisser le poste propre et rangé.</p>
    <div class="row"><button class="btn" data-act="imprimer">Imprimer le rapport</button>
      <button class="btn ghost" data-act="exportJSON">Exporter (JSON)</button><button class="btn ghost" data-act="exportCSV">Exporter (CSV)</button>
      <button class="btn ghost" data-act="accueil">Retour à l’accueil</button></div></div>
  ${tableauReleves()}`;
}

// ---------- Fenêtre modale et code enseignant ----------
function ouvrir(html) { $('modalCard').innerHTML = html; $('modal').classList.add('open'); }
function fermer() { $('modal').classList.remove('open'); $('modalCard').innerHTML = ''; }
let apresCode = null;
function demanderCode(titre, ok) {
  apresCode = ok;
  ouvrir(`<h2>${esc(titre)}</h2><label class="field">Code enseignant<input type="password" id="code" autocomplete="off"></label>
    <span id="codeMsg" class="small" style="color:#8E2B21"></span>
    <div class="row"><button class="btn" data-act="validerCode">Valider</button><button class="btn ghost" data-act="fermer">Annuler</button></div>`);
  setTimeout(() => $('code')?.focus(), 30);
}
function panneauProf() {
  const archives = lire(CLE_ARCHIVES, []);
  ouvrir(`<h2>Espace professeur</h2>
    ${!R.codeModifie ? '<div class="note bad">Le code par défaut (TP08) est toujours actif. Changez-le avant d’utiliser l’application avec les élèves.</div>' : ''}
    <div class="row"><label class="field">Nouveau code<input id="nc1" type="password" autocomplete="off" style="width:180px"></label>
      <label class="field">Confirmer<input id="nc2" type="password" autocomplete="off" style="width:180px"></label>
      <button class="btn ghost" data-act="changerCode" style="align-self:flex-end">Changer le code</button></div>
    <div class="row"><label class="field">Coefficient allongement (mm/daN)<input id="pcoef" value="${R.coef}" style="width:180px"></label>
      <label class="field">Tolérance état initial (mm)<input id="ptol" value="${R.tol}" style="width:150px"></label>
      <button class="btn ghost" data-act="reglages" style="align-self:flex-end">Enregistrer</button></div>
    <span class="small muted">Coefficient constructeur : 0,00003175 mm/daN. Le changer modifie l’affichage de tous les allongements.</span>
    <span id="profMsg" class="small" style="color:var(--okink)"></span>
    ${S && !surAccueil ? `<h2>Session en cours</h2>
    <div class="row">
      ${S.hasard && !S.essais[1] ? '<button class="btn ghost" data-act="retirer">Refaire le tirage au sort</button>' : ''}
      ${!S.resultats ? '<button class="btn ghost" data-act="debloquerDirect">Débloquer l’exploitation</button>' : ''}
      <button class="btn ghost" data-act="imprimer">Imprimer le rapport</button>
      <button class="btn ghost" data-act="exportJSON">Exporter JSON</button><button class="btn ghost" data-act="exportCSV">Exporter CSV</button></div>
    <span class="small muted">Mesures : ${acquisition.valides}/${acquisition.tentatives} valides${acquisition.erreur ? ' · dernière erreur : ' + esc(acquisition.erreur) : ''}</span>` : ''}
    ${archives.length ? `<h2>Archives (${archives.length})</h2><div style="display:flex;flex-direction:column;gap:6px;max-height:160px;overflow:auto">
      ${archives.map((a, i) => `<div class="spread small"><span>${new Date(a.cree).toLocaleString('fr-FR')} · ${esc(a.apprentis.filter(Boolean).join(', '))} · ${a.source === 'sim' ? 'simulation' : 'banc'}</span><button class="btn ghost" data-act="exportArchive" data-i="${i}">JSON</button></div>`).reverse().join('')}</div>` : ''}
    <button class="btn" data-act="fermer">Fermer</button>`);
}

// ---------- Exports et rapport ----------
function telecharger(nom, contenu, type) {
  if (ANDROID) { window.DBPowerAndroid.enregistrer(nom, contenu, type); return; }
  const url = URL.createObjectURL(new Blob([contenu], {type}));
  const a = document.createElement('a'); a.href = url; a.download = nom; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
function exportJSON(sess = S) {
  telecharger('TP08_' + sess.id + '.json', JSON.stringify({...sess, reglages: {coef: R.coef, tol: R.tol}, unites: {allongement: 'mm', effort: 'daN', couple: 'N·m'}}, null, 2), 'application/json');
}
function exportCSV() {
  const c = v => v == null ? '' : typeof v === 'number' ? String(v).replace('.', ',') : '"' + String(v).replaceAll('"', '""') + '"';
  const lignes = [['type', 'essai', 'methode', 'passe', 'palier_pct', 'vis', 'heure', ...[1, 2, 3, 4, 5, 6, 7, 8].map(v => 'allong_V' + v + '_mm'), ...[1, 2, 3, 4, 5, 6, 7, 8].map(v => 'brut_V' + v + '_daN'), 'joint_brut_mm', 'alerte']];
  S.essais.forEach(e => {
    e.pas.forEach(p => lignes.push(['serrage', e.n, e.methode, p.passe, p.pct, p.vis, new Date(p.t).toISOString(), ...p.allong, ...p.raw, p.alerte || '']));
    if (e.releve) lignes.push(['releve', e.n, e.methode, '', '', '', new Date(e.releve.t).toISOString(), ...e.releve.allong, ...e.releve.raw, '']);
  });
  telecharger('TP08_' + S.id + '.csv', '﻿' + lignes.map(l => l.map(c).join(';')).join('\r\n'), 'text/csv;charset=utf-8');
}
function imprimer() {
  const ind = S.essais.map(e => indicateurs(e?.releve?.allong));
  const nom = i => i < 4 ? METHODES[ESSAIS[i]].court : 'Paliers';
  const visa = x => S.visas[x] ? 'autorisé à ' + heure(S.visas[x].t) : '—';
  $('report').innerHTML = `<div style="display:flex;justify-content:space-between;align-items:center"><img src="assets/logo-tiin.png" alt=""><img src="assets/logo-tocqueville.png" alt=""></div>
    <h1>TP08 · Serrage contrôlé et allongement des vis</h1>
    <p>${esc(S.apprentis.filter(Boolean).join(' et '))} · ${new Date(S.cree).toLocaleString('fr-FR')} · ${S.source === 'sim' ? 'SIMULATION (mesures fictives)' : 'banc réel'} · couple final ${esc(S.coupleFinal)} N·m</p>
    <p>Visas : A ${visa('A')} · B ${visa('B')} · C ${visa('C')}</p>
    <h2>Ordres de serrage</h2>${ESSAIS.map((m, i) => `<p>Essai ${i + 1} · ${METHODES[m].court} : ${ordreDe(m)?.join(' – ') ?? '—'}</p>`).join('')}
    <p>Essai 5 · paliers 30/70/100 % : ${S.ordre5 ? METHODES[S.ordre5].court : '—'}</p>
    <h2>Relevés · allongement (mm)</h2><table><tr><th>Essai</th>${[1, 2, 3, 4, 5, 6, 7, 8].map(v => `<th>V${v}</th>`).join('')}</tr>
      ${S.essais.map((e, i) => `<tr><td>${i + 1} ${nom(i)}</td>${e.releve ? e.releve.allong.map(v => `<td>${f3(v)}</td>`).join('') : '<td colspan="8">—</td>'}</tr>`).join('')}</table>
    <h2>Indicateurs</h2><table><tr><th></th>${ind.map((_, i) => `<th>${i + 1} ${nom(i)}</th>`).join('')}</tr>
      <tr><td>Moyenne</td>${ind.map(x => `<td>${f3(x?.moy)}</td>`).join('')}</tr>
      <tr><td>Min (vis)</td>${ind.map(x => `<td>${x ? f3(x.min) + ' (V' + x.minV + ')' : '—'}</td>`).join('')}</tr>
      <tr><td>Max (vis)</td>${ind.map(x => `<td>${x ? f3(x.max) + ' (V' + x.maxV + ')' : '—'}</td>`).join('')}</tr>
      <tr><td>Étendue</td>${ind.map(x => `<td>${f3(x?.et)}</td>`).join('')}</tr>
      <tr><td>Étendue relative</td>${ind.map(x => `<td>${x ? f1(x.rel) + ' %' : '—'}</td>`).join('')}</tr></table>
    <h2>Réponses saisies au STOP B</h2><p>Étendues : ${S.stopB.etendues.map(v => esc(v) || '—').join(' / ')} · ordre retenu : ${S.stopB.ordre ? METHODES[S.stopB.ordre].court : '—'} · paliers : ${S.stopB.paliers.map(v => esc(v) || '—').join(' / ')} N·m</p>
    <h2>Anomalies et événements</h2>${S.journal.filter(j => /anomalie|alerte|zéro|reprendre|quand même/i.test(j.msg)).map(j => `<p>${heure(j.t)} · ${esc(j.msg)}</p>`).join('') || '<p>Aucune.</p>'}
    <p style="font-size:9pt">Allongement calculé à partir de l’effort mesuré (coefficient ${R.coef} mm/daN, zone élastique), compté depuis le point zéro. DBPower lit le banc sans le commander.</p>`;
  if (ANDROID) window.DBPowerAndroid.imprimer('TP08 ' + S.apprentis.filter(Boolean).join(' - '));
  else window.print();
}

// ---------- Actions ----------
function demarrerAcquisition() { if (S) acquisition.demarrer(S.source); }
function entrerEssai(i) {
  S.etape = 'essai'; S.essai = i;
  if (!S.essais[i]) {
    const methode = i < 4 ? ESSAIS[i] : S.ordre5;
    S.essais[i] = {n: i + 1, methode, ordre: ordreDe(methode).slice(), paliers: i < 4 ? [100] : PALIERS.slice(),
      phase: 'init', etatInitial: null, ref: null, pas: [], releve: null, debut: Date.now()};
    journal('Début essai ' + (i + 1));
  }
  sauver(); render();
}
function snapshot() { const raw = actuel(); return raw ? {raw: raw.slice(), t: Date.now(), allong: allongements(raw)} : null; }

const actions = {
  source: el => { vAccueil.source = el.dataset.v; const a1 = $('a1').value, a2 = $('a2').value; render(); $('a1').value = a1; $('a2').value = a2; },
  commencer: () => {
    const a1 = $('a1').value.trim(), a2 = $('a2').value.trim();
    if (!a1) { $('msgAccueil').textContent = 'Indiquez au moins le nom de l’apprenti 1.'; return; }
    nouvelleSession([a1, a2], vAccueil.source || 'real');
    surAccueil = false; demarrerAcquisition(); render();
  },
  reprendre: () => { surAccueil = false; demarrerAcquisition(); render(); },
  accueil: () => { acquisition.arreter(); surAccueil = true; render(); },
  tirer: () => {
    if (S.hasard) return;
    const o = [1, 2, 3, 4, 5, 6, 7, 8];
    for (let i = 7; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [o[i], o[j]] = [o[j], o[i]]; }
    S.hasard = {ordre: o, t: Date.now()}; journal('Tirage au sort : ' + o.join('-')); sauver(); render();
  },
  versStopA: () => {
    const c = nombre(S.coupleFinal);
    if (!(c > 0)) { $('msgPrep').textContent = 'Renseignez le couple final (valeur positive, en N·m).'; return; }
    if (!S.hasard) { $('msgPrep').textContent = 'Tirez d’abord l’ordre de l’essai au hasard.'; return; }
    S.etape = 'stopA'; sauver(); render();
  },
  retourPrep: () => { S.etape = 'prep'; sauver(); render(); },
  visa: el => {
    const x = el.dataset.stop;
    if (x === 'B' && !S.stopB.ordre) { ouvrir('<h2>Ordre retenu manquant</h2><p>Les élèves doivent choisir l’ordre retenu pour l’essai 5 avant le visa.</p><button class="btn" data-act="fermer">Compris</button>'); return; }
    demanderCode('Visa du point d’arrêt ' + x, () => {
      S.visas[x] = {t: Date.now(), resultat: 'autorisé'}; journal('Visa ' + x + ' autorisé'); pourProf = false;
      if (x === 'A') entrerEssai(0);
      else if (x === 'B') { S.ordre5 = S.stopB.ordre; entrerEssai(4); }
      else { S.etape = 'fin'; acquisition.arreter(); sauver(); render(); }
    });
  },
  reprise: el => demanderCode('À reprendre', () => { S.reprises.push({stop: el.dataset.stop, t: Date.now()}); journal('STOP ' + el.dataset.stop + ' : à reprendre'); sauver(); render(); }),
  voirControle: () => { if (pourProf) { pourProf = false; render(); } else demanderCode('Valeurs de contrôle', () => { pourProf = true; render(); }); },
  zero: () => {
    const raw = actuel(); if (!raw) return;
    S.zero = raw.slice(); S.zeros.push({t: Date.now(), raw: raw.slice(), essai: S.essai + 1}); journal('Point zéro pris'); sauver(); render();
  },
  rezero: () => {
    const raw = actuel(); if (!raw) return;
    S.zero = raw.slice(); S.zeros.push({t: Date.now(), raw: raw.slice(), essai: S.essai + 1});
    journal('Remise à zéro avant l’essai ' + (S.essai + 1) + ' (anomalie Q6 à signaler)'); sauver(); render();
  },
  commencerEssai: () => demarrerSerrage(false),
  forcer: () => demarrerSerrage(true),
  simSerrer: () => {
    const e = essaiCourant(); const pas = etapesSerrage(e)[e.pas.length];
    simulateur.serrer(pas.vis, coupleDe(pas.pct));
  },
  simDesserrer: () => simulateur.desserrer(),
  pasSuivant: () => validerPas(false),
  confirmerPas: () => validerPas(true),
  annulerPas: () => { alerte = null; render(); },
  anomalie: () => ouvrir(`<h2>Signaler une anomalie</h2><p>Une mesure incohérente, un bruit anormal ou un blocage : <b>arrêtez, sécurisez et prévenez l’enseignant.</b></p>
    <label class="field">Ce qui s’est passé<input id="anoTxt" autocomplete="off"></label>
    <div class="row"><button class="btn" data-act="enregistrerAnomalie">Enregistrer</button><button class="btn ghost" data-act="fermer">Annuler</button></div>`),
  enregistrerAnomalie: () => { const t = $('anoTxt').value.trim(); if (t) { journal('Anomalie essai ' + (S.essai + 1) + ' : ' + t); sauver(); } fermer(); },
  enregistrerReleve: () => {
    const s = snapshot(); if (!s) return;
    const e = essaiCourant(); e.releve = s; e.phase = 'recopie'; journal('Relevé essai ' + e.n); sauver(); render();
  },
  recopie: () => {
    const e = essaiCourant();
    if (e.n === 5) { S.etape = 'exploit'; journal('Fin essai 5'); } else e.phase = 'desserrage';
    sauver(); render();
  },
  essaiSuivant: () => {
    const e = essaiCourant();
    if (e.n === 4) { S.etape = 'stopB'; sauver(); render(); } else entrerEssai(e.n);
  },
  debloquer: () => demanderCode('Débloquer les résultats', () => { S.resultats = {t: Date.now()}; journal('Résultats débloqués'); sauver(); render(); }),
  versStopC: () => { S.etape = 'stopC'; sauver(); render(); },
  imprimer: () => { fermer(); imprimer(); },
  exportJSON: () => exportJSON(),
  exportCSV: () => exportCSV(),
  exportArchive: el => { const a = lire(CLE_ARCHIVES, []); exportJSON(a[+el.dataset.i]); },
  fermer: () => fermer(),
  validerCode: () => {
    if ($('code').value !== R.code) { $('codeMsg').textContent = 'Code incorrect.'; return; }
    const f = apresCode; apresCode = null; fermer(); f?.();
  },
  changerCode: () => {
    const a = $('nc1').value, b = $('nc2').value;
    if (a.length < 4 || a !== b) { $('profMsg').style.color = '#8E2B21'; $('profMsg').textContent = 'Le code doit faire au moins 4 caractères et les deux saisies être identiques.'; return; }
    R.code = a; R.codeModifie = true; ecrire(CLE_REGLAGES, R); panneauProf(); $('profMsg').textContent = 'Code modifié.';
  },
  reglages: () => {
    const c = nombre($('pcoef').value), t = nombre($('ptol').value);
    if (!(c > 0) || !(t > 0)) { $('profMsg').style.color = '#8E2B21'; $('profMsg').textContent = 'Valeurs strictement positives attendues.'; return; }
    R.coef = c; R.tol = t; ecrire(CLE_REGLAGES, R); panneauProf(); $('profMsg').textContent = 'Réglages enregistrés.'; render();
  },
  retirer: () => { const ancien = S.hasard.ordre.join('-'); S.hasard = null; actions.tirer(); journal('Tirage refait par l’enseignant (ancien ordre ' + ancien + ')'); sauver(); fermer(); render(); },
  debloquerDirect: () => { S.resultats = {t: Date.now()}; journal('Résultats débloqués'); sauver(); fermer(); render(); }
};

function demarrerSerrage(force) {
  const e = essaiCourant();
  const s = snapshot(); if (!s) return;
  const hors = s.allong.map((v, i) => [i + 1, v]).filter(([, v]) => Math.abs(v) > R.tol);
  e.etatInitial = {ok: hors.length === 0, t: s.t, ecarts: s.allong, force: force && hors.length > 0};
  if (force && hors.length) journal('Essai ' + e.n + ' commencé quand même : ' + hors.map(([v, x]) => 'V' + v + ' ' + f3(x)).join(', '));
  e.ref = s; e.phase = 'serrage'; sauver(); render();
}

function validerPas(confirme) {
  const e = essaiCourant();
  const etapes = etapesSerrage(e);
  const pas = etapes[e.pas.length];
  const s = snapshot(); if (!s) return;
  if (!confirme) {
    const avant = (e.pas.at(-1) ?? e.ref).allong;
    const d = s.allong.map((v, i) => v - avant[i]);
    let jmax = 0; d.forEach((x, j) => { if (x > d[jmax]) jmax = j; });
    let texte = '';
    if (d[pas.vis - 1] < SEUIL_MOUVEMENT) texte = `L’allongement de V${pas.vis} n’a presque pas changé (${f3(d[pas.vis - 1])} mm).`;
    else if (jmax !== pas.vis - 1 && d[jmax] > d[pas.vis - 1]) texte = `C’est V${jmax + 1} qui s’est le plus allongée, pas V${pas.vis}.`;
    if (texte) { alerte = {texte}; render(); return; }
  }
  e.pas.push({...pas, ...s, alerte: confirme && alerte ? alerte.texte : ''});
  if (confirme && alerte) journal('Alerte confirmée essai ' + e.n + ' V' + pas.vis + ' : ' + alerte.texte);
  alerte = null;
  if (e.pas.length === etapes.length) e.phase = 'releve';
  sauver(); render();
}

document.addEventListener('click', ev => {
  const el = ev.target.closest('[data-act]');
  if (!el || el.disabled) return;
  const f = actions[el.dataset.act];
  if (f) f(el);
});
document.addEventListener('input', ev => {
  const el = ev.target;
  if (!S) return;
  if (el.id === 'couple') { S.coupleFinal = el.value; sauver(); }
  else if (el.dataset.bind === 'etendue') { S.stopB.etendues[+el.dataset.i] = el.value; sauver(); }
  else if (el.dataset.bind === 'palier') { S.stopB.paliers[+el.dataset.i] = el.value; sauver(); }
  else if (el.dataset.bind === 'ordre5') { S.stopB.ordre = el.value; sauver(); }
});
document.addEventListener('change', ev => { if (ev.target.dataset?.bind === 'ordre5' && S) { S.stopB.ordre = ev.target.value; sauver(); } });
document.addEventListener('keydown', ev => {
  if (ev.key === 'Enter' && $('code') && document.activeElement === $('code')) actions.validerCode();
  if (ev.key === 'Escape' && $('modal').classList.contains('open')) fermer();
});
$('profBtn').onclick = () => demanderCode('Espace professeur', panneauProf);
acquisition.ecouteurs.push(() => { renderConn(); live?.(); });
window.addEventListener('beforeunload', ev => { if (S && S.etape !== 'fin' && erreurSauvegarde) { ev.preventDefault(); ev.returnValue = ''; } });

// Démarrage : écran d'accueil. Un TP en cours peut être repris.
render();
