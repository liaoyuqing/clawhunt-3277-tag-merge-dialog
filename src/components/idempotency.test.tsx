import { act, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { MergeTagDialog } from './MergeTagDialog';
import { TAGS } from '../mock/fixtures';
import { createGatedClient } from '../test/gateClient';
import { createMockTagCenterClient, MockApiError } from '../mock/client';
import { buttonByTestId, openSelect, pickOption, setupUser } from '../test/utils';

function renderMerge(overrides: { failFirstWrite?: boolean; writeLatencyMs?: number } = {}) {
  const base = createGatedClient({ writeLatencyMs: overrides.writeLatencyMs ?? 30 });
  const seen: string[] = [];
  let attempt = 0;
  const client = {
    ...base,
    mergeTags: async (input: Parameters<typeof base.mergeTags>[0]) => {
      seen.push(input.requestId);
      attempt += 1;
      if (overrides.failFirstWrite && attempt === 1) throw new Error('模拟写入失败');
      return base.mergeTags(input);
    },
  } as typeof base;
  const onMerged = vi.fn();
  render(
    <MergeTagDialog
      visible
      sourceTagId="tag-m1"
      tags={TAGS}
      client={client}
      operatorId="op-3277"
      onClose={() => {}}
      onMerged={onMerged}
    />,
  );
  return { client, base, seen, onMerged };
}

async function loadReferenceAndTarget(user: ReturnType<typeof setupUser>, client: ReturnType<typeof createGatedClient>) {
  await openSelect(user, 'merge-target-select');
  await pickOption(user, '企业会员');
  await act(async () => {
    await client.releaseAll();
  });
  await waitFor(() => {
    expect(buttonByTestId('merge-confirm-button').disabled).toBe(false);
  });
}

describe('写入幂等与竞态', () => {
  it('连点确认 3 次只发 1 个请求（writes=1），submitting 期间按钮禁用', async () => {
    const user = setupUser();
    const { client, seen } = renderMerge({ writeLatencyMs: 40 });
    await loadReferenceAndTarget(user, client);
    const button = buttonByTestId('merge-confirm-button');
    act(() => {
      button.click();
      button.click();
      button.click();
    });
    await waitFor(() => {
      expect(seen.length).toBe(1);
    });
    expect(client.calls.merge.length).toBe(1);
    expect(button.disabled).toBe(true);
    expect(seen[0]).toMatch(/\S+/);
  });

  it('同一 requestId 重复提交返回 409 duplicate_request，第二次不产生副作用', async () => {
    const client = createMockTagCenterClient({ referenceLatencyMs: 0, writeLatencyMs: 0 });
    await client.disableTag({
      tagId: 'tag-m2',
      reason: '分类调整',
      replacementTagId: null,
      migrateReferences: false,
      operatorId: 'op-3277',
      requestId: 'req-duplicate-disable',
    });
    const snapshot = JSON.stringify(client.state.tags.find((tag) => tag.id === 'tag-m2'));
    const duplicate = await client
      .disableTag({
        tagId: 'tag-m2',
        reason: '分类调整',
        replacementTagId: null,
        migrateReferences: false,
        operatorId: 'op-3277',
        requestId: 'req-duplicate-disable',
      })
      .catch((error: unknown) => error);
    expect(duplicate).toBeInstanceOf(MockApiError);
    expect(duplicate).toMatchObject({ status: 409, code: 'duplicate_request' });
    expect(JSON.stringify(client.state.tags.find((tag) => tag.id === 'tag-m2'))).toBe(snapshot);
    expect(client.audit).toHaveLength(1);

    const mergeClient = createMockTagCenterClient({ referenceLatencyMs: 0, writeLatencyMs: 0 });
    await mergeClient.mergeTags({
      sourceTagId: 'tag-m1',
      targetTagId: 'tag-m3',
      migrateReferences: true,
      operatorId: 'op-3277',
      requestId: 'req-duplicate-merge',
    });
    const mergedSnapshot = JSON.stringify(mergeClient.state.tags.find((tag) => tag.id === 'tag-m1'));
    const duplicateMerge = await mergeClient
      .mergeTags({
        sourceTagId: 'tag-m1',
        targetTagId: 'tag-m3',
        migrateReferences: true,
        operatorId: 'op-3277',
        requestId: 'req-duplicate-merge',
      })
      .catch((error: unknown) => error);
    expect(duplicateMerge).toBeInstanceOf(MockApiError);
    expect(duplicateMerge).toMatchObject({ status: 409, code: 'duplicate_request' });
    expect(JSON.stringify(mergeClient.state.tags.find((tag) => tag.id === 'tag-m1'))).toBe(mergedSnapshot);
    expect(mergeClient.audit).toHaveLength(1);
  });

  it('写入失败后按钮恢复可点，重试成功且两次 requestId 不同', async () => {
    const user = setupUser();
    const { client, seen, onMerged } = renderMerge({ failFirstWrite: true, writeLatencyMs: 10 });
    await loadReferenceAndTarget(user, client);
    const button = buttonByTestId('merge-confirm-button');
    await user.click(button);
    await waitFor(() => {
      expect(screen.getByTestId('merge-submit-error')).toBeTruthy();
    });
    expect(button.disabled).toBe(false);
    await user.click(button);
    await waitFor(() => {
      expect(onMerged).toHaveBeenCalledTimes(1);
    });
    expect(seen.length).toBe(2);
    expect(new Set(seen).size).toBe(2);
  });

  it('两个不同标签的写入各自独立：requestId 不同，两条审计都保留', async () => {
    const client = createMockTagCenterClient({ referenceLatencyMs: 0, writeLatencyMs: 0 });
    const [merged, disabled] = await Promise.all([
      client.mergeTags({
        sourceTagId: 'tag-m1',
        targetTagId: 'tag-m3',
        migrateReferences: true,
        operatorId: 'op-3277',
        requestId: 'req-merge-independent',
      }),
      client.disableTag({
        tagId: 'tag-m2',
        reason: '分类调整',
        replacementTagId: null,
        migrateReferences: false,
        operatorId: 'op-3277',
        requestId: 'req-disable-independent',
      }),
    ]);
    expect(merged.sourceTagId).toBe('tag-m1');
    expect(disabled.migratedReferences).toBe(0);
    expect(client.calls.merge[0].requestId).toBe('req-merge-independent');
    expect(client.calls.disable[0].requestId).toBe('req-disable-independent');
    expect(client.calls.merge[0].requestId).not.toBe(client.calls.disable[0].requestId);
    expect(client.audit).toHaveLength(2);
  });
});