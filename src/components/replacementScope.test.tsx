import { render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { DisableTagDialog } from './DisableTagDialog';
import type { Tag } from '../domain/types';
import { createMockTagCenterClient } from '../mock/client';
import { buttonByTestId, setupUser } from '../test/utils';

function tagWith(id: string, parentId: string | null, dictId = 'dict-x', status: Tag['status'] = 'active'): Tag {
  return {
    id,
    dictId,
    name: id,
    parentId,
    status,
    mergedIntoId: null,
    deletedAt: null,
    orgId: 'o',
    siteId: 's',
    createdAt: '2026-01-01T00:00:00Z',
  };
}

// 三级同字典：tag-a > tag-a-1 > tag-a-1-1，另有兄弟 tag-a-2、根 tag-b、跨字典 tag-o。
const LINEAGE: Tag[] = [
  tagWith('tag-a', null),
  tagWith('tag-a-1', 'tag-a'),
  tagWith('tag-a-1-1', 'tag-a-1'),
  tagWith('tag-a-2', 'tag-a'),
  tagWith('tag-b', null),
  tagWith('tag-o', null, 'dict-other'),
];

function renderDisable(tags: Tag[], tagId: string) {
  const client = createMockTagCenterClient({ referenceLatencyMs: 0, writeLatencyMs: 0 });
  render(
    <DisableTagDialog
      visible
      tagId={tagId}
      tags={tags}
      client={client}
      operatorId="op-3277"
      onClose={() => {}}
      onDisabled={() => {}}
    />,
  );
  return client;
}

async function waitLoaded(): Promise<void> {
  await waitFor(() => {
    expect(['loaded', 'empty']).toContain(screen.getByTestId('reference-panel').getAttribute('data-state'));
  });
}

async function checkMigrate(user: ReturnType<typeof setupUser>): Promise<void> {
  const checkbox = screen.getByTestId('disable-migrate-checkbox').querySelector('input') as HTMLInputElement;
  await user.click(checkbox);
}

function candidateIds(): string[] {
  return (screen.getByTestId('disable-replacement-select').getAttribute('data-replacement-candidate-ids') ?? '')
    .split(',')
    .filter(Boolean);
}

describe('停用替代标签排除同链：自身/祖先/后代', () => {
  it('停用子标签 tag-a-1：父、子、自身都不在候选，兄弟 tag-a-2 保留', async () => {
    const user = setupUser();
    renderDisable(LINEAGE, 'tag-a-1');
    await waitLoaded();
    await checkMigrate(user);
    const ids = candidateIds();
    expect(ids).toEqual(['tag-a-2', 'tag-b']);
    expect(ids).not.toContain('tag-a');
    expect(ids).not.toContain('tag-a-1');
    expect(ids).not.toContain('tag-a-1-1');
    expect(screen.getByTestId('disable-replacement-select').getAttribute('data-replacement-candidate-count')).toBe('2');
  });

  it('停用根标签 tag-a：直接子标签 tag-a-1 提升为根，仍在候选；孙 tag-a-1-1 排除', async () => {
    const user = setupUser();
    renderDisable(LINEAGE, 'tag-a');
    await waitLoaded();
    await checkMigrate(user);
    const ids = candidateIds();
    expect(ids).toContain('tag-a-1');
    expect(ids).not.toContain('tag-a');
    expect(ids).not.toContain('tag-a-1-1');
    expect(ids).toEqual(['tag-a-1', 'tag-a-2', 'tag-b']);
  });

  it('选项为空时确认禁用并提示，点击不产生 disable 调用', async () => {
    const user = setupUser();
    const solo = [tagWith('tag-solo', null, 'dict-solo')];
    const client = renderDisable(solo, 'tag-solo');
    await waitLoaded();
    await checkMigrate(user);
    const confirm = buttonByTestId('disable-confirm-button');
    expect(confirm.disabled).toBe(true);
    expect(screen.getByTestId('disable-replacement-empty').textContent).toContain('没有可用的替代标签');
    expect(screen.getByTestId('disable-confirm-hint').textContent).toContain('没有可用的替代标签');
    await user.click(confirm);
    expect(client.calls.disable.length).toBe(0);
  });

  it('反向对照：把候选过滤退化为全站同字典 active 会漏出父/子/自身，断言必须失败', async () => {
    const user = setupUser();
    renderDisable(LINEAGE, 'tag-a-1');
    await waitLoaded();
    await checkMigrate(user);
    const naive = LINEAGE.filter((tag) => tag.status === 'active' && tag.dictId === 'dict-x' && tag.id !== 'tag-a-1')
      .map((tag) => tag.id)
      .sort();
    expect(naive).toEqual(['tag-a', 'tag-a-1-1', 'tag-a-2', 'tag-b']);
    expect(candidateIds().sort()).not.toEqual(naive);
  });
});
