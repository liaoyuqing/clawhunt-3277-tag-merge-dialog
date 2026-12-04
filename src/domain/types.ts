export type ObjectTypeCode =
  | 'member'
  | 'opportunity'
  | 'article'
  | 'work_order'
  | 'campaign';

export const OBJECT_TYPE_LABELS: Record<ObjectTypeCode, string> = {
  member: '会员档案',
  opportunity: '商机记录',
  article: '知识库文档',
  work_order: '工单',
  campaign: '活动报名',
};

export interface TagDictionary {
  id: string;
  code: string;
  name: string;
  orgId: string;
  siteId: string;
}

export type TagStatus = 'active' | 'disabled' | 'merged';

export interface Tag {
  id: string;
  dictId: string;
  name: string;
  parentId: string | null;
  status: TagStatus;
  mergedIntoId: string | null;
  orgId: string;
  siteId: string;
  createdAt: string;
}

export interface ReferenceBucket {
  objectType: ObjectTypeCode;
  objectTypeLabel: string;
  count: number;
}

export interface ReferenceSummary {
  tagId: string;
  total: number;
  buckets: ReferenceBucket[];
  loadedAt: string;
}

export interface MergeInput {
  sourceTagId: string;
  targetTagId: string;
  migrateReferences: true;
  operatorId: string;
}

export interface MergeResult {
  sourceTagId: string;
  targetTagId: string;
  migratedReferences: number;
  affectedTypes: number;
}

export interface DisableInput {
  tagId: string;
  reason: string;
  replacementTagId: string | null;
  migrateReferences: boolean;
  operatorId: string;
}

export interface DisableResult {
  tagId: string;
  status: 'disabled';
  migratedReferences: number;
  replacementTagId: string | null;
}

export type FieldName = 'targetTagId' | 'reason' | 'replacementTagId';

export interface FieldError {
  field: FieldName;
  message: string;
}

export interface TagCenterClient {
  listDictionaries(): Promise<TagDictionary[]>;
  listTags(): Promise<Tag[]>;
  getReferenceSummary(tagId: string): Promise<ReferenceSummary>;
  mergeTags(input: MergeInput): Promise<MergeResult>;
  disableTag(input: DisableInput): Promise<DisableResult>;
}
