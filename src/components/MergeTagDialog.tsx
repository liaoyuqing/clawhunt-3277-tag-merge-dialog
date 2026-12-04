import { useEffect, useMemo, useRef, useState } from 'react';
import { Button, Dialog, Select } from 'tdesign-react';
import type { FieldError, MergeResult, Tag, TagCenterClient } from '../domain/types';
import { buildMergeTargetOptions, collectSubtreeIds, errorsToMap, validateTargetTag } from '../domain/tagRules';
import { newRequestId } from '../domain/requestId';
import { ReferenceCountPanel } from './ReferenceCountPanel';
import { useTagReference } from './useTagReference';
import {
  CONFIRM_MERGE_TESTID,
  MERGE_CANCEL_TESTID,
  MERGE_DIALOG_TESTID,
  MERGE_TARGET_SELECT_TESTID,
} from './dialogIds';

export interface MergeTagDialogProps {
  visible: boolean;
  sourceTagId: string | null;
  tags: Tag[];
  client: TagCenterClient;
  operatorId: string;
  onClose: () => void;
  onMerged: (result: MergeResult) => void;
}

export function MergeTagDialog(props: MergeTagDialogProps): JSX.Element {
  const { visible, sourceTagId, tags, client, operatorId, onClose, onMerged } = props;
  const [targetTagId, setTargetTagId] = useState<string | null>(null);
  const [errors, setErrors] = useState<FieldError[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const submittingRef = useRef(false);

  const source = useMemo(
    () => (sourceTagId ? tags.find((tag) => tag.id === sourceTagId) ?? null : null),
    [tags, sourceTagId],
  );

  const options = useMemo(
    () => (sourceTagId ? buildMergeTargetOptions(tags, sourceTagId) : []),
    [tags, sourceTagId],
  );

  const subtree = useMemo(
    () => (sourceTagId ? collectSubtreeIds(tags, sourceTagId) : new Set<string>()),
    [tags, sourceTagId],
  );

  const reference = useTagReference(client, visible ? sourceTagId : null, visible);
  const errorsByField = useMemo(() => errorsToMap(errors), [errors]);

  useEffect(() => {
    if (!visible) {
      setTargetTagId(null);
      setErrors([]);
      setSubmitError(null);
      setSubmitting(false);
    }
  }, [visible]);

  useEffect(() => {
    setTargetTagId(null);
    setErrors([]);
    setSubmitError(null);
  }, [sourceTagId]);

  const referenceReady = reference.status === 'loaded';
  const disabledReason = !referenceReady
    ? reference.status === 'error'
      ? '引用数量加载失败，无法确认'
      : '引用数量加载中，暂不可确认'
    : submitting
      ? '正在提交'
      : targetTagId
        ? null
        : '请先选择目标标签';

  const confirmDisabled = !referenceReady || submitting || !targetTagId;

  const handleConfirm = async (): Promise<void> => {
    if (submitting || submittingRef.current) return;
    if (confirmDisabled || !sourceTagId || !targetTagId) return;
    const nextErrors = validateTargetTag(tags, sourceTagId, targetTagId);
    if (nextErrors.length > 0) {
      setErrors(nextErrors);
      return;
    }
    setErrors([]);
    submittingRef.current = true;
    setSubmitting(true);
    setSubmitError(null);
    const requestId = newRequestId();
    try {
      const result = await client.mergeTags({
        sourceTagId,
        targetTagId,
        migrateReferences: true,
        operatorId,
        requestId,
      });
      setSubmitting(false);
      onMerged(result);
    } catch (error: unknown) {
      setSubmitting(false);
      setSubmitError(error instanceof Error ? error.message : String(error));
    } finally {
      submittingRef.current = false;
    }
  };

  const selectOptions = options.map((tag) => ({ label: tag.name, value: tag.id }));

  return (
    <div data-testid={MERGE_DIALOG_TESTID} data-dialog-visible={visible ? 'true' : 'false'}>
      <Dialog
        visible={visible}
        header="合并标签"
        width={620}
        attach="body"
        destroyOnClose
        onClose={onClose}
        footer={
          <div className="dialog-footer">
            <Button
              tag="button"
              variant="outline"
              data-testid={MERGE_CANCEL_TESTID}
              onClick={onClose}
              disabled={submitting}
            >
              取消
            </Button>
            <Button
              tag="button"
              theme="primary"
              data-testid={CONFIRM_MERGE_TESTID}
              disabled={confirmDisabled}
              loading={submitting}
              onClick={() => {
                void handleConfirm();
              }}
            >
              确认合并
            </Button>
          </div>
        }
      >
        <div className="dialog-body">
          <p className="dialog-note" data-testid="merge-source-line">
            来源标签：
            <strong data-testid="merge-source-name">{source?.name ?? '未选择'}</strong>
            {source ? (
              <>
                <span className="dialog-sep">·</span>
                所属字典：
                <span data-testid="merge-source-dict">{source.dictId}</span>
                <span className="dialog-sep">·</span>
                合并后来源标签及其下级共
                <strong data-testid="merge-affected-tag-count">{subtree.size}</strong>
                个标签停止使用
              </>
            ) : null}
          </p>

          <label className="dialog-field" htmlFor="merge-target">
            <span className="dialog-field__label">
              目标标签
              <span className="dialog-field__required" aria-hidden="true">
                *
              </span>
            </span>
          </label>
          <div
            className="dialog-field__control"
            data-testid={MERGE_TARGET_SELECT_TESTID}
            data-target-candidate-ids={options.map((tag) => tag.id).join(',')}
            data-target-candidate-count={options.length}
          >
            <Select
              value={targetTagId ?? undefined}
              options={selectOptions}
              placeholder="请选择同字典下的目标标签"
              popupProps={{ attach: 'body', zIndex: 5000 }}
              disabled={!referenceReady && reference.status === 'error'}
              onChange={(value) => {
                setTargetTagId(typeof value === 'string' && value.length > 0 ? value : null);
                setErrors([]);
              }}
            />
          </div>
          {options.length === 0 ? (
            <p className="dialog-hint" data-testid="merge-empty-options">
              当前字典下没有可作为合并目标的标签
            </p>
          ) : (
            <p className="dialog-hint" data-testid="merge-option-scope">
              仅可列举同一字典内的 {options.length} 个可用标签，跨字典标签不会出现在此列表
            </p>
          )}
          {errorsByField.targetTagId ? (
            <p className="dialog-error" data-testid="merge-target-error" role="alert">
              {errorsByField.targetTagId}
            </p>
          ) : null}

          <div className="dialog-section">
            <h4 className="dialog-section__title">引用迁移预览</h4>
            <ReferenceCountPanel
              status={reference.status}
              summary={reference.summary}
              errorMessage={reference.errorMessage}
              emptyHint="当前标签没有业务对象引用，合并后仅归档标签本身。"
            />
            {reference.status === 'error' ? (
              <button type="button" className="dialog-link" data-testid="merge-reference-retry" onClick={reference.reload}>
                重新加载引用数量
              </button>
            ) : null}
          </div>

          {submitError ? (
            <p className="dialog-error" data-testid="merge-submit-error" role="alert">
              {submitError}
            </p>
          ) : null}
          <p className="dialog-hint" data-testid="merge-confirm-hint">
            {disabledReason ?? '确认后将把全部引用迁移到目标标签'}
          </p>
        </div>
      </Dialog>
    </div>
  );
}
