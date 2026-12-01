export function getBibliographicReferences(paper) {
  const references = Array.isArray(paper.citations) ? paper.citations : paper.citations?.references;
  return Array.isArray(references) ? references : [];
}

export function buildCitationGraph(data) {
  const papers = [...data].sort((a, b) => a.year - b.year
    || (a.firstAuthor ?? '').localeCompare(b.firstAuthor ?? '')
    || a.id.localeCompare(b.id));
  const byId = new Map(papers.map((paper) => [paper.id, paper]));
  const groups = new Map();
  const incoming = new Map();
  const outgoing = new Map();

  for (const paper of papers) {
    const label = `${paper.firstAuthor || 'Unknown author'} ${paper.year ?? 'n.d.'}`;
    if (!groups.has(label)) groups.set(label, []);
    groups.get(label).push(paper.id);

    const targets = new Set(getBibliographicReferences(paper)
      .map((ref) => ref?.ref)
      .filter((id) => id !== paper.id && byId.has(id)));
    outgoing.set(paper.id, [...targets]);
    for (const target of targets) {
      if (!incoming.has(target)) incoming.set(target, []);
      incoming.get(target).push(paper.id);
    }
  }

  const labels = new Map();
  for (const [label, ids] of groups) {
    ids.forEach((id, index) => labels.set(id, ids.length > 1 ? `${label} (${index + 1})` : label));
  }

  const diagramPapers = papers.filter((paper) => incoming.has(paper.id) || outgoing.get(paper.id).length > 0);
  const links = [...outgoing.values()].reduce((total, targets) => total + targets.length, 0);

  return { papers, byId, labels, incoming, outgoing, diagramPapers, links };
}
