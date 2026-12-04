import { DICTIONARIES, TAGS, referenceBuckets } from './fixtures';
import { DISABLE_REASON_MAX_LENGTH, normalizeReason } from '../domain/tagRules';
import type {
  DisableInput,
  DisableResult,
  MergeInput,
  MergeResult,
  ReferenceSummary,
  Tag,
  TagAuditEntry,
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

/**
 * 模拟后端 HTTP 错误的形状：code 是契约里的稳定判据，前端错误条与之一致。
 * reason > 200 时真实后端返回 400 + code=reason_too_long，mock 用同一错误形状。
 */
export class MockApiError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = 'MockApiError';
    this.status = status;
    this.code = code;
  }
}

export interface MockClient extends TagCenterClient {
  readonly calls: {
    merge: MergeInput[];
    disable: DisableInput[];
    reference: string[];
  };
  readonly state: { tags: Tag[] };
  /** 与真实后端一致的审计留痕：operatorId + before/after。 */
  readonly audit: TagAuditEntry[];
}

function snapshot(tag: Tag): TagAuditEntry['before'] {
  return { status: tag.status, mergedIntoId: tag.mergedIntoId, deletedAt: tag.deletedAt };
}

/**
 * 内存版客户端，仅用于 demo 与单测。它模拟真实后端的约束：
 * 停用/合并只写 status + deleted_at 软删除并追加审计，不物理删除行；
 * 页面每次写入成功后重新 listTags() 拉取，不在前端就地改本地状态。
 * 换成真实 HTTP 实现时，软删除与审计必须由后端在同一事务里完成。
 */
export function createMockTagCenterClient(options: MockClientOptions = {}): MockClient {
  const referenceLatencyMs = options.referenceLatencyMs ?? 600;
  const writeLatencyMs = options.writeLatencyMs ?? 400;
  const failReferenceFor = new Set(options.failReferenceFor ?? []);
  const operatorId = options.operatorId ?? 'op-3277';
  const tags: Tag[] = TAGS.map((tag) => ({ ...tag }));
  const calls: MockClient['calls'] = { merge: [], disable: [], reference: [] };
  const audit: TagAuditEntry[] = [];
  const processedRequests = new Set<string>();
  const markProcessed = (requestId: string): void => {
    if (processedRequests.has(requestId)) {
      throw new MockApiError(409, 'duplicate_request', '请求已处理，请勿重复提交');
    }
    processedRequests.add(requestId);
  };

  return {
    calls,
    state: { tags },
    audit,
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
      markProcessed(input.requestId);
      const before = snapshot(source);
      source.status = 'merged';
      source.mergedIntoId = target.id;
      source.deletedAt = new Date().toISOString();
      audit.push({ action: 'merge', operatorId: input.operatorId, tagId: source.id, before, after: snapshot(source), at: new Date().toISOString() });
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
      if (normalizeReason(input.reason).length > DISABLE_REASON_MAX_LENGTH) {
        throw new MockApiError(
          400,
          'reason_too_long',
          `停用原因不能超过 ${DISABLE_REASON_MAX_LENGTH} 个字符`,
        );
      }
      const source = tags.find((tag) => tag.id === input.tagId);
      if (!source) throw new Error('标签不存在');
      markProcessed(input.requestId);
      const before = snapshot(source);
      source.status = 'disabled';
      source.deletedAt = new Date().toISOString();
      audit.push({ action: 'disable', operatorId: input.operatorId, tagId: source.id, before, after: snapshot(source), at: new Date().toISOString() });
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
