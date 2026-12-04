import { act, render, renderHook, screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { REFERENCE_TIMEOUT_MS, useTagReference } from './useTagReference';
import { DisableTagDialog } from './DisableTagDialog';
import { TAGS } from '../mock/fixtures';
import { buttonByTestId, setupUser } from '../test/utils';
import type { DisableInput, ReferenceSummary, TagCenterClient } from '../domain/types';

const SUMMARY: ReferenceSummary = {
  tagId: 'tag-m1',
  total: 3,
  buckets: [],
  loadedAt: new Date(0).toISOString(),
};

function clientWithReference(load: (call: number) => Promise<ReferenceSummary>): TagCenterClient {
  let calls = 0;
  return {
    listDictionaries: () => Promise.resolve([]),
    listTags: () => Promise.resolve([]),
    getReferenceSummary: () => {
      calls += 1;
      return load(calls);
    },
    mergeTags: async () => {
      throw new Error('测试内不应调用 mergeTags');
    },
    disableTag: async () => {
      throw new Error('测试内不应调用 disableTag');
    },
  };
}

describe('引用统计超时保护（AC2 的失败分支）', () => {
  it('默认超时常量为 8 秒；超时后状态为 error、summary 为空，达不到 loaded 因而不放行确认', async () => {
    expect(REFERENCE_TIMEOUT_MS).toBe(8000);
    const client = clientWithReference(() => new Promise<ReferenceSummary>(() => {}));
    const { result } = renderHook(() => useTagReference(client, 'tag-m1', true, 50));
    await waitFor(() => expect(result.current.status).toBe('loading'));
    await waitFor(() => expect(result.current.status).toBe('error'), { timeout: 2000 });
    expect(result.current.summary).toBeNull();
    expect(result.current.errorMessage).toContain('未返回');
    expect(result.current.status).not.toBe('loaded');
  });

  it('重试可恢复：第一次挂起并超时，reload 后第二次返回真实引用数', async () => {
    const client = clientWithReference((call) =>
      call === 1 ? new Promise<ReferenceSummary>(() => {}) : Promise.resolve(SUMMARY),
    );
    const { result } = renderHook(() => useTagReference(client, 'tag-m1', true, 40));
    await waitFor(() => expect(result.current.status).toBe('error'), { timeout: 2000 });
    act(() => {
      result.current.reload();
    });
    await waitFor(() => expect(result.current.status).toBe('loaded'));
    expect(result.current.summary?.total).toBe(3);
  });

  it('关闭弹窗（enabled=false）回到 idle，不残留超时错误', async () => {
    const client = clientWithReference(() => new Promise<ReferenceSummary>(() => {}));
    const { result, rerender } = renderHook(
      ({ enabled }: { enabled: boolean }) => useTagReference(client, 'tag-m1', enabled, 40),
      { initialProps: { enabled: true } },
    );
    await waitFor(() => expect(result.current.status).toBe('error'), { timeout: 2000 });
    rerender({ enabled: false });
    await waitFor(() => expect(result.current.status).toBe('idle'));
    expect(result.current.errorMessage).toBeNull();
  });

  it('弹窗超时后确认禁用、零写调用；只能重试重新查询，绝不降级为强制停用', async () => {
    const user = setupUser();
    const writes: DisableInput[] = [];
    let referenceCalls = 0;
    const client: TagCenterClient = {
      listDictionaries: () => Promise.resolve([]),
      listTags: () => Promise.resolve([]),
      getReferenceSummary: () => {
        referenceCalls += 1;
        return new Promise<ReferenceSummary>(() => {});
      },
      mergeTags: async () => {
        throw new Error('测试内不应调用 mergeTags');
      },
      disableTag: async (input) => {
        writes.push(input);
        return { tagId: input.tagId, status: 'disabled', migratedReferences: 0, replacementTagId: null };
      },
    };
    render(
      <DisableTagDialog
        visible
        tagId="tag-m2"
        tags={TAGS}
        client={client}
        operatorId="op-3277"
        referenceTimeoutMs={40}
        onClose={() => {}}
        onDisabled={() => {}}
      />,
    );
    await user.type(screen.getByTestId('disable-reason-input').querySelector('textarea') as HTMLTextAreaElement, '引用统计超时');
    await waitFor(
      () => expect(screen.getByTestId('reference-panel').getAttribute('data-state')).toBe('error'),
      { timeout: 2000 },
    );
    const confirm = buttonByTestId('disable-confirm-button');
    expect(confirm.disabled).toBe(true);
    expect(writes.length).toBe(0);
    expect(referenceCalls).toBe(1);
    expect(screen.getByTestId('disable-confirm-hint').textContent).toContain('引用检查失败，请重试');
    expect(screen.queryByTestId('disable-force-confirm')).toBeNull();

    await user.click(buttonByTestId('disable-reference-retry'));
    await waitFor(() => expect(referenceCalls).toBe(2));
    expect(confirm.disabled).toBe(true);
    expect(writes.length).toBe(0);
  });
});
