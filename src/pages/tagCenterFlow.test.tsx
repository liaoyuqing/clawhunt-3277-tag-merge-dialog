import { render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { TagCenterPage } from './TagCenterPage';
import { createMockTagCenterClient } from '../mock/client';
import { buttonByTestId, openSelect, pickOption, setupUser } from '../test/utils';

function renderPage() {
  const client = createMockTagCenterClient({ referenceLatencyMs: 0, writeLatencyMs: 0 });
  render(<TagCenterPage client={client} operatorId="op-3277" />);
  return client;
}

async function openMerge(user: ReturnType<typeof setupUser>, tagId: string): Promise<void> {
  const action = document.querySelector(`button[data-action="merge"][data-tag-id="${tagId}"]`);
  if (!action) throw new Error(`找不到合并按钮：${tagId}`);
  await user.click(action as HTMLElement);
  await waitFor(() => {
    expect(screen.getByTestId('merge-tag-dialog').getAttribute('data-dialog-visible')).toBe('true');
  });
}

async function openDisable(user: ReturnType<typeof setupUser>, tagId: string): Promise<void> {
  const action = document.querySelector(`button[data-action="disable"][data-tag-id="${tagId}"]`);
  if (!action) throw new Error(`找不到停用按钮：${tagId}`);
  await user.click(action as HTMLElement);
  await waitFor(() => {
    expect(screen.getByTestId('disable-tag-dialog').getAttribute('data-dialog-visible')).toBe('true');
  });
}

async function waitReferenceLoaded(): Promise<void> {
  await waitFor(() => {
    const state = screen.getByTestId('reference-panel').getAttribute('data-state');
    expect(['loaded', 'empty']).toContain(state);
  });
}

describe('弹窗提交后关闭并在标签树定位目标标签', () => {
  it('合并完成后：弹窗关闭、标签树定位到目标标签 tag-m3，来源标签转为已合并态', async () => {
    const user = setupUser();
    const client = renderPage();
    await waitFor(() => {
      expect(document.querySelectorAll('[data-tag-id]').length).toBeGreaterThan(10);
    });

    await openMerge(user, 'tag-m1');
    await waitReferenceLoaded();
    expect(screen.getByTestId('merge-source-name').textContent).toBe('高意向会员');
    await openSelect(user, 'merge-target-select');
    await pickOption(user, '企业会员');
    await user.click(buttonByTestId('merge-confirm-button'));

    await waitFor(() => {
      expect(client.calls.merge.length).toBe(1);
    });
    await waitFor(() => {
      expect(screen.getByTestId('merge-tag-dialog').getAttribute('data-dialog-visible')).toBe('false');
    });

    await waitFor(() => {
      const located = document.querySelector('[data-located="true"]');
      expect(located).not.toBeNull();
    });
    const located = document.querySelector('[data-located="true"]') as HTMLElement;
    expect(located.getAttribute('data-tag-id')).toBe('tag-m3');
    expect(located.textContent).toContain('企业会员');
    expect(screen.getByTestId('located-anchor').getAttribute('data-located-tag-id')).toBe('tag-m3');
    expect(screen.getByTestId('located-anchor-name').textContent).toBe('企业会员');

    const sourceNode = document.querySelector('[data-tag-id="tag-m1"]') as HTMLElement;
    expect(sourceNode.getAttribute('data-tag-status')).toBe('merged');
    expect(sourceNode.textContent).toContain('已合并至 企业会员');
  });

  it('合并前定位为 0，合并后恰有 1 个 data-located="true" 节点', async () => {
    const user = setupUser();
    renderPage();
    await waitFor(() => {
      expect(document.querySelectorAll('[data-tag-id]').length).toBeGreaterThan(10);
    });
    expect(document.querySelectorAll('[data-located="true"]').length).toBe(0);

    await openMerge(user, 'tag-m2');
    await waitReferenceLoaded();
    await openSelect(user, 'merge-target-select');
    await pickOption(user, '企业会员');
    await user.click(buttonByTestId('merge-confirm-button'));

    await waitFor(() => {
      expect(document.querySelectorAll('[data-located="true"]').length).toBe(1);
    });
  });

  it('停用且勾选迁移后：弹窗关闭，标签树定位到替代标签 tag-m3，来源标签显示已停用', async () => {
    const user = setupUser();
    const client = renderPage();
    await waitFor(() => {
      expect(document.querySelectorAll('[data-tag-id]').length).toBeGreaterThan(10);
    });

    await openDisable(user, 'tag-m2');
    await waitReferenceLoaded();
    const checkbox = screen.getByTestId('disable-migrate-checkbox').querySelector('input') as HTMLInputElement;
    await user.click(checkbox);
    await openSelect(user, 'disable-replacement-select');
    await pickOption(user, '企业会员');
    const area = screen.getByTestId('disable-reason-input').querySelector('textarea') as HTMLTextAreaElement;
    await user.type(area, '沉睡会员与新分层重复');
    await user.click(buttonByTestId('disable-confirm-button'));

    await waitFor(() => {
      expect(client.calls.disable.length).toBe(1);
    });
    expect(client.calls.disable[0].migrateReferences).toBe(true);
    expect(client.calls.disable[0].replacementTagId).toBe('tag-m3');
    expect(client.calls.disable[0].reason).toBe('沉睡会员与新分层重复');

    await waitFor(() => {
      expect(screen.getByTestId('disable-tag-dialog').getAttribute('data-dialog-visible')).toBe('false');
    });
    await waitFor(() => {
      expect(document.querySelectorAll('[data-located="true"]').length).toBe(1);
    });
    expect((document.querySelector('[data-located="true"]') as HTMLElement).getAttribute('data-tag-id')).toBe('tag-m3');
    expect((document.querySelector('[data-tag-id="tag-m2"]') as HTMLElement).getAttribute('data-tag-status')).toBe('disabled');
  });

  it('停用未勾选迁移时定位到被停用标签自身（tag-m2）', async () => {
    const user = setupUser();
    renderPage();
    await waitFor(() => {
      expect(document.querySelectorAll('[data-tag-id]').length).toBeGreaterThan(10);
    });
    await openDisable(user, 'tag-m2');
    await waitReferenceLoaded();
    const area = screen.getByTestId('disable-reason-input').querySelector('textarea') as HTMLTextAreaElement;
    await user.type(area, '业务已停止使用');
    await user.click(buttonByTestId('disable-confirm-button'));
    await waitFor(() => {
      expect(document.querySelector('[data-located="true"]')?.getAttribute('data-tag-id')).toBe('tag-m2');
    });
  });

  it('取消按钮不产生写调用，弹窗关闭且定位保持原状', async () => {
    const user = setupUser();
    const client = renderPage();
    await waitFor(() => {
      expect(document.querySelectorAll('[data-tag-id]').length).toBeGreaterThan(10);
    });
    await openMerge(user, 'tag-m1');
    await waitReferenceLoaded();
    await user.click(buttonByTestId('merge-cancel-button'));
    await waitFor(() => {
      expect(screen.getByTestId('merge-tag-dialog').getAttribute('data-dialog-visible')).toBe('false');
    });
    expect(client.calls.merge.length).toBe(0);
    expect(document.querySelectorAll('[data-located="true"]').length).toBe(0);
  });

  it('弹窗每次打开都重置草稿：关闭后重开，目标标签为空、原因输入为空', async () => {
    const user = setupUser();
    renderPage();
    await waitFor(() => {
      expect(document.querySelectorAll('[data-tag-id]').length).toBeGreaterThan(10);
    });
    await openDisable(user, 'tag-d2');
    await waitReferenceLoaded();
    const area = screen.getByTestId('disable-reason-input').querySelector('textarea') as HTMLTextAreaElement;
    await user.type(area, '临时草稿');
    await user.click(buttonByTestId('disable-cancel-button'));
    await waitFor(() => {
      expect(screen.getByTestId('disable-tag-dialog').getAttribute('data-dialog-visible')).toBe('false');
    });
    await openDisable(user, 'tag-d2');
    await waitFor(() => {
      const again = screen.getByTestId('disable-reason-input').querySelector('textarea') as HTMLTextAreaElement;
      expect(again.value).toBe('');
    });
    expect(screen.getByTestId('disable-migrate-checkbox').querySelector('input')?.checked).toBe(false);
  });
});

describe('写入失败时不得关闭弹窗', () => {
  it('停用成功后页面重新拉取列表（不就地改本地状态），后端状态为 deletedAt 软删除', async () => {
    const user = setupUser();
    const base = createMockTagCenterClient({ referenceLatencyMs: 0, writeLatencyMs: 0 });
    let listCalls = 0;
    const client = {
      ...base,
      listTags: () => {
        listCalls += 1;
        return base.listTags();
      },
    } as typeof base;
    render(<TagCenterPage client={client} operatorId="op-3277" />);
    await waitFor(() => {
      expect(document.querySelectorAll('[data-tag-id]').length).toBeGreaterThan(10);
    });
    expect(listCalls).toBe(1);
    await openDisable(user, 'tag-m2');
    await waitReferenceLoaded();
    const area = screen.getByTestId('disable-reason-input').querySelector('textarea') as HTMLTextAreaElement;
    await user.type(area, '重复标签');
    await user.click(buttonByTestId('disable-confirm-button'));
    await waitFor(() => {
      expect(listCalls).toBe(2);
    });
    expect(base.state.tags.find((tag) => tag.id === 'tag-m2')?.deletedAt).not.toBeNull();
    expect(base.audit.length).toBe(1);
    expect(base.audit[0].operatorId).toBe('op-3277');
  });

  it('merge 接口报错时弹窗保持打开并显示错误，不定位、不改标签状态', async () => {
    const user = setupUser();
    const client = createMockTagCenterClient({ referenceLatencyMs: 0, writeLatencyMs: 0, failWrite: true });
    render(<TagCenterPage client={client} operatorId="op-3277" />);
    await waitFor(() => {
      expect(document.querySelectorAll('[data-tag-id]').length).toBeGreaterThan(10);
    });
    await openMerge(user, 'tag-m1');
    await waitReferenceLoaded();
    await openSelect(user, 'merge-target-select');
    await pickOption(user, '企业会员');
    await user.click(buttonByTestId('merge-confirm-button'));

    await waitFor(() => {
      expect(screen.getByTestId('merge-submit-error')).toBeTruthy();
    });
    expect(screen.getByTestId('merge-tag-dialog').getAttribute('data-dialog-visible')).toBe('true');
    expect(document.querySelectorAll('[data-located="true"]').length).toBe(0);
    expect((document.querySelector('[data-tag-id="tag-m1"]') as HTMLElement).getAttribute('data-tag-status')).toBe('active');
  });
});
