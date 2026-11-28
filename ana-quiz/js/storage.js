export const STORAGE_KEY = 'ana-quiz:progress:v1';
export const THEME_KEY = 'ana-quiz:theme:v1';
export const emptyState = () => ({ schemaVersion: 1, active: null, history: [] });

export function loadState(storage, validateSession) {
  try {
    const raw = storage.getItem(STORAGE_KEY);
    if (!raw) return { state: emptyState() };
    const s = JSON.parse(raw);
    if (s.schemaVersion !== 1 || !Array.isArray(s.history) || s.history.some(x => !validateSession(x)) || (s.active && !validateSession(s.active))) {
      throw new Error('Formato de progresso incompatível.');
    }
    return { state: s };
  } catch {
    return { state: emptyState(), warning: 'Não foi possível recuperar o progresso salvo. Você pode estudar nesta sessão. Para liberar um novo salvamento, use “Reiniciar progresso” em Desempenho.', blocked: true };
  }
}

export function saveState(storage, state) {
  try { storage.setItem(STORAGE_KEY, JSON.stringify(state)); return true; }
  catch { return false; }
}
