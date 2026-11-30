export const CORE_TASKS = {
  cta: 'Column Type Annotation',
  cpa: 'Column Property Annotation',
  cea: 'Cell Entity Annotation',
  cnea: 'Cell-New Entity Annotation',
};

export function matchesPaper(paper, query) {
  const normalize = (value) => String(value ?? '')
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase();

  const fields = normalize([
    paper.title, paper.firstAuthor, paper.authors,
    paper.id, paper.nameOfApproach, paper.doi, paper.year,
  ].join(' '));

  return normalize(query).trim().split(/\s+/).every((term) => fields.includes(term));
}
