// Everything is stored only on the device (localStorage). There is no server.
const KEY = 'deberz.v1';
let S = null;

export const uid = () => Math.random().toString(36).slice(2, 10);

export function state() {
  if (S) return S;
  try { S = JSON.parse(localStorage.getItem(KEY)); } catch (e) { console.warn('deberz: cannot read data', e); }
  S = S && typeof S === 'object' ? S : {};
  S.teams ??= []; // {id,name,members[]}: saved teams and players
  S.games ??= [];
  S.currentId ??= null;
  S.last ??= null; // the last lineup for "play again"
  return S;
}

export function save() {
  try { localStorage.setItem(KEY, JSON.stringify(state())); }
  catch (e) { console.warn('deberz: cannot save data', e); toast?.('Could not save: device storage is full or blocked'); }
}

let toast = null;
export const setToast = (fn) => { toast = fn; };

export function exportJson() { return JSON.stringify(state(), null, 1); }
export function importJson(text) {
  const d = JSON.parse(text);
  if (!d || !Array.isArray(d.games) || !Array.isArray(d.teams)) throw new Error('This is not a Deberz file');
  S = d; save();
}
