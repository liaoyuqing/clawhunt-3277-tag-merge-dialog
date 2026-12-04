import { useCallback, useEffect, useRef, useState } from 'react';
import type { ReferenceSummary, TagCenterClient } from '../domain/types';

export type ReferenceState = 'idle' | 'loading' | 'loaded' | 'error';

// 引用统计超过该时长仍未返回时按失败处理：确认按钮保持禁用，用户可重试。
export const REFERENCE_TIMEOUT_MS = 8000;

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
  timeoutMs: number = REFERENCE_TIMEOUT_MS,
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
    let done = false;

    const fail = (message: string): void => {
      if (done || cancelled || requestSeq.current !== seq) return;
      done = true;
      if (timer !== null) clearTimeout(timer);
      setSummary(null);
      setErrorMessage(message);
      setStatus('error');
    };

    const timer: ReturnType<typeof setTimeout> | null =
      timeoutMs > 0
        ? setTimeout(() => {
            fail(`引用统计超过 ${Math.round(timeoutMs / 1000)} 秒未返回，请重试`);
          }, timeoutMs)
        : null;

    client
      .getReferenceSummary(tagId)
      .then((result) => {
        if (done || cancelled || requestSeq.current !== seq) return;
        done = true;
        if (timer !== null) clearTimeout(timer);
        setSummary(result);
        setStatus('loaded');
      })
      .catch((error: unknown) => {
        fail(error instanceof Error ? error.message : String(error));
      });

    return () => {
      cancelled = true;
      if (timer !== null) clearTimeout(timer);
    };
  }, [client, tagId, enabled, attempt, timeoutMs]);

  return { status, summary, errorMessage, reload };
}
