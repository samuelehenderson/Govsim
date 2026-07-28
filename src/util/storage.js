/**
 * Save and load.
 *
 * The whole game state is a plain JSON-serialisable object, including the RNG
 * position, so a save resumes the exact sequence it would have followed. There
 * is no server; everything lives in localStorage.
 */

const KEY = 'astoria.save.v1';
const AUTOSAVE_KEY = 'astoria.autosave.v1';

function available() {
  try {
    const probe = '__astoria_probe__';
    localStorage.setItem(probe, '1');
    localStorage.removeItem(probe);
    return true;
  } catch {
    return false;
  }
}

export const storageAvailable = available();

export function saveGame(state, key = KEY) {
  if (!storageAvailable) return { ok: false, reason: 'Storage is unavailable in this browser context.' };
  try {
    const payload = JSON.stringify({ savedAt: new Date().toISOString(), version: 1, state });
    localStorage.setItem(key, payload);
    return { ok: true, bytes: payload.length };
  } catch (error) {
    return { ok: false, reason: `Could not save: ${error.message}` };
  }
}

export function loadGame(key = KEY) {
  if (!storageAvailable) return { ok: false, reason: 'Storage is unavailable in this browser context.' };
  const raw = localStorage.getItem(key);
  if (!raw) return { ok: false, reason: 'No saved campaign found.' };
  try {
    const parsed = JSON.parse(raw);
    if (!parsed?.state?.meta) return { ok: false, reason: 'That save file is not readable.' };
    return { ok: true, state: parsed.state, savedAt: parsed.savedAt };
  } catch (error) {
    return { ok: false, reason: `Could not read the save: ${error.message}` };
  }
}

export function hasSave(key = KEY) {
  return storageAvailable && localStorage.getItem(key) != null;
}

export function clearSave(key = KEY) {
  if (storageAvailable) localStorage.removeItem(key);
}

export const autosave = (state) => saveGame(state, AUTOSAVE_KEY);
export const loadAutosave = () => loadGame(AUTOSAVE_KEY);
export const hasAutosave = () => hasSave(AUTOSAVE_KEY);

/** Export the campaign as a downloadable file, for keeping or sharing a run. */
export function downloadSave(state) {
  const blob = new Blob([JSON.stringify({ savedAt: new Date().toISOString(), version: 1, state }, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `astoria-${state.meta.scenarioId ?? 'campaign'}-q${state.meta.turn}.json`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Read a campaign back from a file the player chose. */
export function readSaveFile(file) {
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result));
        if (!parsed?.state?.meta) return resolve({ ok: false, reason: 'That file is not an Astoria campaign.' });
        resolve({ ok: true, state: parsed.state });
      } catch (error) {
        resolve({ ok: false, reason: `Could not read that file: ${error.message}` });
      }
    };
    reader.onerror = () => resolve({ ok: false, reason: 'Could not read that file.' });
    reader.readAsText(file);
  });
}
