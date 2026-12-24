// OSS RENT CAR : copie le dossier Drive « gestion OSSCAR » sur le PC principal, toute seule, dès l'ouverture de Windows.
// Rien n'est jamais effacé ici ni dans Drive. Un fichier remplacé passe d'abord dans « anciens ».
// Il met aussi la page à jour quand une nouvelle version est déposée dans « Page web Google », et envoie les papiers préparés (« envois »).
//   node copie.js --installer   démarrage automatique + première copie (appelé par l'installateur)
//   node copie.js --lancer      démarre la copie en arrière-plan, sans fenêtre (appelé par Windows)
'use strict';
const fs = require('fs'), path = require('path'), os = require('os'), crypto = require('crypto'), { spawn, spawnSync } = require('child_process');
const ARCHIVE = process.env.OSS_ARCHIVE || path.join(__dirname, '..', '..', 'Archive OSS Rent Car');
const PRIVE = process.env.OSS_PRIVE || path.join(process.env.LOCALAPPDATA || os.homedir(), 'OSSRentCar');
const SUIVI = path.join(ARCHIVE, 'suivi-archive.json'), ETAT = path.join(ARCHIVE, 'ETAT DE LA COPIE.txt'), TOUR = path.join(PRIVE, 'copie-en-cours.json'), RECU = 'donnees/archive-pc.json';
const PAGE = path.join(__dirname, '..', 'code-a-coller.txt'), INSTALLATION = path.join(__dirname, '..', 'installation.json'), ENVOIS = path.join(__dirname, '..', 'envois'), EN_LIGNE = path.join(PRIVE, 'page-en-ligne.json');
const MOI = path.join(PRIVE, 'principal.json'), VERSIONS = path.join(__dirname, '..', 'versions'), JOURNAL = path.join(__dirname, '..', 'MISES A JOUR.txt'), BLOQUE = path.join(__dirname, '..', 'BLOQUER LES MISES A JOUR.txt');
// Corrections du développeur : du code seul, lu sur Internet. Il n'est accepté que signé, complet et plus récent. Aucune donnée n'est envoyée.
const SOURCE = process.env.OSS_SOURCE || 'https://raw.githubusercontent.com/mouzounhamid9-max/oss-rent-car/main/';
const CLE = process.env.OSS_CLE || 'MCowBQYDK2VwAyEAB/97b7A3dVhV6rYVq9wP2ReyevLl0s0HOYiqYfB40CM=';
const existe = p => { try { return fs.statSync(p); } catch (e) { return null; } };
const ecrire = (p, t) => { const x = `${p}.${process.pid}.tmp`; fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(x, t); for (let i = 0; ; i++) try { return fs.renameSync(x, p); } catch (e) { if (i > 20) { fs.rmSync(x, { force: true }); throw e; } Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 50); } }; // Windows refuse un instant si le fichier est lu
const lireJson = p => { try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch (e) { return {}; } };
const heure = d => { const f = n => String(n).padStart(2, '0'); return `${f(d.getDate())}/${f(d.getMonth() + 1)}/${d.getFullYear()} à ${f(d.getHours())}:${f(d.getMinutes())}`; };

function trouverDrive() {
  if (process.env.OSS_DRIVE) return existe(path.join(process.env.OSS_DRIVE, 'donnees', 'base.json')) && process.env.OSS_DRIVE;
  const l = [...'GHIJKLMNOPQRSTUVWXYZDEF'].flatMap(x => ['Mon Drive', 'My Drive'].map(m => `${x}:\\${m}`)).concat(['Mon Drive', 'My Drive', 'Google Drive'].map(m => path.join(os.homedir(), m)));
  return l.map(p => path.join(p, 'gestion OSSCAR')).find(p => existe(path.join(p, 'donnees', 'base.json')));
}
function lister(racine, rel = '', r = []) {
  for (const e of fs.readdirSync(path.join(racine, rel), { withFileTypes: true })) {
    const x = rel ? rel + '/' + e.name : e.name;
    if (e.isDirectory()) lister(racine, x, r); else if (e.isFile() && x !== RECU && x !== 'donnees/acces.json' && !/^(~\$|\.)|\.tmp$|^desktop\.ini$|\.g(doc|sheet|slides|form|link|shortcut)$/i.test(e.name)) r.push(x);
  }
  return r;
}
function copier(de, vers) { // jamais de fichier à moitié copié
  const x = `${vers}.${process.pid}.tmp`; fs.mkdirSync(path.dirname(vers), { recursive: true });
  try { fs.copyFileSync(de, x); if (existe(x).size !== existe(de).size) throw new Error('copie incomplète'); fs.renameSync(x, vers); } finally { fs.rmSync(x, { force: true }); }
}
const vieux = (rel, suffixe) => { const x = path.parse(rel); return path.join(ARCHIVE, 'anciens', x.dir, `${x.name} ${suffixe}${x.ext}`); };
const ranger = (rel, suffixe) => { const v = vieux(rel, suffixe); fs.mkdirSync(path.dirname(v), { recursive: true }); fs.renameSync(path.join(ARCHIVE, rel), v); };

