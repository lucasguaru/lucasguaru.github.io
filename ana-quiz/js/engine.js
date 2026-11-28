// Pure quiz logic. Option IDs, never visual positions, determine correctness.
export function shuffle(items, random = Math.random) {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

export function createSession(bank, { mode, topics, count, questionIds }) {
  const candidates = bank.questions.filter(q => questionIds ? questionIds.includes(q.id) : topics.includes(q.topic));
  const order = shuffle(candidates).slice(0, count ?? candidates.length);
  if (!order.length) throw new Error('Selecione pelo menos um tema com questões disponíveis.');
  return {
    id: globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random()}`,
    subject: bank.id, mode, startedAt: new Date().toISOString(),
    questionIds: order.map(q => q.id),
    optionOrders: Object.fromEntries(order.map(q => [q.id, shuffle(q.options.map(o => o.id))])),
    answers: {}, confirmed: [], index: 0, completedAt: null,
  };
}

export function score(session, bank) {
  const byId = new Map(bank.questions.map(q => [q.id, q]));
  const correct = session.questionIds.filter(id => session.answers[id] === byId.get(id)?.correctOptionId).length;
  const total = session.questionIds.length;
  return { correct, wrong: total - correct, total, percent: total ? Math.round(correct * 100 / total) : 0 };
}

export function statistics(state, bank) {
  const attempts = [...state.history];
  if (state.active && state.active.mode !== 'exam') attempts.push(state.active);
  const byId = new Map(bank.questions.map(q => [q.id, q]));
  const topics = Object.fromEntries(bank.topics.map(t => [t.id, { total: 0, correct: 0 }]));
  const latest = new Map();
  let total = 0, correct = 0;
  for (const s of attempts) {
    if (s.subject !== bank.id) continue;
    for (const id of s.confirmed) {
      const q = byId.get(id);
      if (!q) continue;
      const ok = s.answers[id] === q.correctOptionId;
      total++; correct += Number(ok);
      topics[q.topic].total++; topics[q.topic].correct += Number(ok);
      latest.set(id, ok);
    }
  }
  return { total, correct, wrong: total - correct, unique: latest.size, topics,
    wrongIds: [...latest].filter(([, ok]) => !ok).map(([id]) => id) };
}

export function validSession(s, bank) {
  if (!s || s.subject !== bank.id || !['study', 'exam', 'review'].includes(s.mode) || typeof s.id !== 'string') return false;
  if (!Array.isArray(s.questionIds) || !s.questionIds.length || new Set(s.questionIds).size !== s.questionIds.length) return false;
  if (!Number.isInteger(s.index) || s.index < 0 || s.index >= s.questionIds.length || !s.answers || !s.optionOrders || !Array.isArray(s.confirmed)) return false;
  if (new Set(s.confirmed).size !== s.confirmed.length || Object.keys(s.answers).some(id => !s.questionIds.includes(id))) return false;
  if (typeof s.startedAt !== 'string' || !Number.isFinite(Date.parse(s.startedAt)) || (s.completedAt !== null && (typeof s.completedAt !== 'string' || !Number.isFinite(Date.parse(s.completedAt))))) return false;
  const byId = new Map(bank.questions.map(q => [q.id, q]));
  return s.questionIds.every(id => {
    const q = byId.get(id), order = s.optionOrders[id];
    return q && Array.isArray(order) && order.length === q.options.length && new Set(order).size === order.length
      && order.every(oid => q.options.some(o => o.id === oid))
      && (!Object.hasOwn(s.answers, id) || order.includes(s.answers[id]));
  }) && s.confirmed.every(id => s.questionIds.includes(id) && Object.hasOwn(s.answers, id));
}
