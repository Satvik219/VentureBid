// AbortController route ya filters change hone par purani response ko ignore
// karta hai. Request key se old results naye filter ke neeche flash nahi hote.
import { useEffect, useState } from 'react';
import { publicRequest } from '@/services/api';

export function useResource(path, request = publicRequest) {
  const [version, setVersion] = useState(0);
  const [result, setResult] = useState(null);
  useEffect(() => {
    if (!path) return;
    const controller = new AbortController();
    request(path, { signal: controller.signal })
      .then((data) => {
        if (!controller.signal.aborted) setResult({ path, version, data });
      })
      .catch((error) => {
        if (!controller.signal.aborted) setResult({ path, version, error });
      });
    return () => controller.abort();
  }, [path, request, version]);

  const current = result?.path === path && result.version === version ? result : null;
  return {
    data: current?.data,
    error: current?.error,
    loading: Boolean(path && !current),
    retry: () => setVersion((value) => value + 1),
  };
}
