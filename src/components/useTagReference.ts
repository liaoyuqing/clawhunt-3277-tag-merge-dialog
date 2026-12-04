import { useCallback, useEffect, useRef, useState } from 'react';
import type { ReferenceSummary, TagCenterClient } from '../domain/types';

export type ReferenceState = 'idle' | 'loading' | 'loaded' | 'error';

export interface TagReferenceController {
  status: ReferenceState;
  summary: ReferenceSummary | null;
  errorMessage: string | null;
  reload: () => void;
}

export function useTagReference(
  client: TagCenterClient,
  tagId: string | null,
  enabled: boolean,
): TagReferenceController {
  const [status, setStatus] = useState<ReferenceState>('idle');
  const [summary, setSummary] = useState<ReferenceSummary | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const requestSeq = useRef(0);

  const reload = useCallback(() => {
    setAttempt((value) => value + 1);
  }, []);

  useEffect(() => {
    if (!enabled || !tagId) {
      setStatus('idle');
      setSummary(null);
      setErrorMessage(null);
      return;
    }
    const seq = requestSeq.current + 1;
    requestSeq.current = seq;
    setStatus('loading');
    setSummary(null);
    setErrorMessage(null);
    let cancelled = false;

    client
      .getReferenceSummary(tagId)
      .then((result) => {
        if (cancelled || requestSeq.current !== seq) return;
        setSummary(result);
        setStatus('loaded');
      })
      .catch((error: unknown) => {
        if (cancelled || requestSeq.current !== seq) return;
        setSummary(null);
        setErrorMessage(error instanceof Error ? error.message : String(error));
        setStatus('error');
      });

    return () => {
      cancelled = true;
    };
  }, [client, tagId, enabled, attempt]);

  return { status, summary, errorMessage, reload };
}