let dernierRecu = '';
function passer(continuer = () => true) {
  const D = trouverDrive(); if (!D) return { attente: 1 };
  const depuis = lireJson(MOI).depuis || '', chef = autreChef(D); if (chef) return { cede: chef }; // un autre PC a été installé comme PC principal
  fs.mkdirSync(ARCHIVE, { recursive: true });
  const suivi = lireJson(SUIVI), la = lister(D), jour = new Date().toISOString().replace(/[:T]/g, '-').slice(0, 19), recu = {}, erreurs = []; let nb = 0;
  for (const rel of la) {
    if (!continuer()) return { remplace: 1 };
    try {
      const de = path.join(D, rel), vers = path.join(ARCHIVE, rel), s = existe(de), sign = s.size + ':' + Math.round(s.mtimeMs), ici = existe(vers);
      if (!ici || ici.size !== s.size || suivi[rel] !== sign) {
        const change = !ici || ici.size !== s.size || !fs.readFileSync(de).equals(fs.readFileSync(vers));
        if (change) {
          // La base change sans cesse : une ancienne version par jour suffit. Les autres fichiers sont tous gardés.
          if (ici && rel === 'donnees/base.json') { const v = vieux(rel, jour.slice(0, 10)); if (!existe(v)) copier(vers, v); }
          else if (ici) ranger(rel, jour);
          copier(de, vers); nb++;
        }
        suivi[rel] = sign;
      }
      recu[rel] = s.size;
    } catch (e) { erreurs.push(rel + ' : ' + e.message); }
  }
  // Papier reclassé dans l'application (date, montant) : l'ancien passe dans « anciens ». Les locations restent toujours.
  const present = new Set(la), an = new Date().getFullYear();
  // Même papier déjà gardé dans le dossier d'une autre année : pas besoin d'une copie de plus dans « anciens »
  const double = rel => { const [, avant, nom] = /^(voitures\/[^/]+\/)\d{4}\/([^/]+)$/.exec(rel) || []; return !!avant && la.some(x => { const m = /^(voitures\/[^/]+\/)\d{4}\/([^/]+)$/.exec(x); return m && m[1] === avant && m[2] === nom && existe(path.join(ARCHIVE, x)) && fs.readFileSync(path.join(ARCHIVE, x)).equals(fs.readFileSync(path.join(ARCHIVE, rel))); }); };
  for (const rel of Object.keys(suivi)) if (!present.has(rel) && /^(voitures|comptabilite)\//.test(rel)) { try { if (existe(path.join(ARCHIVE, rel))) { if (double(rel)) fs.unlinkSync(path.join(ARCHIVE, rel)); else ranger(rel, jour); } delete suivi[rel]; if (+(/^voitures\/[^/]+\/(\d{4})\//.exec(rel) || [])[1] > an) try { fs.rmdirSync(path.dirname(path.join(ARCHIVE, rel))); } catch (e) { /* un fichier y a été ajouté : gardé */ } } catch (e) { erreurs.push(rel + ' : ' + e.message); } }
  ecrire(SUIVI, JSON.stringify(suivi));
  const cle = JSON.stringify([recu, erreurs.length]) + jour.slice(0, 13); // reçu lu par la page : une fois par heure si rien ne change
  if (cle !== dernierRecu) { fs.writeFileSync(path.join(D, RECU), JSON.stringify({ pc: os.hostname(), principal: depuis, quand: new Date().toISOString(), erreurs: erreurs.length, fichiers: recu })); dernierRecu = cle; }
  return { nb, total: la.length, locations: new Set(la.filter(x => /^locations\/[^/]+\//.test(x)).map(x => x.split('/')[1])).size, erreurs };
}

// ---- Mot de passe de l'application : seul le PC principal le dépose dans Drive, et remet le sien si le fichier est changé ailleurs ----
const ACCES = path.join(PRIVE, 'acces.json');
const autreChef = D => { const c = lireJson(path.join(D, RECU)); return c.pc && c.pc !== os.hostname() && (c.principal || '') > (lireJson(MOI).depuis || '') ? c.pc : ''; };
function deposerAcces() {
  const D = trouverDrive(); if (!D || !lireJson(MOI).depuis || !existe(ACCES)) return false;
  const t = fs.readFileSync(ACCES, 'utf8'), vers = path.join(D, 'donnees', 'acces.json'); let la = ''; try { la = fs.readFileSync(vers, 'utf8'); } catch (e) { /* pas encore déposé */ }
  if (la !== t) fs.writeFileSync(vers, t); return true;
}

// ---- Papiers préparés dans la discussion : déposés dans Drive, la page les range ----
function envoyer() {
  const D = trouverDrive(); if (!D || !existe(ENVOIS)) return;
  for (const nom of fs.readdirSync(ENVOIS)) if (/\.json$/.test(nom)) {
    const de = path.join(ENVOIS, nom); try { JSON.parse(fs.readFileSync(de, 'utf8')); } catch (e) { continue; } // pas encore complet
    fs.mkdirSync(path.join(D, 'donnees', 'envois'), { recursive: true }); fs.copyFileSync(de, path.join(D, 'donnees', 'envois', nom));
    fs.mkdirSync(path.join(ENVOIS, 'transmis'), { recursive: true }); fs.renameSync(de, path.join(ENVOIS, 'transmis', nom));
  }
}

// ---- Corrections du développeur : cherchées toutes les 10 minutes ----
const sha = b => crypto.createHash('sha256').update(b).digest('hex');
let prochaine = 0, etatMaj = '';
async function chercherMaj() {
  if (!lireJson(MOI).depuis) { etatMaj = 'cherchées seulement par le PC principal'; return; }
  if (existe(BLOQUE)) { etatMaj = 'bloquées par le propriétaire (fichier « BLOQUER LES MISES A JOUR »)'; return; }
  if (Date.now() < prochaine) return; prochaine = Date.now() + 600e3;
  const lire = async n => { const r = await fetch(SOURCE + n + '?t=' + Date.now(), { signal: AbortSignal.timeout(60000), cache: 'no-store' }); if (r.status === 404) return null; if (!r.ok) throw new Error('réponse ' + r.status); return Buffer.from(await r.arrayBuffer()); };
  try {
    const m = await lire('version.json'), s = m && await lire('version.sig'); if (!m || !s) { etatMaj = 'aucune pour le moment'; return; }
    if (!crypto.verify(null, m, crypto.createPublicKey({ key: Buffer.from(CLE, 'base64'), format: 'der', type: 'spki' }), Buffer.from(s.toString().trim(), 'base64'))) { etatMaj = 'REFUSÉE : la signature du développeur n\'est pas bonne'; return; }
    const v = JSON.parse(m), suivi = path.join(PRIVE, 'version-recue.json'), n = lireJson(suivi).numero || 0;
    if (!(v.numero > n)) { etatMaj = `version ${n} installée`; return; }
    const cibles = { 'code-a-coller.txt': PAGE, 'copie.js': __filename }, lot = [];
    for (const [nom, h] of Object.entries(v.fichiers)) { if (!cibles[nom]) continue; if (empreinte(cibles[nom]) === h) continue; const b = await lire(nom); if (!b || sha(b) !== h) throw new Error(nom + ' incomplet'); lot.push([nom, b]); }
    for (const [nom, b] of lot) { if (existe(cibles[nom])) { fs.mkdirSync(VERSIONS, { recursive: true }); fs.copyFileSync(cibles[nom], path.join(VERSIONS, `avant-${v.numero} ${nom}`)); } ecrire(cibles[nom], b); }
    ecrire(suivi, JSON.stringify({ numero: v.numero })); etatMaj = `version ${v.numero} installée`;
    fs.appendFileSync(JOURNAL, (existe(JOURNAL) ? '' : '\ufeffCorrections reçues du développeur. L\'ancien code est gardé dans « versions ».\r\nPour ne plus en recevoir : créez ici un fichier nommé « BLOQUER LES MISES A JOUR.txt ».\r\n\r\n') + `${heure(new Date())} : version ${v.numero}. ${v.note || ''}\r\n`);
  } catch (e) { prochaine = Date.now() + 120e3; etatMaj = 'non vérifiées (' + (/fetch|abort|timeout/i.test(e.message) ? 'Internet ne répond pas' : e.message) + '), nouvel essai automatique'; }
}

// ---- Mise à jour de la page en ligne : une seule fois par version, sans fenêtre ----
const empreinte = p => { try { return crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex'); } catch (e) { return ''; } };
let etatPage = '';
function mettreAJour() {
  const v = empreinte(PAGE), l = lireJson(EN_LIGNE); if (!v || !lireJson(INSTALLATION).deploiement) return;
  if (l.version === v) { etatPage = `à jour${l.quand ? ', mise en ligne le ' + heure(new Date(l.quand)) : ''}`; return; }
  if (l.essai === v && Date.now() - l.essaiLe < (/^RELANCER/.test(l.erreur) ? 24 : 1) * 3600e3) { etatPage = 'mise à jour en attente. ' + l.erreur; return; }
  const r = spawnSync(process.execPath, [path.join(__dirname, 'installateur.js'), '--auto'], { windowsHide: true, encoding: 'utf8', timeout: 300e3 }), x = lireJson(EN_LIGNE);
  if (x.version === v) etatPage = `à jour, mise en ligne le ${heure(new Date(x.quand))}`;
  else { const erreur = String(r.stdout || '').trim().split('\n').pop() || 'Google n\'a pas répondu.'; ecrire(EN_LIGNE, JSON.stringify({ ...x, essai: v, essaiLe: Date.now(), erreur })); etatPage = 'mise à jour en attente. ' + erreur; }
}

let reussite = null, dernierAjout = null;
function tour(continuer) {
  let t, r = {}; const m = new Date();
  const D0 = trouverDrive();
  if (!D0 || !autreChef(D0)) for (const f of [deposerAcces, envoyer, mettreAJour]) try { f(); } catch (e) { if (f === mettreAJour) etatPage = 'mise à jour en attente. ' + e.message; }
  try {
    r = passer(continuer); if (r.remplace) return r;
    if (r.cede) t = `CE PC N'EST PLUS LE PC PRINCIPAL. La copie se fait maintenant sur « ${r.cede} ».\nRien n'a été effacé ici.`; else
    if (r.attente) t = 'EN ATTENTE. Le dossier « gestion OSSCAR » n\'est pas visible sur ce PC.\nVérifiez que « Google Drive » est ouvert (près de l\'horloge) et connecté au compte de l\'agence.\nLa copie reprendra toute seule.';
    else {
      if (r.nb) dernierAjout = `${heure(m)}, ${r.nb} fichier(s)`;
      if (r.erreurs.length) t = `ERREUR sur ${r.erreurs.length} fichier(s). Nouvel essai automatique.\n${r.erreurs.slice(0, 5).join('\n')}`; else { reussite = m; t = `TOUT EST À JOUR. ${r.total} fichiers, dont ${r.locations} dossier(s) de location.`; }
    }
  } catch (e) { r = { erreurs: [e.message] }; t = 'ERREUR : ' + e.message + '\nNouvel essai automatique.'; }
  r.texte = t;
  const l = lireJson(TOUR); if (!reussite && l.reussite) reussite = new Date(l.reussite); if (!dernierAjout) dernierAjout = l.ajout || null;
  const plein = `OSS RENT CAR : copie de Google Drive sur ce PC (${os.hostname()})\n\n${t}\n\nVérifié le : ${heure(m)}\nDernière copie réussie : ${reussite ? heure(reussite) : 'pas encore'}\nDerniers fichiers ajoutés : ${dernierAjout || 'aucun'}\nPage web : ${etatPage || 'pas encore installée'}\nCorrections du développeur : ${etatMaj || 'pas encore vérifiées'}\n\nCette copie démarre toute seule avec Windows et se refait toutes les 2 minutes.\nLes fichiers remplacés sont gardés dans « anciens ».\n`;
  try { ecrire(ETAT, '\ufeff' + plein.replace(/\n/g, '\r\n')); } catch (e) { /* fichier ouvert ailleurs : au prochain tour */ }
  return r;
}

const attendre = ms => new Promise(r => setTimeout(r, ms));
// Une seule copie à la fois : la plus récente prend la main, l'ancienne s'arrête d'elle-même
async function veiller() {
  ecrire(TOUR, JSON.stringify({ ...lireJson(TOUR), pid: process.pid, texte: '' }));
  const moi = empreinte(__filename);
  const aMoi = () => { const p = lireJson(TOUR).pid; return !p || p === process.pid; };
  while (aMoi()) {
    // Ce programme a été remplacé par une version plus récente et complète : elle prend la suite
    if (empreinte(__filename) !== moi && spawnSync(process.execPath, ['--check', __filename], { windowsHide: true }).status === 0) { lancer(); return; }
    await chercherMaj(); if (!aMoi()) return; if (empreinte(__filename) !== moi) continue;
    let r; try { r = tour(aMoi); } catch (e) { r = { texte: 'ERREUR : ' + e.message }; }
    if (r.remplace || !aMoi()) return;
    try { ecrire(TOUR, JSON.stringify({ pid: process.pid, texte: r.texte, reussite, ajout: dernierAjout })); } catch (e) { /* au prochain tour */ }
    for (let i = 0, n = r.attente || (r.erreurs || []).length ? 3 : 12; i < n; i++) { await attendre(+process.env.OSS_PAUSE || 10000); if (!aMoi()) return; }
  }
}
function lancer() { spawn(process.execPath, [__filename, '--veiller'], { detached: true, windowsHide: true, stdio: 'ignore', cwd: PRIVE }).unref(); }

function demarrageAutomatique() {
  if (process.platform !== 'win32') return false;
  const q = s => "'" + String(s).replace(/'/g, "''") + "'";
  const ps = `$w=New-Object -ComObject WScript.Shell;$s=$w.CreateShortcut((Join-Path ([Environment]::GetFolderPath('Startup')) 'Copie OSS Rent Car.lnk'));$s.TargetPath=${q(process.execPath)};$s.Arguments=${q(`"${__filename}" --lancer`)};$s.WorkingDirectory=${q(__dirname)};$s.WindowStyle=7;$s.Save();$s=$w.CreateShortcut((Join-Path ([Environment]::GetFolderPath('Desktop')) 'Archive OSS Rent Car.lnk'));$s.TargetPath=${q(path.resolve(ARCHIVE))};$s.Save()`;
  return spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from('$ErrorActionPreference="Stop";' + ps, 'utf16le').toString('base64')], { windowsHide: true }).status === 0;
}
async function installer() {
  const dire = t => console.log('  ' + t.replace(/\n/g, '\n  '));
  fs.mkdirSync(PRIVE, { recursive: true }); fs.mkdirSync(ARCHIVE, { recursive: true });
  ecrire(TOUR, JSON.stringify({ ...lireJson(TOUR), pid: -1, texte: '' })); // arrête une copie plus ancienne
  const auto = demarrageAutomatique(); lancer(); dire('Première copie en cours...');
  let t = ''; for (let i = 0; i < 180 && !(t = lireJson(TOUR).texte); i++) await attendre(1000);
  dire(t || 'La première copie est longue. Elle continue sans cette fenêtre.');
  dire(auto ? 'Elle démarrera toute seule à chaque ouverture de Windows.' : 'ATTENTION : le démarrage automatique n\'a pas pu être réglé. Envoyez une capture de cette fenêtre.');
  dire('Dossier : ' + path.resolve(ARCHIVE)); if (!auto) process.exitCode = 1;
}
if (require.main === module) {
  const D = process.argv.includes('--chef') && trouverDrive();
  if (process.argv.includes('--drive')) process.exit(trouverDrive() ? 0 : 1);
  else if (process.argv.includes('--chef')) { const c = D ? lireJson(path.join(D, RECU)) : {}; if (c.principal && c.pc !== os.hostname()) console.log(c.pc); }
  else if (process.argv.includes('--acces')) process.exit(deposerAcces() ? 0 : 1);
  else if (process.argv.includes('--maj')) chercherMaj().then(() => console.log('  Version de l\'application : ' + etatMaj + '.'));
  else if (process.argv.includes('--installer')) installer(); else if (process.argv.includes('--veiller')) veiller(); else { fs.mkdirSync(PRIVE, { recursive: true }); lancer(); }
}
module.exports = { passer, chercherMaj };
