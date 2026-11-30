import { useEffect, useState } from 'react';

export default function useSurveyData() {
  const [result, setResult] = useState({ data: [], loading: true, error: false });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    fetch(`${import.meta.env.BASE_URL}data/sti-survey.json`, { signal: controller.signal })
      .then((response) => {
        if (!response.ok) throw new Error('Survey request failed');
        return response.json();
      })
      .then((data) => {
        if (!Array.isArray(data)) throw new Error('Invalid survey data');
        if (!controller.signal.aborted) setResult({ data, loading: false, error: false });
      })
      .catch(() => {
        if (!controller.signal.aborted) setResult({ data: [], loading: false, error: true });
      });
    return () => controller.abort();
  }, [attempt]);

  function retry() {
    setResult({ data: [], loading: true, error: false });
    setAttempt((current) => current + 1);
  }

  return { ...result, retry };
}
