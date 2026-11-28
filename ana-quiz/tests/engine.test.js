import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createSession, shuffle, score, statistics, validSession } from '../js/engine.js';
import { emptyState, loadState, saveState, STORAGE_KEY } from '../js/storage.js';
const bank = JSON.parse(readFileSync(new URL('../data/fenomenologia-av2.json', import.meta.url)));
const all = bank.topics.map(t => t.id);

test('80 unique questions with prescribed distribution and complete references', () => {
  assert.equal(bank.questions.length, 80);
  assert.equal(new Set(bank.questions.map(q => q.id)).size, 80);
  const expected = { kierkegaard:10, heidegger:10, sartre:15, depressao:10, recusas:10, yalom:15, husserl:10 };
  for (const [id, count] of Object.entries(expected)) assert.equal(bank.questions.filter(q => q.topic === id).length, count, id);
  assert.equal(new Set(bank.questions.map(q => q.prompt)).size,80);
  for (const q of bank.questions) {
    assert.ok(q.prompt.trim().length > 0, q.id);
    assert.equal(q.options.length,4, q.id);
    assert.equal(new Set(q.options.map(o=>o.id)).size,4,q.id);
    assert.equal(new Set(q.options.map(o=>o.text)).size,4,q.id);
    assert.equal(q.options.filter(o=>o.id===q.correctOptionId).length,1,q.id);
    for (const o of q.options) { assert.ok(o.text.length>5,q.id); assert.ok(o.explanation.length>35,q.id); }
    assert.ok(all.includes(q.topic),q.id);
    assert.ok(q.pdf.pages.length && q.pdf.pages.every(p=>Number.isInteger(p)&&p>=1&&p<=5),q.id);
    assert.ok(q.pdf.section && q.pdf.guide,q.id);
    assert.ok(q.sourceIds.length && q.sourceIds.every(id=>bank.sources.some(s=>s.id===id&&s.url.startsWith('https://'))),q.id);
  }
});
test('shuffle is a permutation, does not mutate input, and changes order', () => {
  const input=[1,2,3,4,5], output=shuffle(input,()=>0);
  assert.deepEqual(input,[1,2,3,4,5]);assert.notDeepEqual(output,input);assert.deepEqual(output.toSorted(),input);
});
test('all exam lengths, topic filters and small pools are respected', () => {
  for(const count of [10,20,40,80]) {
    const s=createSession(bank,{mode:'exam',topics:all,count});
    assert.equal(s.questionIds.length,count);assert.equal(new Set(s.questionIds).size,count);assert.ok(validSession(s,bank));
  }
  const s=createSession(bank,{mode:'exam',topics:['kierkegaard'],count:80});
  assert.equal(s.questionIds.length,10);
  assert.ok(s.questionIds.every(id=>bank.questions.find(q=>q.id===id).topic==='kierkegaard'));
  assert.throws(()=>createSession(bank,{mode:'study',topics:[]}));
});
test('answer IDs survive independent option and question shuffles', () => {
  for(let i=0;i<30;i++) {
    const s=createSession(bank,{mode:'exam',topics:all,count:80});
    for(const q of bank.questions) { assert.deepEqual([...s.optionOrders[q.id]].sort(),q.options.map(o=>o.id).sort());s.answers[q.id]=q.correctOptionId; }
    assert.deepEqual(score(s,bank),{correct:80,wrong:0,total:80,percent:100});
    s.answers[s.questionIds[0]]='__blank__';assert.equal(score(s,bank).wrong,1);
  }
});
test('unconfirmed study and unfinished exam never leak into performance', () => {
  const state=emptyState();state.active=createSession(bank,{mode:'exam',topics:all,count:10});
  const id=state.active.questionIds[0];state.active.answers[id]=bank.questions.find(q=>q.id===id).correctOptionId;
  assert.equal(statistics(state,bank).total,0);
  state.active.mode='study';assert.equal(statistics(state,bank).total,0);
  state.active.confirmed.push(id);assert.equal(statistics(state,bank).correct,1);
});
test('latest confirmed answer clears an error without erasing attempt history', () => {
  const state=emptyState(), q=bank.questions[0];
  const first=createSession(bank,{mode:'study',questionIds:[q.id]});
  first.answers[q.id]=q.options.find(o=>o.id!==q.correctOptionId).id;first.confirmed=[q.id];state.history.push(first);
  assert.deepEqual(statistics(state,bank).wrongIds,[q.id]);
  state.active=createSession(bank,{mode:'review',questionIds:[q.id]});state.active.answers[q.id]=q.correctOptionId;state.active.confirmed=[q.id];
  const st=statistics(state,bank);assert.equal(st.total,2);assert.equal(st.correct,1);assert.equal(st.wrong,1);assert.deepEqual(st.wrongIds,[]);assert.equal(st.unique,1);
});
test('storage roundtrip preserves exact order, selections and position', () => {
  const memory=new Map(),storage={getItem:k=>memory.get(k),setItem:(k,v)=>memory.set(k,v)};
  const state=emptyState();state.active=createSession(bank,{mode:'study',topics:all});state.active.index=3;
  const id=state.active.questionIds[3];state.active.answers[id]=bank.questions.find(q=>q.id===id).options[1].id;
  assert.ok(saveState(storage,state));assert.deepEqual(loadState(storage,s=>validSession(s,bank)).state,state);
  memory.set(STORAGE_KEY,'broken');assert.ok(loadState(storage,()=>true).blocked);
  memory.set(STORAGE_KEY,JSON.stringify({...state,schemaVersion:2}));assert.ok(loadState(storage,()=>true).blocked);
  assert.equal(saveState({setItem(){throw Error('quota');}},state),false);
});
test('invalid saved order and selections cannot corrupt scoring', () => {
  const s=createSession(bank,{mode:'study',topics:all});
  s.optionOrders[s.questionIds[0]]=['a','a','c','d'];assert.equal(validSession(s,bank),false);
});
