import type { MockClient } from '../mock/client';
import { createMockTagCenterClient } from '../mock/client';
import type { ReferenceSummary, TagCenterClient } from '../domain/types';

export interface PendingRequest {
  tagId: string;
  resolve: (value: ReferenceSummary) => void;
  reject: (error: Error) => void;
}

export interface GatedReferenceClient extends TagCenterClient {
  readonly calls: MockClient['calls'];
  readonly pending: PendingRequest[];
  release: (tagId?: string) => Promise<void>;
  releaseAll: () => Promise<void>;
  rejectNext: (message: string) => void;
  readonly requestCount: () => number;
}

export interface GateOptions {
  writeLatencyMs?: number;
  failWrite?: boolean;
}

export function createGatedClient(options: GateOptions = {}): GatedReferenceClient {
  const base = createMockTagCenterClient({
    referenceLatencyMs: 0,
    writeLatencyMs: options.writeLatencyMs ?? 0,
    failWrite: options.failWrite,
  });
  const pending: PendingRequest[] = [];
  let rejectNext: string | null = null;
  let requests = 0;

  const settle = async (request: PendingRequest): Promise<void> => {
    try {
      const value = await base.getReferenceSummary(request.tagId);
      request.resolve(value);
    } catch (error) {
      request.reject(error instanceof Error ? error : new Error(String(error)));
    }
  };

  const release = async (tagId?: string): Promise<void> => {
    const index = pending.findIndex((request) => (tagId ? request.tagId === tagId : true));
    if (index < 0) return;
    const [request] = pending.splice(index, 1);
    await settle(request);
  };

  return {
    calls: base.calls,
    pending,
    requestCount: () => requests,
    release,
    async releaseAll(): Promise<void> {
      while (pending.length > 0) {
        const [request] = pending.splice(0, 1);
        await settle(request);
      }
    },
    rejectNext(message: string): void {
      rejectNext = message;
    },
    listDictionaries: () => base.listDictionaries(),
    listTags: () => base.listTags(),
    getReferenceSummary(tagId: string): Promise<ReferenceSummary> {
      requests += 1;
      if (rejectNext) {
        const message = rejectNext;
        rejectNext = null;
        return Promise.reject(new Error(message));
      }
      return new Promise<ReferenceSummary>((resolve, reject) => {
        pending.push({ tagId, resolve, reject });
      });
    },
    mergeTags: (input) => base.mergeTags(input),
    disableTag: (input) => base.disableTag(input),
  };
}
