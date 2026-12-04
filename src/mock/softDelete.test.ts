import { describe, expect, it } from 'vitest';
import { createMockTagCenterClient } from './client';

/**
 * 本单范围是管理后台弹窗（前端）。真实后端由后续工单实现：
 * disable/merge 必须在服务端写 deleted_at 并落审计，前端只发指令、不改本地状态。
 * 这里断言的正是「前端实际发出的指令字段」，即后端契约的一部分。
 */
describe('前端只发指令：disableTag / mergeTags 的请求字段', () => {
  it('disableTag 请求体包含 tagId、reason、replacementTagId、migrateReferences、operatorId', async () => {
    const client = createMockTagCenterClient({ referenceLatencyMs: 0, writeLatencyMs: 0 });
    await client.disableTag({
      tagId: 'tag-m2',
      reason: '分类调整',
      replacementTagId: 'tag-m3',
      migrateReferences: true,
      operatorId: 'op-8848',
    });
    expect(client.calls.disable).toEqual([
      {
        tagId: 'tag-m2',
        reason: '分类调整',
        replacementTagId: 'tag-m3',
        migrateReferences: true,
        operatorId: 'op-8848',
      },
    ]);
  });

  it('mergeTags 请求体包含 sourceTagId、targetTagId、migrateReferences、operatorId', async () => {
    const client = createMockTagCenterClient({ referenceLatencyMs: 0, writeLatencyMs: 0 });
    await client.mergeTags({
      sourceTagId: 'tag-m1',
      targetTagId: 'tag-m3',
      migrateReferences: true,
      operatorId: 'op-8848',
    });
    expect(client.calls.merge).toEqual([
      {
        sourceTagId: 'tag-m1',
        targetTagId: 'tag-m3',
        migrateReferences: true,
        operatorId: 'op-8848',
      },
    ]);
  });
});
