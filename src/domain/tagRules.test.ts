import { describe, expect, it } from 'vitest';
import {
  DISABLE_REASON_MAX_LENGTH,
  buildMergeTargetOptions,
  buildReplacementOptions,
  collectSubtreeIds,
  errorsToMap,
  normalizeReason,
  validateDisableDraft,
  validateTargetTag,
} from './tagRules';
import { TAGS } from '../mock/fixtures';
import type { Tag } from './types';

const ids = (tags: Tag[]): string[] => tags.map((tag) => tag.id).sort();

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

describe('buildReplacementOptions 排除自身/祖先/后代，防止同链倒挂', () => {
  it('停用子标签 tag-a-1：父 tag-a、子 tag-a-1-1、自身都不在候选，兄弟 tag-a-2 保留', () => {
    const options = buildReplacementOptions(LINEAGE, 'tag-a-1');
    expect(ids(options)).toEqual(['tag-a-2', 'tag-b']);
    for (const blocked of ['tag-a', 'tag-a-1', 'tag-a-1-1']) {
      expect(options.some((tag) => tag.id === blocked)).toBe(false);
    }
  });

  it('停用根标签 tag-a：直接子标签 tag-a-1 提升为根，仍在候选；孙 tag-a-1-1 排除', () => {
    const options = buildReplacementOptions(LINEAGE, 'tag-a');
    expect(ids(options)).toEqual(['tag-a-1', 'tag-a-2', 'tag-b']);
    expect(options.some((tag) => tag.id === 'tag-a-1-1')).toBe(false);
    expect(options.some((tag) => tag.id === 'tag-a')).toBe(false);
  });

  it('merge 目标仍排除源标签自身与全部子孙，A 不能合并进 A 的子节点', () => {
    const options = buildMergeTargetOptions(LINEAGE, 'tag-a');
    expect(ids(options)).toEqual(['tag-b']);
    expect(validateTargetTag(LINEAGE, 'tag-a', 'tag-a-1').length).toBe(1);
    expect(validateTargetTag(LINEAGE, 'tag-a', 'tag-a-1-1').length).toBe(1);
  });

  it('校验器拒绝祖先/后代替代标签，文案含「自身、其祖先或后代」', () => {
    const base = { tagId: 'tag-a-1', reason: '分类调整', migrateReferences: true };
    const ancestor = validateDisableDraft(LINEAGE, { ...base, replacementTagId: 'tag-a' });
    const descendant = validateDisableDraft(LINEAGE, { ...base, replacementTagId: 'tag-a-1-1' });
    expect(ancestor[0].field).toBe('replacementTagId');
    expect(ancestor[0].message).toContain('自身、其祖先或后代');
    expect(descendant[0].message).toContain('自身、其祖先或后代');
  });

  it('根标签的直接子标签作为替代合法；没有候选时空列表且迁移校验报错', () => {
    expect(validateDisableDraft(LINEAGE, {
      tagId: 'tag-a', reason: '分类调整', replacementTagId: 'tag-a-1', migrateReferences: true,
    })).toEqual([]);
    const solo = [tagWith('tag-solo', null, 'dict-solo')];
    expect(buildReplacementOptions(solo, 'tag-solo')).toEqual([]);
    const errors = validateDisableDraft(solo, {
      tagId: 'tag-solo', reason: '分类调整', replacementTagId: null, migrateReferences: true,
    });
    expect(errors[0].field).toBe('replacementTagId');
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

describe('normalizeReason 剥离零宽字符', () => {
  it('纯零宽字符归一化后为空串', () => {
    expect(normalizeReason('\u200B\u200B')).toBe('');
    expect(normalizeReason('\u200B\u200C\u200D\uFEFF\u2060').length).toBe(0);
  });

  it('可见文字夹零宽字符：剥离后保留全部可见字符，长度为 4', () => {
    expect(normalizeReason('分类\u200B调整')).toBe('分类调整');
    expect(normalizeReason('分类\u200B调整').length).toBe(4);
  });

  it('首尾零宽字符连同空白一起被剥离', () => {
    expect(normalizeReason(' \uFEFF分类调整\u2060 ')).toBe('分类调整');
  });

  it('只处理零宽字符，不吞掉普通中文与英文数字', () => {
    expect(normalizeReason('分类 2026 v2')).toBe('分类 2026 v2');
  });
});

describe('validateDisableDraft 零宽字符与替代标签状态', () => {
  const base = { tagId: 'tag-m2', reason: '分类体系调整', replacementTagId: null, migrateReferences: false };

  it('原因只含零宽字符时仍报必填，字段为 reason', () => {
    const errors = validateDisableDraft(TAGS, { ...base, reason: '\u200B\u200B\u200D' });
    expect(errors.length).toBe(1);
    expect(errors[0].field).toBe('reason');
    expect(errors[0].message).toContain('请填写停用原因');
  });

  it('200 个可见字符夹 10 个零宽字符通过：长度按剥离后可见字符计', () => {
    const visible = '标'.repeat(DISABLE_REASON_MAX_LENGTH);
    const raw = visible.slice(0, DISABLE_REASON_MAX_LENGTH / 2) + '\u200B'.repeat(10) + visible.slice(DISABLE_REASON_MAX_LENGTH / 2);
    expect(normalizeReason(raw).length).toBe(DISABLE_REASON_MAX_LENGTH);
    expect(validateDisableDraft(TAGS, { ...base, reason: raw })).toEqual([]);
  });

  it('201 个可见字符夹零宽字符仍报超长', () => {
    const raw = '标'.repeat(DISABLE_REASON_MAX_LENGTH + 1) + '\u200B';
    const errors = validateDisableDraft(TAGS, { ...base, reason: raw });
    expect(errors.length).toBe(1);
    expect(errors[0].message).toContain('200');
  });

  it('替代标签被置为已合并状态时显式报状态错误，而不是跨字典错误', () => {
    const merged = TAGS.map((tag) => (tag.id === 'tag-m3' ? { ...tag, status: 'merged' as const } : tag));
    const errors = validateDisableDraft(merged, {
      ...base,
      migrateReferences: true,
      replacementTagId: 'tag-m3',
    });
    expect(errors.length).toBe(1);
    expect(errors[0].field).toBe('replacementTagId');
    expect(errors[0].message).toContain('已停用或已合并');
  });

  it('替代标签本来就是已停用状态时同样报状态错误', () => {
    const errors = validateDisableDraft(TAGS, {
      ...base,
      migrateReferences: true,
      replacementTagId: 'tag-m4',
    });
    expect(errors.length).toBe(1);
    expect(errors[0].message).toContain('已停用或已合并');
  });

  it('替代标签 active 但跨字典时仍是跨字典错误', () => {
    const errors = validateDisableDraft(TAGS, {
      ...base,
      migrateReferences: true,
      replacementTagId: 'tag-k2',
    });
    expect(errors.length).toBe(1);
    expect(errors[0].message).toContain('同一字典');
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
