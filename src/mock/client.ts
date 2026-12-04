import { DICTIONARIES, TAGS, referenceBuckets } from './fixtures';
import type {
  DisableInput,
  DisableResult,
  MergeInput,
  MergeResult,
  ReferenceSummary,
  Tag,
  TagCenterClient,
  TagDictionary,
} from '../domain/types';
import { referenceTotal } from './fixtures';

export interface MockClientOptions {
  referenceLatencyMs?: number;
  writeLatencyMs?: number;
  failReferenceFor?: string[];
  failWrite?: boolean;
  operatorId?: string;
}

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

export interface MockClient extends TagCenterClient {
  readonly calls: {
    merge: MergeInput[];
    disable: DisableInput[];
    reference: string[];
  };
  readonly state: { tags: Tag[] };
}

export function createMockTagCenterClient(options: MockClientOptions = {}): MockClient {
  const referenceLatencyMs = options.referenceLatencyMs ?? 600;
  const writeLatencyMs = options.writeLatencyMs ?? 400;
  const failReferenceFor = new Set(options.failReferenceFor ?? []);
  const operatorId = options.operatorId ?? 'op-3277';
  const tags: Tag[] = TAGS.map((tag) => ({ ...tag }));
  const calls: MockClient['calls'] = { merge: [], disable: [], reference: [] };

  return {
    calls,
    state: { tags },
    async listDictionaries(): Promise<TagDictionary[]> {
      await wait(Math.min(referenceLatencyMs, 50));
      return DICTIONARIES.map((dict) => ({ ...dict }));
    },
    async listTags(): Promise<Tag[]> {
      await wait(Math.min(referenceLatencyMs, 50));
      return tags.map((tag) => ({ ...tag }));
    },
    async getReferenceSummary(tagId: string): Promise<ReferenceSummary> {
      calls.reference.push(tagId);
      await wait(referenceLatencyMs);
      if (failReferenceFor.has(tagId)) {
        throw new Error(`引用统计加载失败（标签 ${tagId}）`);
      }
      const buckets = referenceBuckets(tagId);
      return {
        tagId,
        total: referenceTotal(tagId),
        buckets,
        loadedAt: new Date(0).toISOString(),
      };
    },
    async mergeTags(input: MergeInput): Promise<MergeResult> {
      calls.merge.push({ ...input });
      await wait(writeLatencyMs);
      if (options.failWrite) throw new Error('合并失败：目标标签已被停用');
      const source = tags.find((tag) => tag.id === input.sourceTagId);
      const target = tags.find((tag) => tag.id === input.targetTagId);
      if (!source || !target) throw new Error('标签不存在');
      source.status = 'merged';
      source.mergedIntoId = target.id;
      const migratedReferences = referenceTotal(source.id);
      return {
        sourceTagId: source.id,
        targetTagId: target.id,
        migratedReferences,
        affectedTypes: referenceBuckets(source.id).length,
      };
    },
    async disableTag(input: DisableInput): Promise<DisableResult> {
      calls.disable.push({ ...input });
      await wait(writeLatencyMs);
      if (options.failWrite) throw new Error('停用失败：引用迁移目标不可用');
      const source = tags.find((tag) => tag.id === input.tagId);
      if (!source) throw new Error('标签不存在');
      source.status = 'disabled';
      return {
        tagId: source.id,
        status: 'disabled',
        migratedReferences: input.migrateReferences ? referenceTotal(source.id) : 0,
        replacementTagId: input.replacementTagId,
      };
    },
    get operatorIdValue() {
      return operatorId;
    },
  } as MockClient;
}

export const defaultOperatorId = 'op-3277';
