import { readFileSync, writeFileSync } from 'node:fs';
import { buildCitationGraph } from '../src/lib/citationGraph.js';

const input = new URL('../public/data/sti-survey.json', import.meta.url);
const output = new URL('../public/data/data@3.json', import.meta.url);
const data = JSON.parse(readFileSync(input, 'utf-8'));
const graph = buildCitationGraph(data);

function publicationDate(paper) {
  const year = Number(paper.year);
  if (!Number.isInteger(year) || year < 1000 || year > 9999) {
    throw new Error(`Invalid publication year for ${paper.id}`);
  }
  return `${year}-01-01`;
}

function edge(type, source, target) {
  return {
    type,
    source: source.firstAuthor,
    source_date: publicationDate(source),
    target: target.firstAuthor,
    target_date: publicationDate(target),
    value: 1,
    source_id: source.id,
    target_id: target.id,
  };
}

const edges = [];
const lastByAuthor = new Map();

for (const paper of graph.papers) {
  for (const targetId of graph.outgoing.get(paper.id)) {
    edges.push(edge('cite', paper, graph.byId.get(targetId)));
  }

  // Keep the legacy timeline: the first record for an author in each year.
  if (!paper.firstAuthor) continue;
  const previous = lastByAuthor.get(paper.firstAuthor);
  if (previous && Number(previous.year) === Number(paper.year)) continue;
  if (previous) edges.push(edge('evolve', previous, paper));
  lastByAuthor.set(paper.firstAuthor, paper);
}

const sortKeys = ['source_date', 'target_date', 'type', 'source', 'target', 'source_id', 'target_id'];
edges.sort((a, b) => {
  for (const key of sortKeys) {
    if (a[key] !== b[key]) return a[key] < b[key] ? -1 : 1;
  }
  return 0;
});

writeFileSync(output, JSON.stringify(edges, null, 2) + '\n', 'utf-8');
console.log(`Wrote ${graph.links} unique citations and ${edges.length - graph.links} timeline links to public/data/data@3.json`);
