import { describe, expect, it } from 'vitest';
import { createMockTagCenterClient } from './client';

describe('内存 mock 的软删除与审计契约', () => {
  it('disableTag 只写 status 与 deletedAt，不删除行，审计记录 operatorId 与 before/after', async () => {
    const client = createMockTagCenterClient({ referenceLatencyMs: 0, writeLatencyMs: 0 });
    expect(client.state.tags.find((tag) => tag.id === 'tag-m2')?.deletedAt).toBeNull();
    await client.disableTag({
      tagId: 'tag-m2',
      reason: '分类调整',
      replacementTagId: null,
      migrateReferences: false,
      operatorId: 'op-8848',
    });
    const after = client.state.tags.find((tag) => tag.id === 'tag-m2');
    expect(after?.status).toBe('disabled');
    expect(typeof after?.deletedAt).toBe('string');
    expect(client.audit.length).toBe(1);
    const entry = client.audit[0];
    expect(entry.action).toBe('disable');
    expect(entry.operatorId).toBe('op-8848');
    expect(entry.before).toEqual({ status: 'active', mergedIntoId: null, deletedAt: null });
    expect(entry.after).toEqual({ status: 'disabled', mergedIntoId: null, deletedAt: after?.deletedAt });
    // 软删除：行仍在列表里，只是带 deletedAt，供审计与恢复使用。
    const list = await client.listTags();
    expect(list.some((tag) => tag.id === 'tag-m2' && tag.deletedAt !== null)).toBe(true);
    expect(list.length).toBe(client.state.tags.length);
  });

  it('mergeTags 写入 mergedIntoId 与 deletedAt，并落 merge 审计', async () => {
    const client = createMockTagCenterClient({ referenceLatencyMs: 0, writeLatencyMs: 0 });
    await client.mergeTags({
      sourceTagId: 'tag-m1',
      targetTagId: 'tag-m3',
      migrateReferences: true,
      operatorId: 'op-8848',
    });
    const source = client.state.tags.find((tag) => tag.id === 'tag-m1');
    expect(source?.status).toBe('merged');
    expect(source?.mergedIntoId).toBe('tag-m3');
    expect(source?.deletedAt).not.toBeNull();
    const entry = client.audit[0];
    expect(entry.action).toBe('merge');
    expect(entry.operatorId).toBe('op-8848');
    expect(entry.before.deletedAt).toBeNull();
    expect(entry.after.status).toBe('merged');
    expect(entry.after.mergedIntoId).toBe('tag-m3');
  });
});
