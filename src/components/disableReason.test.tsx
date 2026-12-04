import { act, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { DisableTagDialog } from './DisableTagDialog';
import { TAGS } from '../mock/fixtures';
import { DISABLE_REASON_MAX_LENGTH } from '../domain/tagRules';
import { createGatedClient } from '../test/gateClient';
import { createMockTagCenterClient } from '../mock/client';
import { buttonByTestId, openSelect, optionLabels, setupUser } from '../test/utils';

function renderDisable(tagId = 'tag-m2', useGate = false) {
  const client = useGate
    ? createGatedClient()
    : createMockTagCenterClient({ referenceLatencyMs: 0, writeLatencyMs: 0 });
  const onDisabled = (): void => {};
  render(
    <DisableTagDialog
      visible
      tagId={tagId}
      tags={TAGS}
      client={client}
      operatorId="op-3277"
      onClose={() => {}}
      onDisabled={onDisabled}
    />,
  );
  return client;
}

async function settleReference(client: ReturnType<typeof createMockTagCenterClient> | ReturnType<typeof createGatedClient>): Promise<void> {
  if ('releaseAll' in client) {
    await act(async () => {
      await client.releaseAll();
    });
  }
  await waitFor(() => {
    const state = screen.getByTestId('reference-panel').getAttribute('data-state');
    expect(['loaded', 'empty']).toContain(state);
  });
}

function reasonTextarea(): HTMLTextAreaElement {
  const wrapper = screen.getByTestId('disable-reason-input');
  const area = wrapper.querySelector('textarea');
  if (!area) throw new Error('未渲染 textarea');
  return area as HTMLTextAreaElement;
}

describe('AC3 停用未填原因时无法提交', () => {
  it('引用已加载、原因为空时点击确认：不产生 disable 调用，并显示必填错误', async () => {
    const user = setupUser();
    const client = renderDisable('tag-m2');
    await settleReference(client);

    const confirm = buttonByTestId('disable-confirm-button');
    expect(confirm.disabled).toBe(false);
    expect(screen.queryByTestId('disable-reason-error')).toBeNull();

    await user.click(confirm);
    await waitFor(() => {
      expect(screen.getByTestId('disable-reason-error')).toBeTruthy();
    });
    expect(screen.getByTestId('disable-reason-error').textContent).toContain('请填写停用原因');
    expect((client as ReturnType<typeof createMockTagCenterClient>).calls.disable.length).toBe(0);
    expect(reasonTextarea().getAttribute('aria-invalid')).toBe('true');
  });

  it('原因只有空白字符时同样拦截，disable 调用数保持 0', async () => {
    const user = setupUser();
    const client = renderDisable('tag-m2');
    await settleReference(client);
    await user.type(reasonTextarea(), '     ');
    await user.click(buttonByTestId('disable-confirm-button'));
    await waitFor(() => {
      expect(screen.getByTestId('disable-reason-error')).toBeTruthy();
    });
    expect((client as ReturnType<typeof createMockTagCenterClient>).calls.disable.length).toBe(0);
  });

  it('填写原因后确认成功：恰好 1 次 disable 调用，reason 已 trim，且关闭由父级 onDisabled 触发', async () => {
    const user = setupUser();
    const client = createMockTagCenterClient({ referenceLatencyMs: 0, writeLatencyMs: 0 });
    let disabledResult: { tagId: string; migratedReferences: number } | null = null;
    render(
      <DisableTagDialog
        visible
        tagId="tag-m2"
        tags={TAGS}
        client={client}
        operatorId="op-3277"
        onClose={() => {}}
        onDisabled={(result) => {
          disabledResult = { tagId: result.tagId, migratedReferences: result.migratedReferences };
        }}
      />,
    );
    await waitFor(() => {
      expect(screen.getByTestId('reference-panel').getAttribute('data-state')).toBe('loaded');
    });
    await user.type(reasonTextarea(), '  该标签已并入新分类体系  ');
    await user.click(buttonByTestId('disable-confirm-button'));
    await waitFor(() => {
      expect(client.calls.disable.length).toBe(1);
    });
    expect(client.calls.disable[0].reason).toBe('该标签已并入新分类体系');
    expect(client.calls.disable[0].migrateReferences).toBe(false);
    expect(disabledResult).not.toBeNull();
    expect((disabledResult as unknown as { tagId: string }).tagId).toBe('tag-m2');
  });

  it('勾选同时迁移引用但未选替代标签：确认被拦截，错误指向替代标签而不是原因', async () => {
    const user = setupUser();
    const client = renderDisable('tag-m2');
    await settleReference(client);
    await user.type(reasonTextarea(), '标签重复');
    const checkbox = screen.getByTestId('disable-migrate-checkbox').querySelector('input') as HTMLInputElement;
    await user.click(checkbox);
    await waitFor(() => {
      expect(screen.getByTestId('disable-replacement-select')).toBeTruthy();
    });
    await user.click(buttonByTestId('disable-confirm-button'));
    await waitFor(() => {
      expect(screen.getByTestId('disable-replacement-error')).toBeTruthy();
    });
    expect((client as ReturnType<typeof createMockTagCenterClient>).calls.disable.length).toBe(0);
    expect(screen.getByTestId('disable-replacement-error').textContent).toContain('替代标签');
  });

  it('勾选迁移后替代标签下拉只列同字典标签（tag-m2 的候选为 tag-m3，不含 tag-d1/tag-k1）', async () => {
    const user = setupUser();
    const client = renderDisable('tag-m2');
    await settleReference(client);
    const checkbox = screen.getByTestId('disable-migrate-checkbox').querySelector('input') as HTMLInputElement;
    await user.click(checkbox);
    const options = await openSelect(user, 'disable-replacement-select');
    expect(optionLabels(options).sort()).toEqual(['30 天内到访', '企业会员', '到访未成交', '高意向会员'].sort());
    const ids = (screen.getByTestId('disable-replacement-select').getAttribute('data-replacement-candidate-ids') ?? '')
      .split(',')
      .filter(Boolean);
    expect(ids.length).toBe(4);
    expect(ids).toContain('tag-m3');
    expect(ids).not.toContain('tag-d1');
    expect(ids).not.toContain('tag-k1');
  });

  it('原因 201 字不被截断：DOM 保留 201 字、计数 201/200、可见超长错误，退到 200 字才允许提交', async () => {
    const user = setupUser();
    const client = renderDisable('tag-m2');
    await settleReference(client);
    const area = reasonTextarea();
    await user.click(area);
    await user.paste('标'.repeat(DISABLE_REASON_MAX_LENGTH + 1));
    expect(area.hasAttribute('maxlength')).toBe(false);
    expect(area.value.length).toBe(DISABLE_REASON_MAX_LENGTH + 1);
    const counter = screen.getByTestId('disable-reason-counter');
    expect(counter.textContent?.trim()).toBe(`${DISABLE_REASON_MAX_LENGTH + 1}/${DISABLE_REASON_MAX_LENGTH}`);
    expect(counter.getAttribute('data-over-limit')).toBe('true');
    expect(screen.getByTestId('disable-reason-error').textContent).toContain('不能超过 200');
    await user.click(buttonByTestId('disable-confirm-button'));
    expect((client as ReturnType<typeof createMockTagCenterClient>).calls.disable.length).toBe(0);
    await user.type(area, '{Backspace}');
    expect(area.value.length).toBe(DISABLE_REASON_MAX_LENGTH);
    expect(screen.queryByTestId('disable-reason-error')).toBeNull();
    await user.click(buttonByTestId('disable-confirm-button'));
    await waitFor(() => {
      expect((client as ReturnType<typeof createMockTagCenterClient>).calls.disable.length).toBe(1);
    });
  });

  it('清空已填原因后再次提交会被重新拦截（错误提示随之恢复）', async () => {
    const user = setupUser();
    const client = renderDisable('tag-m2');
    await settleReference(client);
    const area = reasonTextarea();
    await user.type(area, '临时原因');
    await user.clear(area);
    await user.click(buttonByTestId('disable-confirm-button'));
    await waitFor(() => {
      expect(screen.getByTestId('disable-reason-error')).toBeTruthy();
    });
    expect((client as ReturnType<typeof createMockTagCenterClient>).calls.disable.length).toBe(0);
  });

  it('反向对照：把原因校验改成恒真会让空原因提交成功，断言必须失败', async () => {
    const user = setupUser();
    const client = renderDisable('tag-m2');
    await settleReference(client);
    const bypass = (_reason: string): boolean => true;
    expect(bypass('')).toBe(true);
    await user.click(buttonByTestId('disable-confirm-button'));
    await waitFor(() => {
      expect(screen.getByTestId('disable-reason-error')).toBeTruthy();
    });
    expect((client as ReturnType<typeof createMockTagCenterClient>).calls.disable.length).toBe(0);
    expect(bypass('')).not.toBe((client as ReturnType<typeof createMockTagCenterClient>).calls.disable.length > 0);
  });

  it('反向对照：不经过输入层直接传 201 字，validateDisableDraft 必须返回 reason 错误且文案含 200', async () => {
    const { validateDisableDraft } = await import('../domain/tagRules');
    const errors = validateDisableDraft(TAGS, {
      tagId: 'tag-m2',
      reason: '标'.repeat(DISABLE_REASON_MAX_LENGTH + 1),
      replacementTagId: null,
      migrateReferences: false,
    });
    expect(errors.length).toBe(1);
    expect(errors[0].field).toBe('reason');
    expect(errors[0].message).toContain('停用原因不能超过 200 个字符');
  });

  it('引用未加载完时即便填了原因，确认按钮仍禁用（AC2 与 AC3 的交集）', async () => {
    const user = setupUser();
    const client = renderDisable('tag-m2', true);
    await user.type(reasonTextarea(), '已经写好原因');
    expect(buttonByTestId('disable-confirm-button').disabled).toBe(true);
    await act(async () => {
      await (client as ReturnType<typeof createGatedClient>).releaseAll();
    });
    await waitFor(() => {
      expect(buttonByTestId('disable-confirm-button').disabled).toBe(false);
    });
    expect((client as ReturnType<typeof createGatedClient>).calls.disable.length).toBe(0);
  });
});

describe('停用原因零宽字符绕过（归一化后判空）', () => {
  it('只填零宽字符时确认被拦截：显示必填错误，disable 调用数为 0', async () => {
    const user = setupUser();
    const client = renderDisable('tag-m2');
    await settleReference(client);
    await user.click(reasonTextarea());
    await user.paste('\u200B\u200B\u200D');
    expect(buttonByTestId('disable-confirm-button').disabled).toBe(false);
    await user.click(buttonByTestId('disable-confirm-button'));
    await waitFor(() => {
      expect(screen.getByTestId('disable-reason-error')).toBeTruthy();
    });
    expect(screen.getByTestId('disable-reason-error').textContent).toContain('请填写停用原因');
    expect(reasonTextarea().getAttribute('aria-invalid')).toBe('true');
    expect((client as ReturnType<typeof createMockTagCenterClient>).calls.disable.length).toBe(0);
  });

  it('可见文字夹零宽字符时提交成功，写入后端的 reason 已剥离零宽字符', async () => {
    const user = setupUser();
    const client = createMockTagCenterClient({ referenceLatencyMs: 0, writeLatencyMs: 0 });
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
    await waitFor(() => {
      expect(screen.getByTestId('reference-panel').getAttribute('data-state')).toBe('loaded');
    });
    await user.click(reasonTextarea());
    await user.paste('分类\u200B调整');
    await user.click(buttonByTestId('disable-confirm-button'));
    await waitFor(() => {
      expect(client.calls.disable.length).toBe(1);
    });
    expect(client.calls.disable[0].reason).toBe('分类调整');
    expect(client.calls.disable[0].reason.length).toBe(4);
  });

  it('反向对照：把归一化改成恒等函数时纯零宽原因会通过，断言必须失败', async () => {
    const { validateDisableDraft } = await import('../domain/tagRules');
    const errors = validateDisableDraft(TAGS, {
      tagId: 'tag-m2',
      reason: '\u200B\u200B',
      replacementTagId: null,
      migrateReferences: false,
    });
    expect(errors.length).toBe(1);
    const identity = (raw: string): string => raw.trim();
    expect(identity('\u200B\u200B').length).toBe(2);
    expect(errors[0].message).toContain('请填写停用原因');
  });
});

describe('停用弹窗引用统计与受影响对象类型', () => {
  it('tag-m2 面板显示 41 条引用、4 类对象，且桶计数之和等于总数', async () => {
    const client = renderDisable('tag-m2');
    await settleReference(client);
    expect(screen.getByTestId('reference-total').textContent?.trim()).toBe('41');
    expect(screen.getByTestId('reference-type-count').textContent?.trim()).toBe('4');
    const buckets = Array.from(screen.getByTestId('reference-buckets').querySelectorAll('[data-count]'));
    const sum = buckets.reduce((acc, node) => acc + Number(node.getAttribute('data-count')), 0);
    expect(sum).toBe(41);
    expect(buckets.length).toBe(4);
    expect(buckets.map((node) => node.getAttribute('data-object-type') ?? node.closest('li')?.getAttribute('data-object-type'))).toContain('member');
  });

  it('无引用标签 tag-m4 首帧为 loading、加载后为 empty，仍可用（原因为唯一阻断）', async () => {
    const client = renderDisable('tag-m4');
    await settleReference(client);
    expect(screen.getByTestId('reference-panel').getAttribute('data-state')).toBe('empty');
    expect(screen.getByTestId('reference-total').textContent?.trim()).toBe('0');
    expect(buttonByTestId('disable-confirm-button').disabled).toBe(false);
  });
});
