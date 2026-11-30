import assert from 'node:assert/strict';
import test from 'node:test';
import { readSurveyUrl, updateSurveyUrl } from '../src/lib/surveyUrlState.js';
import { CORE_TASKS } from '../src/lib/surveyTerms.js';

const years = [2025, 2009, 2007];

test('a shared Survey URL restores filters, sorting and view', () => {
  const params = updateSurveyUrl(new URLSearchParams('source=citation'), {
    q: 'Hignette & café',
    year: '2007',
    task: 'cta',
    sort: 'year:desc',
    view: 'list',
  });
  assert.deepEqual(readSurveyUrl(new URLSearchParams(params.toString()), years, CORE_TASKS), {
    paperId: null, query: 'Hignette & café', year: '2007', task: 'cta', sort: 'year:desc', view: 'list',
  });
  const cleared = updateSurveyUrl(params, { q: null, year: null, task: null, paper: null });
  assert.equal(cleared.toString(), 'source=citation&sort=year%3Adesc&view=list');
  assert.equal(params.get('q'), 'Hignette & café');
});

test('invalid choices fall back safely and direct paper links open the list', () => {
  const params = new URLSearchParams('paper=record&year=2008&task=missing&sort=year:desc:extra&view=unknown');
  assert.deepEqual(readSurveyUrl(params, years, CORE_TASKS), {
    paperId: 'record', query: '', year: '', task: '', sort: '', view: 'list',
  });
  assert.equal(readSurveyUrl(new URLSearchParams(), years, CORE_TASKS).view, 'matrix');
});
