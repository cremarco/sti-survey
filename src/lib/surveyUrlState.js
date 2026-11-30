export const SURVEY_SORT_COLUMNS = {
  year: 'Year',
  added: 'Date added',
  referencesCount: 'Bibliography size',
};

export function readSurveyUrl(params, years, tasks) {
  const paperId = params.get('paper');
  const requestedView = params.get('view');
  const year = params.get('year');
  const task = params.get('task');
  const sort = params.get('sort') ?? '';
  const [column, direction, extra] = sort.split(':');
  const validSort = Object.hasOwn(SURVEY_SORT_COLUMNS, column)
    && (direction === 'asc' || direction === 'desc') && extra === undefined;

  return {
    paperId,
    query: params.get('q') ?? '',
    year: years.some((item) => String(item) === year) ? year : '',
    task: Object.hasOwn(tasks, task) ? task : '',
    view: requestedView === 'list' || requestedView === 'matrix'
      ? requestedView : (paperId ? 'list' : 'matrix'),
    sort: validSort ? sort : '',
  };
}

export function updateSurveyUrl(params, values) {
  const next = new URLSearchParams(params);
  for (const [key, value] of Object.entries(values)) {
    if (value === '' || value == null) next.delete(key);
    else next.set(key, value);
  }
  return next;
}
