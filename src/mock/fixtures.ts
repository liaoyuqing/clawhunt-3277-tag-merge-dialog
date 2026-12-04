import type { ObjectTypeCode, ReferenceBucket, Tag, TagDictionary } from '../domain/types';
import { OBJECT_TYPE_LABELS } from '../domain/types';

const ORG_ID = '11111111-1111-4111-8111-111111111111';
const SITE_ID = '22222222-2222-4222-8222-222222222222';

export const DICTIONARIES: TagDictionary[] = [
  { id: 'dict-member', code: 'member_profile', name: '会员画像字典', orgId: ORG_ID, siteId: SITE_ID },
  { id: 'dict-deal', code: 'deal_pipeline', name: '商机跟进字典', orgId: ORG_ID, siteId: SITE_ID },
  { id: 'dict-knowledge', code: 'knowledge_ops', name: '内容运营字典', orgId: ORG_ID, siteId: SITE_ID },
];

function tag(
  id: string,
  dictId: string,
  name: string,
  parentId: string | null,
  status: Tag['status'] = 'active',
  mergedIntoId: string | null = null,
  deletedAt: string | null = null,
): Tag {
  return {
    id,
    dictId,
    name,
    parentId,
    status,
    mergedIntoId,
    deletedAt,
    orgId: ORG_ID,
    siteId: SITE_ID,
    createdAt: '2026-09-01T08:00:00Z',
  };
}

export const TAGS: Tag[] = [
  tag('tag-m1', 'dict-member', '高意向会员', null),
  tag('tag-m1-1', 'dict-member', '30 天内到访', 'tag-m1'),
  tag('tag-m1-2', 'dict-member', '到访未成交', 'tag-m1'),
  tag('tag-m2', 'dict-member', '沉睡会员', null),
  tag('tag-m3', 'dict-member', '企业会员', null),
  tag('tag-m4', 'dict-member', '旧版渠道标签', null, 'disabled', null, '2026-10-01T10:00:00Z'),
  tag('tag-m5', 'dict-member', '已并入企业会员', null, 'merged', 'tag-m3', '2026-09-20T10:00:00Z'),
  tag('tag-d1', 'dict-deal', '商机阶段', null),
  tag('tag-d1-1', 'dict-deal', '初次接洽', 'tag-d1'),
  tag('tag-d1-2', 'dict-deal', '方案报价', 'tag-d1'),
  tag('tag-d2', 'dict-deal', '流失风险', null),
  tag('tag-k1', 'dict-knowledge', '制度文档', null),
  tag('tag-k2', 'dict-knowledge', '案例库', null),
];

const REFERENCE_TOTALS: Record<string, Record<ObjectTypeCode, number>> = {
  'tag-m1': { member: 96, opportunity: 14, article: 6, work_order: 9, campaign: 3 },
  'tag-m1-1': { member: 58, opportunity: 4, article: 0, work_order: 2, campaign: 1 },
  'tag-m1-2': { member: 38, opportunity: 10, article: 6, work_order: 7, campaign: 2 },
  'tag-m2': { member: 31, opportunity: 6, article: 2, work_order: 2, campaign: 0 },
  'tag-m3': { member: 12, opportunity: 3, article: 0, work_order: 2, campaign: 0 },
  'tag-m4': { member: 0, opportunity: 0, article: 0, work_order: 0, campaign: 0 },
  'tag-d1': { member: 5, opportunity: 41, article: 9, work_order: 6, campaign: 2 },
  'tag-d2': { member: 2, opportunity: 18, article: 0, work_order: 1, campaign: 0 },
  'tag-k1': { member: 1, opportunity: 0, article: 22, work_order: 3, campaign: 0 },
  'tag-k2': { member: 0, opportunity: 2, article: 15, work_order: 0, campaign: 1 },
};

export function referenceBuckets(tagId: string): ReferenceBucket[] {
  const totals = REFERENCE_TOTALS[tagId];
  if (!totals) return [];
  return (Object.keys(OBJECT_TYPE_LABELS) as ObjectTypeCode[])
    .map((objectType) => ({
      objectType,
      objectTypeLabel: OBJECT_TYPE_LABELS[objectType],
      count: totals[objectType],
    }))
    .filter((bucket) => bucket.count > 0);
}

export function referenceTotal(tagId: string): number {
  return referenceBuckets(tagId).reduce((sum, bucket) => sum + bucket.count, 0);
}
