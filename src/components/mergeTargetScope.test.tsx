import { render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { MergeTagDialog } from './MergeTagDialog';
import { TAGS } from '../mock/fixtures';
import type { Tag } from '../domain/types';
import { buildMergeTargetOptions } from '../domain/tagRules';
import { assertNoCrossDictionary, assertSameDictionaryOnly } from '../test/mutationGuard';
import { makeClient, openSelect, optionLabels, setupUser } from '../test/utils';

function renderMerge(tags: Tag[] = TAGS, sourceTagId = 'tag-m1') {
  const client = makeClient();
  render(
    <MergeTagDialog
      visible
      sourceTagId={sourceTagId}
      tags={tags}
      client={client}
      operatorId="op-3277"
      onClose={() => {}}
      onMerged={() => {}}
    />,
  );
  return client;
}

async function waitLoaded(): Promise<void> {
  await waitFor(() => {
    expect(screen.getByTestId('reference-panel').getAttribute('data-state')).toBe('loaded');
  });
}

async function waitSettled(): Promise<void> {
  await waitFor(() => {
    const state = screen.getByTestId('reference-panel').getAttribute('data-state');
    expect(state === 'loaded' || state === 'empty' || state === 'error').toBe(true);
  });
}

describe('AC1 合并目标选择器只出现同一字典的标签', () => {
  it('来源 tag-m1（会员画像字典）的选择器恰好渲染 2 个候选，且均为 dict-member', async () => {
    const user = setupUser();
    renderMerge();
    await waitLoaded();

    const options = await openSelect(user, 'merge-target-select');
    expect(options.length).toBe(2);
    expect(optionLabels(options).sort()).toEqual(['企业会员', '沉睡会员'].sort());

    const holder = screen.getByTestId('merge-target-select');
    expect(holder.getAttribute('data-target-candidate-count')).toBe('2');
    const candidateIds = (holder.getAttribute('data-target-candidate-ids') ?? '').split(',').filter(Boolean);
    expect(candidateIds.length).toBe(2);
    const candidates = TAGS.filter((tag) => candidateIds.includes(tag.id));
    assertSameDictionaryOnly('dict-member', candidates);
    expect(assertNoCrossDictionary('dict-member', candidates)).toBe(0);
  });

  it('界面候选集合与领域规则 buildMergeTargetOptions 完全一致（集合相等，不是子集）', async () => {
    setupUser();
    renderMerge();
    await waitLoaded();
    const holder = screen.getByTestId('merge-target-select');
    const domIds = (holder.getAttribute('data-target-candidate-ids') ?? '').split(',').filter(Boolean).sort();
    const ruleIds = buildMergeTargetOptions(TAGS, 'tag-m1').map((tag) => tag.id).sort();
    expect(domIds).toEqual(ruleIds);
    expect(domIds).not.toContain('tag-d1');
    expect(domIds).not.toContain('tag-d2');
    expect(domIds).not.toContain('tag-k1');
    expect(domIds).not.toContain('tag-k2');
  });

  it('来源 tag-d2（商机跟进字典）切换后列表换成该字典的 3 个候选，跨字典数量仍为 0', async () => {
    const user = setupUser();
    const client = renderMerge(TAGS, 'tag-d2');
    await waitLoaded();
    const options = await openSelect(user, 'merge-target-select');
    expect(options.length).toBe(3);
    expect(optionLabels(options).sort()).toEqual(['流失风险', '商机阶段', '初次接洽', '方案报价'].filter((name) => name !== '流失风险').sort());
    const holder = screen.getByTestId('merge-target-select');
    const candidateIds = (holder.getAttribute('data-target-candidate-ids') ?? '').split(',').filter(Boolean);
    assertSameDictionaryOnly('dict-deal', TAGS.filter((tag) => candidateIds.includes(tag.id)));
    expect(client.calls.reference).toEqual(['tag-d2']);
  });

  it('来源 tag-d1 有下级时，下级 tag-d1-1/tag-d1-2 与其自身都被排除，只剩 tag-d2 一个候选', async () => {
    setupUser();
    renderMerge(TAGS, 'tag-d1');
    await waitLoaded();
    const candidateIds = (screen.getByTestId('merge-target-select').getAttribute('data-target-candidate-ids') ?? '')
      .split(',')
      .filter(Boolean);
    expect(candidateIds).toEqual(['tag-d2']);
  });

  it('已停用 tag-m4 与已合并 tag-m5 不进入候选（候选数 2 而不是 4）', async () => {
    setupUser();
    renderMerge();
    await waitLoaded();
    const candidateIds = (screen.getByTestId('merge-target-select').getAttribute('data-target-candidate-ids') ?? '')
      .split(',')
      .filter(Boolean);
    expect(candidateIds).not.toContain('tag-m4');
    expect(candidateIds).not.toContain('tag-m5');
    const sameDictActive = TAGS.filter((tag) => tag.dictId === 'dict-member' && tag.status === 'active');
    expect(sameDictActive.length).toBe(5);
    expect(candidateIds.length).toBe(2);
  });

  it('反向对照：使用朴素「全站可用标签」过滤会漏出 6 个跨字典候选，断言守卫必须抛错', () => {
    const naive = TAGS.filter((tag) => tag.status === 'active' && tag.id !== 'tag-m1');
    expect(naive.length).toBe(10);
    expect(() => assertNoCrossDictionary('dict-member', naive)).toThrow(/tag-d1/);
    expect(() => assertSameDictionaryOnly('dict-member', naive)).toThrow();
    const leaked = naive.filter((tag) => tag.dictId !== 'dict-member').length;
    expect(leaked).toBe(6);
  });

  it('反向对照：把来源标签的下级当成合法目标会被规则拒绝（避免自我合并成环）', async () => {
    setupUser();
    renderMerge();
    await waitLoaded();
    const candidateIds = (screen.getByTestId('merge-target-select').getAttribute('data-target-candidate-ids') ?? '')
      .split(',')
      .filter(Boolean);
    expect(candidateIds).not.toContain('tag-m1-1');
    expect(candidateIds).not.toContain('tag-m1-2');
  });
});

describe('AC1 边界：字典内没有其他可用标签', () => {
  it('只保留一个标签的字典里候选数为 0，并显示空候选提示', async () => {
    const lonely: Tag[] = [
      { id: 'tag-x1', dictId: 'dict-x', name: '唯一标签', parentId: null, status: 'active', mergedIntoId: null, deletedAt: null, orgId: 'o', siteId: 's', createdAt: '2026-01-01T00:00:00Z' },
      { id: 'tag-y1', dictId: 'dict-y', name: '别的字典标签', parentId: null, status: 'active', mergedIntoId: null, deletedAt: null, orgId: 'o', siteId: 's', createdAt: '2026-01-01T00:00:00Z' },
    ];
    setupUser();
    renderMerge(lonely, 'tag-x1');
    await waitSettled();
    expect(screen.getByTestId('merge-target-select').getAttribute('data-target-candidate-count')).toBe('0');
    expect(screen.getByTestId('merge-empty-options').textContent).toContain('没有可作为合并目标的标签');
    expect(screen.queryByText('别的字典标签')).toBeNull();
  });
});
