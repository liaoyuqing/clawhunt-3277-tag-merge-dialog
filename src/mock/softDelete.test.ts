import { describe, expect, it } from 'vitest';
import { createMockTagCenterClient } from './client';

/**
 * 本单范围是管理后台弹窗（前端），不实现后端。
 * disable/merge 的 deleted_at 落库与审计由后续工单在服务端完成；前端只发指令、不改本地状态。
 * 这里断言的只是前端实际发出的调用字段（后端契约的一部分），不是后端行为测试，
 * 不验证 deleted_at、审计记录或任何落库结果。
 */
describe('前端发出的指令字段（不实现后端）：disableTag / mergeTags 的调用参数', () => {
  it('disableTag 调用携带 tagId、reason、replacementTagId、migrateReferences、operatorId（不验证后端）', async () => {
    const client = createMockTagCenterClient({ referenceLatencyMs: 0, writeLatencyMs: 0 });
    await client.disableTag({
      tagId: 'tag-m2',
      reason: '分类调整',
      replacementTagId: 'tag-m3',
      migrateReferences: true,
      operatorId: 'op-8848',
      requestId: 'req-disable-1',
    });
    expect(client.calls.disable).toEqual([
      {
        tagId: 'tag-m2',
        reason: '分类调整',
        replacementTagId: 'tag-m3',
        migrateReferences: true,
        operatorId: 'op-8848',
        requestId: 'req-disable-1',
      },
    ]);
  });

  it('mergeTags 调用携带 sourceTagId、targetTagId、migrateReferences、operatorId（不验证后端）', async () => {
    const client = createMockTagCenterClient({ referenceLatencyMs: 0, writeLatencyMs: 0 });
    await client.mergeTags({
      sourceTagId: 'tag-m1',
      targetTagId: 'tag-m3',
      migrateReferences: true,
      operatorId: 'op-8848',
      requestId: 'req-merge-1',
    });
    expect(client.calls.merge).toEqual([
      {
        sourceTagId: 'tag-m1',
        targetTagId: 'tag-m3',
        migrateReferences: true,
        operatorId: 'op-8848',
        requestId: 'req-merge-1',
      },
    ]);
  });
});
