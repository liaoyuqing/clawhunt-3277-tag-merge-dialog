import type { FieldError, Tag } from './types';

export const INVISIBLE_CHARS_PATTERN = /[\u200B\u200C\u200D\uFEFF\u2060]/g;

export function normalizeReason(raw: string): string {
  return raw.replace(INVISIBLE_CHARS_PATTERN, '').trim();
}

export function collectSubtreeIds(tags: Tag[], rootId: string): Set<string> {
  const childrenOf = new Map<string, string[]>();
  for (const tag of tags) {
    if (!tag.parentId) continue;
    const bucket = childrenOf.get(tag.parentId);
    if (bucket) bucket.push(tag.id);
    else childrenOf.set(tag.parentId, [tag.id]);
  }
  const out = new Set<string>([rootId]);
  const queue: string[] = [rootId];
  while (queue.length > 0) {
    const current = queue.shift() as string;
    for (const child of childrenOf.get(current) ?? []) {
      if (out.has(child)) continue;
      out.add(child);
      queue.push(child);
    }
  }
  return out;
}

export function buildMergeTargetOptions(tags: Tag[], sourceId: string): Tag[] {
  const source = tags.find((tag) => tag.id === sourceId);
  if (!source) return [];
  const blocked = collectSubtreeIds(tags, source.id);
  return tags.filter(
    (tag) =>
      tag.dictId === source.dictId &&
      tag.status === 'active' &&
      !blocked.has(tag.id),
  );
}

export function buildReplacementOptions(tags: Tag[], sourceId: string): Tag[] {
  return buildMergeTargetOptions(tags, sourceId);
}

export function validateTargetTag(
  tags: Tag[],
  sourceId: string,
  targetTagId: string | null,
): FieldError[] {
  if (!targetTagId) {
    return [{ field: 'targetTagId', message: '请选择要合并到的目标标签' }];
  }
  const allowed = buildMergeTargetOptions(tags, sourceId);
  if (!allowed.some((tag) => tag.id === targetTagId)) {
    return [
      {
        field: 'targetTagId',
        message: '目标标签必须与来源标签属于同一字典，且不能是来源标签自身的下级',
      },
    ];
  }
  return [];
}

export const DISABLE_REASON_MAX_LENGTH = 200;

export function validateDisableDraft(
  tags: Tag[],
  draft: { tagId: string; reason: string; replacementTagId: string | null; migrateReferences: boolean },
): FieldError[] {
  const errors: FieldError[] = [];
  const reason = normalizeReason(draft.reason);
  if (reason.length === 0) {
    errors.push({ field: 'reason', message: '请填写停用原因' });
  } else if (reason.length > DISABLE_REASON_MAX_LENGTH) {
    errors.push({
      field: 'reason',
      message: `停用原因不能超过 ${DISABLE_REASON_MAX_LENGTH} 个字符`,
    });
  }

  const options = buildReplacementOptions(tags, draft.tagId);
  if (draft.migrateReferences && !draft.replacementTagId) {
    errors.push({ field: 'replacementTagId', message: '勾选同时迁移引用后必须选择替代标签' });
  }
  const replacement = draft.replacementTagId
    ? tags.find((tag) => tag.id === draft.replacementTagId) ?? null
    : null;
  if (replacement && replacement.status !== 'active') {
    errors.push({
      field: 'replacementTagId',
      message: '替代标签不能是已停用或已合并的标签',
    });
  } else if (
    draft.replacementTagId &&
    !options.some((tag) => tag.id === draft.replacementTagId)
  ) {
    errors.push({
      field: 'replacementTagId',
      message: '替代标签必须与当前标签属于同一字典',
    });
  }
  return errors;
}

export function errorsToMap(errors: FieldError[]): Partial<Record<string, string>> {
  const map: Partial<Record<string, string>> = {};
  for (const error of errors) {
    if (!map[error.field]) map[error.field] = error.message;
  }
  return map;
}
