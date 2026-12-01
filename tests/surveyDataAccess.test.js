import assert from 'node:assert/strict';
import test from 'node:test';
import { getEntityLinkingDescription } from '../src/lib/surveyDataAccess.js';

test('entity linking coverage uses either documented substep when the summary is missing', () => {
  const descriptionFor = (entityLinking) => getEntityLinkingDescription({ supportTasks: { entityLinking } });

  assert.equal(descriptionFor({ description: ' Overall summary. ', candidateGeneration: 'Lookup.' }), 'Overall summary.');
  assert.equal(descriptionFor({ description: ' ', candidateGeneration: 'Lookup. ', entityDisambiguation: ' Rank.' }), 'Lookup. Rank.');
  assert.equal(descriptionFor({ entityDisambiguation: 'Rank.' }), 'Rank.');
  assert.equal(descriptionFor({ candidateGeneration: ' ', entityDisambiguation: null }), '');
  assert.equal(getEntityLinkingDescription({}), '');
});
