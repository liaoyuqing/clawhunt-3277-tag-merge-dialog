import { describe, expect, it } from 'vitest';
import {
  DISABLE_REASON_MAX_LENGTH,
  buildMergeTargetOptions,
  buildReplacementOptions,
  collectSubtreeIds,
  errorsToMap,
  validateDisableDraft,
  validateTargetTag,
} from './tagRules';
import { TAGS } from '../mock/fixtures';
import type { Tag } from './types';

const ids = (tags: Tag[]): string[] => tags.map((tag) => tag.id).sort();

describe('collectSubtreeIds', () => {
  it('返回来源标签与其全部下级，共 3 个', () => {
    const result = collectSubtreeIds(TAGS, 'tag-m1');
    expect(result.size).toBe(3);
    expect(ids(TAGS.filter((tag) => result.has(tag.id)))).toEqual(['tag-m1', 'tag-m1-1', 'tag-m1-2']);
  });

  it('没有下级的标签只返回自身', () => {
    expect(collectSubtreeIds(TAGS, 'tag-m2').size).toBe(1);
  });

  it('对不存在的标签仍返回只含该 id 的集合，不死循环', () => {
    expect(Array.from(collectSubtreeIds(TAGS, 'tag-missing'))).toEqual(['tag-missing']);
  });
});

describe('buildMergeTargetOptions 只列同一字典的标签', () => {
  it('来源 tag-m1 的目标列表恰好 2 个，全部属于 dict-member', () => {
    const options = buildMergeTargetOptions(TAGS, 'tag-m1');
    expect(options.length).toBe(2);
    expect(ids(options)).toEqual(['tag-m2', 'tag-m3']);
    expect(options.every((tag) => tag.dictId === 'dict-member')).toBe(true);
  });

  it('跨字典标签数为 0，而朴素过滤会漏出 6 个跨字典候选', () => {
    const options = buildMergeTargetOptions(TAGS, 'tag-m1');
    expect(options.filter((tag) => tag.dictId !== 'dict-member').length).toBe(0);
    const naive = TAGS.filter((tag) => tag.status === 'active' && tag.id !== 'tag-m1');
    expect(naive.filter((tag) => tag.dictId !== 'dict-member').length).toBe(6);
  });

  it('排除来源标签自身与其下级', () => {
    const options = buildMergeTargetOptions(TAGS, 'tag-m1');
    const blocked = ['tag-m1', 'tag-m1-1', 'tag-m1-2'];
    expect(options.some((tag) => blocked.includes(tag.id))).toBe(false);
  });

  it('排除已停用与已合并的标签', () => {
    const options = buildMergeTargetOptions(TAGS, 'tag-m1');
    expect(options.some((tag) => tag.id === 'tag-m4')).toBe(false);
    expect(options.some((tag) => tag.id === 'tag-m5')).toBe(false);
  });

  it('知识库字典内只剩 1 个候选', () => {
    expect(ids(buildMergeTargetOptions(TAGS, 'tag-k1'))).toEqual(['tag-k2']);
  });

  it('来源标签不存在时返回空列表', () => {
    expect(buildMergeTargetOptions(TAGS, 'tag-nope')).toEqual([]);
  });
});

describe('buildReplacementOptions', () => {
  it('与合并目标列表保持同一字典约束', () => {
    const options = buildReplacementOptions(TAGS, 'tag-d2');
    expect(ids(options)).toEqual(['tag-d1', 'tag-d1-1', 'tag-d1-2']);
    expect(options.every((tag) => tag.dictId === 'dict-deal')).toBe(true);
  });
});

describe('validateTargetTag', () => {
  it('未选择目标标签时报错且字段为 targetTagId', () => {
    const errors = validateTargetTag(TAGS, 'tag-m1', null);
    expect(errors.length).toBe(1);
    expect(errors[0].field).toBe('targetTagId');
  });

  it('跨字典目标 tag-d1 被拒绝', () => {
    const errors = validateTargetTag(TAGS, 'tag-m1', 'tag-d1');
    expect(errors.length).toBe(1);
    expect(errors[0].message).toContain('同一字典');
  });

  it('同字典目标 tag-m2 通过校验', () => {
    expect(validateTargetTag(TAGS, 'tag-m1', 'tag-m2')).toEqual([]);
  });

  it('来源标签自己的下级 tag-m1-1 被拒绝', () => {
    expect(validateTargetTag(TAGS, 'tag-m1', 'tag-m1-1').length).toBe(1);
  });
});

describe('validateDisableDraft 停用原因必填', () => {
  const base = { tagId: 'tag-m2', reason: '分类体系调整', replacementTagId: null, migrateReferences: false };

  it('空字符串原因被拒绝', () => {
    const errors = validateDisableDraft(TAGS, { ...base, reason: '' });
    expect(errors.map((error) => error.field)).toEqual(['reason']);
  });

  it('纯空白原因被拒绝', () => {
    const errors = validateDisableDraft(TAGS, { ...base, reason: '   ' });
    expect(errors[0].field).toBe('reason');
  });

  it('原因恰为 200 字符时通过', () => {
    expect(validateDisableDraft(TAGS, { ...base, reason: '标'.repeat(DISABLE_REASON_MAX_LENGTH) })).toEqual([]);
  });

  it('原因 201 字符时被拒绝', () => {
    const errors = validateDisableDraft(TAGS, { ...base, reason: '标'.repeat(DISABLE_REASON_MAX_LENGTH + 1) });
    expect(errors[0].message).toContain('200');
  });

  it('勾选迁移但未选替代标签时报错', () => {
    const errors = validateDisableDraft(TAGS, { ...base, migrateReferences: true });
    expect(errors.map((error) => error.field)).toEqual(['replacementTagId']);
  });

  it('勾选迁移并选择同字典替代标签时通过', () => {
    const errors = validateDisableDraft(TAGS, {
      ...base,
      migrateReferences: true,
      replacementTagId: 'tag-m3',
    });
    expect(errors).toEqual([]);
  });

  it('替代标签跨字典时被拒绝', () => {
    const errors = validateDisableDraft(TAGS, {
      ...base,
      migrateReferences: true,
      replacementTagId: 'tag-k2',
    });
    expect(errors[0].field).toBe('replacementTagId');
  });

  it('未勾选迁移时忽略替代标签为空', () => {
    expect(validateDisableDraft(TAGS, { ...base, replacementTagId: null })).toEqual([]);
  });
});

describe('errorsToMap', () => {
  it('同一字段只保留首条错误', () => {
    const map = errorsToMap([
      { field: 'reason', message: 'A' },
      { field: 'reason', message: 'B' },
      { field: 'targetTagId', message: 'C' },
    ]);
    expect(map.reason).toBe('A');
    expect(map.targetTagId).toBe('C');
  });
});
