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
  /** 后端软删除时间；停用/合并只置该字段，不物理删除记录。 */
  deletedAt: string | null;
  orgId: string;
  siteId: string;
  createdAt: string;
}

export interface AuditSnapshot {
  status: TagStatus;
  mergedIntoId: string | null;
  deletedAt: string | null;
}

/** 真实后端在写 deleted_at 的同一事务里落审计；前端只提交 operatorId。 */
export interface TagAuditEntry {
  action: 'merge' | 'disable';
  operatorId: string;
  tagId: string;
  before: AuditSnapshot;
  after: AuditSnapshot;
  at: string;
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
  /** 幂等键：同一次确认的重复提交必须返回 409 duplicate_request。 */
  requestId: string;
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
  /** 幂等键：同一次确认的重复提交必须返回 409 duplicate_request。 */
  requestId: string;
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
