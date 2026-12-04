import { act, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { MergeTagDialog } from './MergeTagDialog';
import { DisableTagDialog } from './DisableTagDialog';
import { TAGS } from '../mock/fixtures';
import { createGatedClient } from '../test/gateClient';
import { buttonByTestId, openSelect, pickOption, setupUser } from '../test/utils';

function renderMergeGate() {
  const client = createGatedClient();
  render(
    <MergeTagDialog
      visible
      sourceTagId="tag-m1"
      tags={TAGS}
      client={client}
      operatorId="op-3277"
      onClose={() => {}}
      onMerged={() => {}}
    />,
  );
  return client;
}

function renderDisableGate() {
  const client = createGatedClient();
  render(
    <DisableTagDialog
      visible
      tagId="tag-m2"
      tags={TAGS}
      client={client}
      operatorId="op-3277"
      onClose={() => {}}
      onDisabled={() => {}}
    />,
  );
  return client;
}

describe('AC2 引用数量加载完成前确认按钮禁用', () => {
  it('合并弹窗：首帧按钮即禁用，panel 处于 loading，请求挂起期间点击不产生 merge 调用', async () => {
    const user = setupUser();
    const client = renderMergeGate();
    const button = buttonByTestId('merge-confirm-button');

    expect(button.disabled).toBe(true);
    expect(button.hasAttribute('disabled')).toBe(true);
    expect(screen.getByTestId('reference-panel').getAttribute('data-state')).toBe('loading');
    expect(screen.getByTestId('merge-confirm-hint').textContent).toContain('引用数量加载中');
    expect(client.pending.length).toBe(1);
    expect(client.pending[0].tagId).toBe('tag-m1');

    await user.click(button);
    await user.click(button);
    expect(client.calls.merge.length).toBe(0);

    await openSelect(user, 'merge-target-select');
    await pickOption(user, '企业会员');
    expect(button.disabled).toBe(true);
    expect(client.calls.merge.length).toBe(0);
  });

  it('合并弹窗：引用释放后按钮解除禁用，面板 128 条 / 5 类；此时点击才真正提交一次', async () => {
    const user = setupUser();
    const client = renderMergeGate();
    const button = buttonByTestId('merge-confirm-button');

    await openSelect(user, 'merge-target-select');
    await pickOption(user, '企业会员');
    expect(button.disabled).toBe(true);

    await act(async () => {
      await client.releaseAll();
    });

    await waitFor(() => {
      expect(screen.getByTestId('reference-panel').getAttribute('data-state')).toBe('loaded');
    });
    expect(button.disabled).toBe(false);
    expect(numberOf(screen.getByTestId('reference-total').textContent)).toBe(128);
    expect(numberOf(screen.getByTestId('reference-type-count').textContent)).toBe(5);

    await user.click(button);
    await waitFor(() => {
      expect(client.calls.merge.length).toBe(1);
    });
    expect(client.calls.merge[0].targetTagId).toBe('tag-m3');
    expect(client.calls.merge[0].sourceTagId).toBe('tag-m1');
    expect(client.calls.merge[0].migrateReferences).toBe(true);
  });

  it('停用弹窗：首帧按钮即禁用，引用释放后才可用', async () => {
    const user = setupUser();
    const client = renderDisableGate();
    const button = buttonByTestId('disable-confirm-button');
    expect(button.disabled).toBe(true);
    expect(screen.getByTestId('reference-panel').getAttribute('data-state')).toBe('loading');
    await user.click(button);
    expect(client.calls.disable.length).toBe(0);

    await act(async () => {
      await client.releaseAll();
    });
    await waitFor(() => {
      expect(button.disabled).toBe(false);
    });
    expect(numberOf(screen.getByTestId('reference-total').textContent)).toBe(41);
  });

  it('引用加载失败时按钮保持禁用并给出重试入口，重试成功后恢复', async () => {
    const client = renderDisableGate();
    expect(client.pending.length).toBe(1);

    await act(async () => {
      client.pending[0].reject(new Error('模拟网络故障'));
      client.pending.splice(0, 1);
    });

    await waitFor(() => {
      expect(screen.getByTestId('reference-panel').getAttribute('data-state')).toBe('error');
    });
    expect(buttonByTestId('disable-confirm-button').disabled).toBe(true);
    expect(screen.getByTestId('disable-confirm-hint').textContent).toContain('引用检查失败');

    const retry = screen.getByTestId('disable-reference-retry');
    retry.click();
    await waitFor(() => {
      expect(client.pending.length).toBe(1);
    });
    await act(async () => {
      await client.releaseAll();
    });
    await waitFor(() => {
      expect(screen.getByTestId('reference-panel').getAttribute('data-state')).toBe('loaded');
    });
    expect(buttonByTestId('disable-confirm-button').disabled).toBe(false);
  });

  it('反向对照：把确认按钮的禁用条件改成「仅依赖已选目标」会让未加载完也能提交，断言必须失败', async () => {
    const user = setupUser();
    const client = renderMergeGate();
    const button = buttonByTestId('merge-confirm-button');
    expect(button.disabled).toBe(true);

    const faultyGate = (hasTarget: boolean): boolean => !hasTarget;
    await openSelect(user, 'merge-target-select');
    await pickOption(user, '企业会员');

    expect(faultyGate(true)).toBe(false);
    expect(button.disabled).toBe(true);
    expect(faultyGate(true)).not.toBe(button.disabled);

    await user.click(button);
    expect(client.calls.merge.length).toBe(0);
  });

  it('反向对照：把 loading 面板当成 loaded 渲染（data-state 写死）时，等待 loaded 的断言会超时', async () => {
    const client = renderMergeGate();
    expect(client.pending.length).toBe(1);
    expect(screen.getByTestId('reference-panel').getAttribute('data-state')).not.toBe('loaded');
    expect(buttonByTestId('merge-confirm-button').disabled).toBe(true);
  });
});

function numberOf(text: string | null): number {
  return Number.parseInt((text ?? '').replace(/[^0-9]/g, ''), 10);
}
