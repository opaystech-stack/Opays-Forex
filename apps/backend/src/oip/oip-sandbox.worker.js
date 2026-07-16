'use strict';
/*
 * Worker thread hébergeant l'Isolate V8 (isolated-vm).
 *
 * Pourquoi un worker : le host Callback de isolated-vm DOIT être SYNCHRONE et
 * retourner une valeur « plain » (un string JSON). Or le provider OIP est
 * asynchrone (DB Nest). On ne peut pas « await » côté worker sans blocage
 * event-loop, et `deasync` n'est pas buildable sur cet environnement (pas de
 * toolchain C++). On fait donc tourner l'Isolate DANS le worker : le host
 * Callback sync bloque le thread du worker via `Atomics.wait` (le worker, pas
 * le thread principal), pendant que le thread principal exécute le provider
 * Nest réel, écrit le JSON dans une SharedArrayBuffer et réveille le worker via
 * `Atomics.notify` (réveil futex, sans dépendre de la event-loop). Le provider
 * reste sur le thread principal => isolation tenant + assertions de test valides.
 *
 * Transfert de chaîne via SharedArrayBuffer : encodage UTF-16LE natif
 * (charCodeAt / fromCharCode), robuste et sans dépendance TextEncoder.
 */
const { parentPort, workerData } = require('worker_threads');
const ivm = require('isolated-vm');

const SAB = workerData.sab; // SharedArrayBuffer
const HEADER = 8; // 2 x Int32 (ctrl[0] statut, ctrl[1] longueur)
const STR_OFF = HEADER;
const STR_UNITS = (SAB.byteLength - HEADER) / 2; // nb de char UTF-16
const ctrl = new Int32Array(SAB, 0, 2); // [0] statut, [1] longueur (en unités UTF-16)
const strView = new Uint16Array(SAB, STR_OFF, STR_UNITS);

function writeString(s) {
  const len = Math.min(s.length, STR_UNITS);
  for (let i = 0; i < len; i++) strView[i] = s.charCodeAt(i);
  ctrl[1] = len;
}

function readString() {
  const len = ctrl[1];
  let out = '';
  for (let i = 0; i < len; i++) out += String.fromCharCode(strView[i]);
  return out;
}

const isolate = new ivm.Isolate({ memoryLimit: 128 });

async function runSkill(skillCode) {
  const context = await isolate.createContext();

  // hostCall SYNCHRONE : poste l'appel au thread principal et attend (bloque le worker).
  const hostCall = new ivm.Callback((name, argsJson) => {
    parentPort.postMessage({ type: 'call', name, argsJson });
    Atomics.wait(ctrl, 0, 0); // bloque le worker jusqu'au notify du principal
    const status = ctrl[0];
    const out = readString();
    ctrl[0] = 0;
    if (status === 2) throw new Error(out);
    return out;
  });

  const done = new ivm.Callback((_err, out) => {
    parentPort.postMessage({ type: 'done', json: out });
  }, { async: true });

  context.global.setSync('hostCall', hostCall);
  context.global.setSync('done', done);
  context.global.setSync('__ctx', JSON.stringify(runSkill._ctx), { copy: true });
  context.global.setSync('__args', JSON.stringify(runSkill._args), { copy: true });

  const script = `
    const call = (name, a) => JSON.parse(hostCall(name, JSON.stringify(a)));
    globalThis.sdk = {
      listCustomers: () => call('listCustomers', []),
      listProducts: () => call('listProducts', []),
      getStock: (p) => call('getStock', [p]),
      creerVente: (p) => call('creerVente', [p]),
      creerFacture: (p) => call('creerFacture', [p]),
      enregistrerMouvement: (p) => call('enregistrerMouvement', [p]),
      autoBulkBreak: (p, q) => call('autoBulkBreak', [p, q]),
    };
    (async () => {
      try {
        const result = await (async () => { ${skillCode} })();
        done(undefined, JSON.stringify({ ok: true, result }));
      } catch (e) {
        done(undefined, JSON.stringify({ ok: false, error: String((e && e.message) || e) }));
      }
    })();
  `;
  await context.evalClosure(script);
}

parentPort.on('message', (msg) => {
  if (msg.type === 'run') {
    runSkill._ctx = msg.ctx;
    runSkill._args = msg.args;
    runSkill(msg.skillCode).catch((e) => {
      parentPort.postMessage({ type: 'done', json: JSON.stringify({ ok: false, error: String((e && e.message) || e) }) });
    });
  } else if (msg.type === 'result') {
    // le thread principal a résolu le provider : on écrit et on réveille le worker
    if (msg.error) {
      writeString(msg.error);
      ctrl[0] = 2;
    } else {
      writeString(msg.out || '');
      ctrl[0] = 1;
    }
    Atomics.notify(ctrl, 0);
  }
});
