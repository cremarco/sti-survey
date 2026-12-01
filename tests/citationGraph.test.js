import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { buildCitationGraph, getBibliographicReferences } from '../src/lib/citationGraph.js';

const readData = (filename) => JSON.parse(readFileSync(new URL(`../public/data/${filename}`, import.meta.url), 'utf-8'));

test('different papers by the same author in the same year remain separate', () => {
  const survey = [
    {
      id: 'paper-a',
      firstAuthor: 'Rossi',
      year: 2021,
      citations: { references: [{ ref: 'paper-b' }, { ref: 'paper-b' }, { ref: 'external-paper' }] },
    },
    { id: 'paper-b', firstAuthor: 'Rossi', year: 2021 },
    { id: 'older-paper', firstAuthor: 'Rossi', year: 2020, citations: [{ ref: 'paper-b' }] },
  ];

  const graph = buildCitationGraph(survey);
  assert.notEqual(graph.labels.get('paper-a'), graph.labels.get('paper-b'));
  assert.equal(getBibliographicReferences(survey[0]).length, 3);
  assert.deepEqual(graph.outgoing.get('paper-a'), ['paper-b']);
  assert.deepEqual(graph.outgoing.get('paper-b'), []);
  assert.deepEqual(graph.incoming.get('paper-b'), ['older-paper', 'paper-a']);
  assert.equal(graph.links, 2);
});

test('same-record references stay in the bibliography and do not form citation edges', () => {
  const alternateReport = { ref: 'paper-a', title: 'Another report of paper A' };
  const paper = { id: 'paper-a', year: 2020, citations: { references: [alternateReport] } };
  const graph = buildCitationGraph([paper]);

  assert.deepEqual(getBibliographicReferences(paper), [alternateReport]);
  assert.deepEqual(graph.outgoing.get(paper.id), []);
  assert.equal(graph.incoming.has(paper.id), false);
  assert.equal(graph.links, 0);
});

test('the shipped citation export matches all unique links in the website graph', () => {
  const graph = buildCitationGraph(readData('sti-survey.json'));
  const edges = readData('data@3.json');
  const expected = [...graph.outgoing].flatMap(([sourceId, targets]) =>
    targets.map((targetId) => `${sourceId}:${targetId}`)
  );
  const actual = edges.filter(({ type }) => type === 'cite')
    .map(({ source_id, target_id }) => `${source_id}:${target_id}`);

  assert.deepEqual(actual.sort(), expected.sort());
  for (const edge of edges) {
    const source = graph.byId.get(edge.source_id);
    const target = graph.byId.get(edge.target_id);
    assert.ok(source && target, 'Every exported endpoint must identify a catalogue record');
    assert.equal(edge.source, source.firstAuthor);
    assert.equal(edge.target, target.firstAuthor);
    assert.equal(edge.source_date, `${source.year}-01-01`);
    assert.equal(edge.target_date, `${target.year}-01-01`);
    if (edge.type === 'evolve') {
      assert.equal(source.firstAuthor, target.firstAuthor);
      assert.ok(source.year < target.year);
    }
  }
});
