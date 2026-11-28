import { createSession, score, statistics, validSession } from './engine.js';
import { STORAGE_KEY, THEME_KEY, emptyState, loadState, saveState } from './storage.js';

const main = document.querySelector('main');
const notice = document.querySelector('#notice');
const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c]));
const modeLabel = mode => ({ study: 'Modo estudo', exam: 'Modo simulado', review: 'Revisão de erros' }[mode]);
let bank, subjects, state, storage, saveBlocked = false, page = 'study', resultId = null;
const banks = new Map();
let setup = { mode: 'study', topics: [], count: 10 };

function announce(message) { notice.textContent = message; notice.hidden = !message; }
function persist() {
  if (saveBlocked) return;
  if (!saveState(storage, state)) announce('O navegador não permitiu salvar o progresso. Suas respostas continuam disponíveis enquanto esta página estiver aberta.');
}
function applyTheme(theme) {
  document.documentElement.dataset.theme = theme;
  const button = document.querySelector('#theme');
  button.textContent = theme === 'dark' ? 'Modo claro' : 'Modo escuro';
  button.setAttribute('aria-label', `Ativar ${button.textContent.toLowerCase()}`);
}
try { storage = window.localStorage; applyTheme(storage.getItem(THEME_KEY) || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')); }
catch { applyTheme('light'); }
document.querySelector('#theme').addEventListener('click', () => {
  const theme = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
  applyTheme(theme);
  try { storage.setItem(THEME_KEY, theme); } catch { announce('A preferência de tema vale apenas para esta sessão.'); }
});

function confirmAction(title, description, label) {
  return new Promise(resolve => {
    const dialog = document.querySelector('#confirm-dialog');
    document.querySelector('#dialog-title').textContent = title;
    document.querySelector('#dialog-description').textContent = description;
    document.querySelector('#dialog-confirm').textContent = label;
    dialog.returnValue = 'cancel';
    dialog.addEventListener('close', () => resolve(dialog.returnValue === 'confirm'), { once: true });
    dialog.showModal();
  });
}
function navigate(target, focus = true) {
  page = target;
  document.querySelectorAll('[data-page]').forEach(a => {
    if (a.dataset.page === (target === 'quiz' || target === 'result' ? 'study' : target)) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  });
  if (target === 'quiz' && state.active) renderQuiz();
  else if (target === 'stats') renderStats();
  else if (target === 'sources') renderSources();
  else if (target === 'result') renderResult();
  else renderHome();
  if (focus) { main.focus({ preventScroll: true }); window.scrollTo({ top: 0 }); }
}
function topicName(id) { return bank.topics.find(t => t.id === id)?.title || id; }
function available() { return bank.questions.filter(q => setup.topics.includes(q.topic)).length; }

function renderHome() {
  const stats = statistics(state, bank), count = available();
  main.innerHTML = `<section class="intro"><h1>Um conceito de cada vez.</h1><p>Prepare-se para a AV2 de Teorias Fenomenológicas Existenciais.</p></section>
    ${state.active ? `<section class="resume" aria-label="Sessão em andamento"><div><strong>Seu estudo pode continuar.</strong><p>${modeLabel(state.active.mode)} · ${Object.keys(state.active.answers).length} de ${state.active.questionIds.length} respostas salvas</p></div><button data-action="resume">Continuar sessão</button></section>` : ''}
    ${subjects.length > 1 ? `<div class="subject-picker"><label for="subject">Matéria </label><select id="subject">${subjects.map(s => `<option value="${esc(s.id)}" ${s.id === bank.id ? 'selected' : ''}>${esc(s.title)}</option>`).join('')}</select></div>` : ''}
    <div class="layout"><section class="panel" aria-labelledby="setup-title"><h2 id="setup-title">Prepare sua sessão</h2>
      <div class="modes" role="group" aria-label="Modo de prática"><button data-mode="study" aria-pressed="${setup.mode === 'study'}">Modo estudo</button><button data-mode="exam" aria-pressed="${setup.mode === 'exam'}">Modo simulado</button></div>
      <p class="mode-description">${setup.mode === 'study' ? 'Aprenda com explicações após cada resposta.' : 'Responda no seu ritmo. A correção aparece só no final.'}</p>
      ${setup.mode === 'exam' ? `<div class="count-select"><label for="question-count">Quantidade de questões</label><select id="question-count">${[10,20,40,80].map(n => `<option value="${n}" ${setup.count === n ? 'selected' : ''}>${n}</option>`).join('')}</select></div>` : ''}
      <fieldset><legend class="sr-only">Temas para estudar</legend>${bank.topics.map(t => `<label class="topic-row"><input type="checkbox" name="topic" value="${esc(t.id)}" ${setup.topics.includes(t.id) ? 'checked' : ''}><span>${esc(t.title)}</span><span class="count">${bank.questions.filter(q => q.topic === t.id).length}</span></label>`).join('')}</fieldset>
      <div class="actions"><button id="start" data-action="start" ${!count ? 'disabled' : ''}>${setup.mode === 'study' ? 'Começar a estudar' : 'Começar simulado'}</button><p id="selection-count" aria-live="polite">${selectionText(count)}</p></div>
    </section><aside class="journey"><h2>Seu percurso</h2><div class="big">${stats.total}</div><p>questões respondidas</p><hr><h3>${stats.total ? `${Math.round(stats.correct * 100 / stats.total)}% de acertos.` : 'Ainda é o começo.'}</h3><p>${stats.total ? `${stats.unique} de ${bank.questions.length} questões diferentes praticadas.` : 'Seu progresso fica salvo neste navegador.'}</p><button class="secondary" data-action="review" ${!stats.wrongIds.length ? 'disabled' : ''}>Revisar erros${stats.wrongIds.length ? ` (${stats.wrongIds.length})` : ''}</button></aside></div>`;
}
function selectionText(count) {
  if (!count) return 'Selecione pelo menos um tema.';
  if (setup.mode === 'exam' && count < setup.count) return `${count} disponíveis: o simulado terá ${count} questões.`;
  return `${setup.mode === 'exam' ? setup.count : count} questões selecionadas`;
}
async function start(mode = setup.mode, ids) {
  if (state.active && !(await confirmAction('Iniciar outra sessão?', 'A sessão atual será encerrada. Respostas já confirmadas no modo estudo ficam no histórico; um simulado incompleto não será pontuado.', 'Iniciar nova sessão'))) return;
  if (state.active?.mode !== 'exam' && state.active?.confirmed.length) {
    const previous = state.active;
    // Keep only confirmed questions so an interrupted study is not scored as errors.
    state.history.push({ ...previous, questionIds: [...previous.confirmed], index: 0, completedAt: new Date().toISOString(), partial: true });
  }
  state.active = createSession(bank, { mode, topics: setup.topics, count: ids ? ids.length : mode === 'exam' ? setup.count : undefined, questionIds: ids });
  persist(); navigate('quiz');
}

function references(q) {
  return `<div class="references"><p><strong>Roteiro de estudo:</strong> p. ${q.pdf.pages.map(esc).join(', ')} · ${esc(q.pdf.section)}${q.pdf.guide ? ` · ${esc(q.pdf.guide)}` : ''}.</p><p><strong>Fundamentação complementar:</strong></p><ul>${q.sourceIds.map(id => {
    const s = bank.sources.find(x => x.id === id);
    return s ? `<li><a href="${esc(s.url)}" target="_blank" rel="noopener noreferrer">${esc(s.title)}</a>${s.detail ? ` — ${esc(s.detail)}` : ''}</li>` : '';
  }).join('')}</ul></div>`;
}
function explanation(q, oid, label) {
  const o = q.options.find(x => x.id === oid);
  return o ? `<div class="explanation"><strong>${label}</strong><p>${esc(o.explanation)}</p></div>` : '';
}
function feedback(q, chosen) {
  const correct = chosen === q.correctOptionId;
  return `<section class="feedback ${correct ? 'good' : 'bad'}" aria-label="Correção"><h3>${correct ? 'Resposta correta.' : 'Vamos entender essa diferença.'}</h3>
    ${explanation(q, chosen, correct ? 'Por que está correta' : 'Sua alternativa')}
    ${!correct ? explanation(q, q.correctOptionId, 'Por que a resposta correta é esta') : ''}
    <details><summary>Entender as outras alternativas</summary>${q.options.filter(o => o.id !== chosen && o.id !== q.correctOptionId).map(o => `<div class="explanation"><strong>${esc(o.text)}</strong><p>${esc(o.explanation)}</p></div>`).join('')}</details>
    ${references(q)}</section>`;
}
function renderQuiz() {
  const s = state.active, id = s.questionIds[s.index], q = bank.questions.find(x => x.id === id);
  const confirmed = s.confirmed.includes(id), show = s.mode !== 'exam' && confirmed;
  const chosen = s.answers[id], answered = Object.keys(s.answers).length;
  main.innerHTML = `<div class="quiz"><div class="quiz-top"><p><strong>${modeLabel(s.mode)}</strong><br><span class="muted small">${esc(bank.title)}</span></p><button class="secondary" data-action="pause">Salvar e sair</button></div>
    <div class="progress-label"><span>Questão ${s.index + 1} de ${s.questionIds.length}</span><span>${answered} respondidas</span></div><progress value="${answered}" max="${s.questionIds.length}" aria-label="Questões respondidas"></progress>
    <section class="panel question-panel"><p class="question-meta">${esc(topicName(q.topic))}</p><form id="answer-form"><fieldset><legend class="question-title">${esc(q.prompt)}</legend>
    ${s.optionOrders[id].map((oid, i) => {
      const o = q.options.find(x => x.id === oid), ok = show && oid === q.correctOptionId, wrong = show && chosen === oid && !ok;
      return `<label class="option ${ok ? 'correct' : wrong ? 'incorrect' : ''}"><input type="radio" name="answer" value="${esc(oid)}" ${chosen === oid ? 'checked' : ''} ${show ? 'disabled' : ''}><span><span class="option-label">${String.fromCharCode(65+i)}.</span>${esc(o.text)}${ok || wrong ? `<span class="result-tag">${ok ? 'Resposta correta' : 'Sua resposta · incorreta'}</span>` : ''}</span></label>`;
    }).join('')}</fieldset>
    <div class="actions">${s.mode === 'exam' ? `<button type="button" class="secondary" data-action="previous" ${s.index === 0 ? 'disabled' : ''}>Anterior</button><button type="button" data-action="${s.index === s.questionIds.length - 1 ? 'finish' : 'next'}">${s.index === s.questionIds.length - 1 ? 'Finalizar simulado' : 'Próxima questão'}</button>` : show ? `<button type="button" data-action="next">${s.index === s.questionIds.length - 1 ? 'Ver resultado' : 'Próxima questão'}</button>` : `<button type="submit" id="confirm-answer" ${!chosen ? 'disabled' : ''}>Confirmar resposta</button>`}</div></form>
    ${show ? feedback(q, chosen) : s.mode === 'exam' ? '<p class="small muted section-space">Você pode voltar e alterar respostas. O gabarito será mostrado ao finalizar.</p>' : ''}</section></div>`;
  document.querySelector('#answer-form').addEventListener('submit', e => {
    e.preventDefault();
    if (!s.answers[id] || s.confirmed.includes(id)) return;
    s.confirmed.push(id); persist(); renderQuiz();
    const section = document.querySelector('.feedback'); section.tabIndex = -1; section.focus({ preventScroll: true }); section.scrollIntoView({ block: 'nearest', behavior: 'auto' });
  });
}
async function finish() {
  const s = state.active, unanswered = s.questionIds.filter(id => !s.answers[id]).length;
  if (unanswered && !(await confirmAction('Finalizar com respostas em branco?', `${unanswered} questão(ões) sem resposta contará(ão) como erro no resultado. Você também pode cancelar e completar o simulado.`, 'Finalizar simulado'))) return;
  // Explicit blank answers retain a stable ID sentinel and count toward review.
  for (const id of s.questionIds) if (!s.answers[id]) s.answers[id] = '__blank__';
  s.confirmed = [...s.questionIds];
  s.completedAt = new Date().toISOString();
  state.history.push(s); state.active = null; resultId = s.id;
  persist(); navigate('result');
}

function renderStats() {
  const st = statistics(state, bank), history = state.history.filter(s => s.subject === bank.id);
  main.innerHTML = `<section class="page-heading"><h1>Seu percurso de aprendizagem.</h1><p>Cada tentativa conta. Os percentuais incluem repetições; a revisão usa sua resposta mais recente em cada questão. Simulados em andamento só entram aqui quando finalizados.</p></section>
    <div class="metrics"><div class="metric"><strong>${st.total}</strong><span>respostas registradas</span></div><div class="metric"><strong>${st.correct}</strong><span>acertos</span></div><div class="metric"><strong>${st.wrong}</strong><span>erros</span></div><div class="metric"><strong>${st.unique}/${bank.questions.length}</strong><span>questões diferentes</span></div></div>
    <div class="layout"><section><h2>Acertos por tema</h2>${bank.topics.map(t => {
      const v = st.topics[t.id], percent = v.total ? Math.round(v.correct * 100 / v.total) : 0;
      return `<div class="topic-stats"><div><strong>${esc(t.title)}</strong><small>${v.correct} acertos em ${v.total} respostas</small></div><progress value="${percent}" max="100" aria-label="${esc(t.title)}: ${percent}% de acertos"></progress><span>${v.total ? `${percent}%` : '—'}</span></div>`;
    }).join('')}</section><aside class="journey"><h2>Volte ao que importa.</h2><p>${st.wrongIds.length ? `${st.wrongIds.length} questões para rever com calma. Ao acertar novamente, elas saem desta lista.` : 'Nenhum erro pendente para revisar. Continue praticando os temas.'}</p><button data-action="review" ${!st.wrongIds.length ? 'disabled' : ''}>Revisar erros</button><button class="secondary" data-action="home">Preparar nova sessão</button></aside></div>
    <section class="section-space"><h2>Histórico de sessões</h2>${history.length ? [...history].reverse().map(s => {
      const r = score(s, bank);
      return `<div class="history-item"><div><strong>${modeLabel(s.mode)}${s.partial ? ' · parcial' : ''}</strong><p class="small muted">${esc(new Date(s.completedAt).toLocaleString('pt-BR'))} · ${r.correct}/${r.total} acertos · ${r.percent}%</p></div><button class="secondary" data-result="${esc(s.id)}">Ver respostas</button></div>`;
    }).join('') : '<p class="muted">Suas sessões concluídas aparecerão aqui.</p>'}</section>
    <section class="section-space"><h2>Seus dados, neste navegador.</h2><p class="muted">O Ana Quiz não envia respostas ou resultados a servidores. Limpar os dados do navegador apaga seu progresso. O histórico não é sincronizado entre dispositivos.</p><button class="danger" data-action="reset">Reiniciar progresso</button></section>`;
}
function renderResult() {
  const s = state.history.find(x => x.id === resultId);
  if (!s) { navigate('stats'); return; }
  const r = score(s, bank);
  main.innerHTML = `<div class="quiz"><section class="result-header"><h1>${s.partial ? 'Seu estudo até aqui.' : 'Mais um passo no seu estudo.'}</h1><div class="score-circle">${r.percent}%</div><p><strong>${r.correct} acertos</strong> · ${r.wrong} erros · ${r.total} questões</p><p class="muted">${modeLabel(s.mode)}${s.partial ? ' · sessão parcial' : ''}</p><div class="actions" style="justify-content:center"><button data-action="review-session" data-session="${esc(s.id)}" ${!r.wrong ? 'disabled' : ''}>Revisar erros desta sessão</button><button class="secondary" data-action="home">Voltar ao início</button></div></section>
    <section class="result-review"><h2>Entenda suas respostas</h2>${s.questionIds.map((id, i) => {
      const q = bank.questions.find(x => x.id === id), chosen = s.answers[id], ok = chosen === q.correctOptionId;
      const option = q.options.find(o => o.id === chosen), correct = q.options.find(o => o.id === q.correctOptionId);
      return `<article class="result-question"><p class="question-meta">${i+1}. ${esc(topicName(q.topic))} · ${ok ? 'Correta' : 'Incorreta'}</p><h3>${esc(q.prompt)}</h3><p class="answer-line ${ok ? '' : 'wrong'}"><strong>Sua resposta:</strong> ${option ? esc(option.text) : 'Em branco'}</p>${!ok ? `<p class="answer-line"><strong>Resposta correta:</strong> ${esc(correct.text)}</p>` : ''}<details><summary>Ver explicações e referências</summary>${feedback(q, chosen)}</details></article>`;
    }).join('')}</section></div>`;
}
function renderSources() {
  main.innerHTML = `<div class="reading"><section class="page-heading"><h1>Entender também é ir à fonte.</h1><p>As 80 questões são autorais e seguem os temas do roteiro da AV2. O PDF orienta o estudo; não contém um gabarito oficial. As explicações usam as referências complementares identificadas em cada questão.</p></section>
    <section><h2>Roteiro fornecido</h2><p>Estudo Dirigido Guiado — AV2 de Teorias Fenomenológicas Existenciais, 5 páginas. Cada questão informa a página, a seção e a pergunta-guia correspondente. O documento original não é publicado.</p></section>
    <section class="section-space"><h2>Referências complementares</h2>${bank.sources.map(s => `<article class="source-item"><h3><a href="${esc(s.url)}" target="_blank" rel="noopener noreferrer">${esc(s.title)}</a></h3><p>${esc(s.detail || '')}</p></article>`).join('')}</section>
    <section class="section-space"><h2>Notas de leitura</h2><p>As vinhetas são situações didáticas, não instrumentos de diagnóstico. Diferenças entre autores são preservadas; formulações do roteiro não devem ser tomadas como consensos de toda a fenomenologia.</p>${(bank.editorialNotes || []).map(n => `<p>${esc(typeof n === 'string' ? n : n.text || n.note || JSON.stringify(n))}</p>`).join('')}</section></div>`;
}

main.addEventListener('change', async e => {
  const el = e.target;
  if (el.name === 'topic') {
    setup.topics = [...main.querySelectorAll('[name=topic]:checked')].map(x => x.value);
    document.querySelector('#selection-count').textContent = selectionText(available());
    document.querySelector('#start').disabled = !available();
  } else if (el.id === 'question-count') {
    setup.count = Number(el.value); document.querySelector('#selection-count').textContent = selectionText(available());
  } else if (el.name === 'answer') {
    const s = state.active, id = s.questionIds[s.index];
    if (s.mode !== 'exam' && s.confirmed.includes(id)) return;
    s.answers[id] = el.value; persist();
    const button = document.querySelector('#confirm-answer'); if (button) button.disabled = false;
  } else if (el.id === 'subject') {
    if (state.active) { announce('Conclua sua sessão atual antes de mudar de matéria.'); el.value = bank.id; return; }
    await loadBank(subjects.find(s => s.id === el.value)); navigate('study');
  }
});
main.addEventListener('click', async e => {
  const button = e.target.closest('button'); if (!button) return;
  if (button.dataset.mode) { setup.mode = button.dataset.mode; renderHome(); main.querySelector(`[data-mode="${setup.mode}"]`).focus(); return; }
  if (button.dataset.result) { resultId = button.dataset.result; navigate('result'); return; }
  const action = button.dataset.action;
  if (action === 'start') await start();
  else if (action === 'resume') navigate('quiz');
  else if (action === 'home' || action === 'pause') { persist(); navigate('study'); }
  else if (action === 'review') await start('review', statistics(state, bank).wrongIds);
  else if (action === 'review-session') {
    const s = state.history.find(x => x.id === button.dataset.session);
    await start('review', s.questionIds.filter(id => s.answers[id] !== bank.questions.find(q => q.id === id).correctOptionId));
  } else if (action === 'previous') { state.active.index--; persist(); navigate('quiz'); }
  else if (action === 'next') {
    if (state.active.index < state.active.questionIds.length - 1) { state.active.index++; persist(); navigate('quiz'); }
    else await finish();
  } else if (action === 'finish') await finish();
  else if (action === 'reset' && await confirmAction('Reiniciar todo o progresso?', 'Isso apaga o histórico, a sessão em andamento e a lista de erros do Ana Quiz neste navegador. Esta ação não pode ser desfeita.', 'Apagar meu progresso')) {
    state = emptyState(); saveBlocked = false; announce('Progresso reiniciado.'); persist(); navigate('stats');
  }
});
document.querySelectorAll('a[data-page], a.brand').forEach(a => a.addEventListener('click', e => {
  if (!bank) return; e.preventDefault(); history.replaceState(null, '', a.getAttribute('href')); navigate(a.dataset.page || 'study');
}));
window.addEventListener('hashchange', () => {
  const target = location.hash.slice(1);
  // The accessibility skip link changes only focus, never the current quiz view.
  if (bank && ['study', 'stats', 'sources'].includes(target)) navigate(target);
});
window.addEventListener('storage', e => {
  if (e.key === STORAGE_KEY && bank) {
    const loaded = loadState(storage, s => validStoredSession(s)); state = loaded.state; saveBlocked = !!loaded.blocked;
    announce(loaded.warning || 'O progresso foi atualizado em outra aba. Os dados mais recentes foram carregados.'); navigate('study');
  }
  if (e.key === THEME_KEY && ['light','dark'].includes(e.newValue)) applyTheme(e.newValue);
});
function validStoredSession(s) {
  // Completed blank answers are represented explicitly, not as option indices.
  const normalized = s && { ...s, answers: { ...s.answers } };
  if (!normalized) return false;
  const subjectBank = banks.get(s.subject);
  if (!subjectBank) return false;
  for (const id of Object.keys(normalized.answers)) if (normalized.answers[id] === '__blank__' && s.completedAt) normalized.answers[id] = subjectBank.questions.find(q => q.id === id)?.correctOptionId;
  return validSession(normalized, subjectBank);
}
async function json(url) { const r = await fetch(url, { cache: 'no-cache' }); if (!r.ok) throw new Error(`Arquivo indisponível (${r.status}).`); return r.json(); }
async function loadBank(subject) {
  bank = banks.get(subject.id); setup.topics = bank.topics.map(t => t.id);
}
async function init() {
  try {
    subjects = (await json('./data/subjects.json')).subjects;
    await Promise.all(subjects.map(async s => banks.set(s.id, await json(s.file))));
    const loaded = loadState(storage, validStoredSession); state = loaded.state; saveBlocked = !!loaded.blocked;
    if (loaded.warning) announce(loaded.warning);
    await loadBank(subjects.find(s => s.id === state.active?.subject) || subjects[0]);
    navigate(['stats','sources'].includes(location.hash.slice(1)) ? location.hash.slice(1) : 'study', false);
  } catch (error) {
    main.innerHTML = '<section class="error"><h1>Não foi possível abrir o quiz.</h1><p>Confira sua conexão e tente recarregar a página. O Ana Quiz deve ser aberto por um endereço HTTP, como o GitHub Pages.</p><button id="retry">Tentar novamente</button></section>';
    document.querySelector('#retry').onclick = () => location.reload();
    announce(error.message);
  }
}
init();
