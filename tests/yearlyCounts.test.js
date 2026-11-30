import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { buildYearlyCounts, pickYearLabels } from '../src/lib/yearlyCounts.js';
import { createSystemLevelSvg } from '../src/components/charts/systemLevelSvg.js';

test('annual trend data includes missing years and counts each label once per paper', () => {
  const data = [
    { year: 2007, tasks: ['cta', 'cta', 'unknown'] },
    { year: 2009, tasks: ['cea'] },
  ];
  assert.deepEqual(buildYearlyCounts(data, ['cta', 'cea'], (row) => row.tasks), [
    { year: 2007, total: 1, counts: { cta: 1, cea: 0 } },
    { year: 2008, total: 0, counts: { cta: 0, cea: 0 } },
    { year: 2009, total: 1, counts: { cta: 0, cea: 1 } },
  ]);
});

test('narrow annual plots omit crowded axis labels without dropping the underlying years', () => {
  const data = JSON.parse(readFileSync(new URL('../public/data/sti-survey.json', import.meta.url), 'utf-8'));
  const wide = createSystemLevelSvg(data, { width: 821 });
  const narrow = createSystemLevelSvg(data, { width: 608 });
  const labels = (svg) => [...svg.matchAll(/data-year-label="(\d+)"/g)].map(([, year]) => Number(year));
  assert.equal(labels(wide).length, 19);
  assert.deepEqual(labels(narrow), [2007, 2009, 2011, 2013, 2015, 2017, 2019, 2021, 2023, 2025]);
  assert.equal([...narrow.matchAll(/data-total="/g)].length, 19);
  assert.deepEqual(pickYearLabels([2020, 2021, 2022, 2023], 25, 36), [2020, 2023]);
});
