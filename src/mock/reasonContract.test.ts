import { describe, expect, it } from 'vitest';
import { createMockTagCenterClient, MockApiError } from './client';
import { DISABLE_REASON_MAX_LENGTH } from '../domain/tagRules';

describe('后端契约：停用原因长度（mock 与真实后端同一错误形状）', () => {
  it('201 字返回 400 + code=reason_too_long；200 字通过', async () => {
    const client = createMockTagCenterClient({ referenceLatencyMs: 0, writeLatencyMs: 0 });
    const over = await client
      .disableTag({
        tagId: 'tag-m2',
        reason: '标'.repeat(DISABLE_REASON_MAX_LENGTH + 1),
        replacementTagId: null,
        migrateReferences: false,
        operatorId: 'op-3277',
        requestId: 'req-too-long',
      })
      .catch((error: unknown) => error);
    expect(over).toBeInstanceOf(MockApiError);
    expect(over).toMatchObject({
      status: 400,
      code: 'reason_too_long',
      message: '停用原因不能超过 200 个字符',
    });

    const exactly = await client.disableTag({
      tagId: 'tag-m2',
      reason: '标'.repeat(DISABLE_REASON_MAX_LENGTH),
      replacementTagId: null,
      migrateReferences: false,
      operatorId: 'op-3277',
      requestId: 'req-exact-200',
    });
    expect(exactly.status).toBe('disabled');
  });
});
