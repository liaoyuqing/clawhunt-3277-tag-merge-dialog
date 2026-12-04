import { useEffect, useMemo, useState } from 'react';
import { Button, Checkbox, Dialog, Select, Textarea } from 'tdesign-react';
import type { DisableResult, FieldError, Tag, TagCenterClient } from '../domain/types';
import {
  DISABLE_REASON_MAX_LENGTH,
  buildReplacementOptions,
  errorsToMap,
  normalizeReason,
  validateDisableDraft,
} from '../domain/tagRules';
import { ReferenceCountPanel } from './ReferenceCountPanel';
import { useTagReference } from './useTagReference';
import {
  CONFIRM_DISABLE_TESTID,
  DISABLE_CANCEL_TESTID,
  DISABLE_DIALOG_TESTID,
  DISABLE_MIGRATE_TESTID,
  DISABLE_REASON_TESTID,
  DISABLE_REPLACEMENT_TESTID,
} from './dialogIds';

export interface DisableTagDialogProps {
  visible: boolean;
  tagId: string | null;
  tags: Tag[];
  client: TagCenterClient;
  operatorId: string;
  /** 仅测试用：默认 8 秒，见 useTagReference。 */
  referenceTimeoutMs?: number;
  onClose: () => void;
  onDisabled: (result: DisableResult) => void;
}

export function DisableTagDialog(props: DisableTagDialogProps): JSX.Element {
  const { visible, tagId, tags, client, operatorId, referenceTimeoutMs, onClose, onDisabled } = props;
  const [reason, setReason] = useState('');
  const [replacementTagId, setReplacementTagId] = useState<string | null>(null);
  const [migrateReferences, setMigrateReferences] = useState(false);
  const [errors, setErrors] = useState<FieldError[]>([]);
  const [touched, setTouched] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  // 引用超时/失败后，用户显式选择「不迁移引用」才允许提交；请求体固定 migrateReferences=false。
  const [forceWithoutReference, setForceWithoutReference] = useState(false);

  const source = useMemo(
    () => (tagId ? tags.find((tag) => tag.id === tagId) ?? null : null),
    [tags, tagId],
  );
  const replacementOptions = useMemo(
    () => (tagId ? buildReplacementOptions(tags, tagId) : []),
    [tags, tagId],
  );
  const reference = useTagReference(client, visible ? tagId : null, visible, referenceTimeoutMs);
  const errorsByField = useMemo(() => errorsToMap(errors), [errors]);

  useEffect(() => {
    if (!visible) {
      setReason('');
      setReplacementTagId(null);
      setMigrateReferences(false);
      setErrors([]);
      setTouched(false);
      setSubmitting(false);
      setSubmitError(null);
      setForceWithoutReference(false);
    }
  }, [visible]);

  useEffect(() => {
    setReason('');
    setReplacementTagId(null);
    setMigrateReferences(false);
    setErrors([]);
    setTouched(false);
    setSubmitError(null);
    setForceWithoutReference(false);
  }, [tagId]);

  useEffect(() => {
    if (reference.status === 'loaded') setForceWithoutReference(false);
  }, [reference.status]);

  const reasonTrimmed = normalizeReason(reason);
  const referenceReady = reference.status === 'loaded';
  const referenceFailed = reference.status === 'error';
  const reasonLength = reasonTrimmed.length;
  const reasonOverLimit = reasonLength > DISABLE_REASON_MAX_LENGTH;
  const reasonError = reasonOverLimit
    ? errorsByField.reason ?? `停用原因不能超过 ${DISABLE_REASON_MAX_LENGTH} 个字符`
    : touched && reasonTrimmed.length === 0
      ? errorsByField.reason ?? '请填写停用原因'
      : errorsByField.reason;

  const effectiveMigrate = forceWithoutReference ? false : migrateReferences;
  const confirmDisabled = (!referenceReady && !forceWithoutReference) || submitting;

  const handleMigrateChange = (checked: boolean): void => {
    setMigrateReferences(checked);
    setErrors([]);
    if (!checked) setReplacementTagId(null);
  };

  const handleForceWithoutReference = (): void => {
    setForceWithoutReference(true);
    setMigrateReferences(false);
    setReplacementTagId(null);
    setErrors([]);
  };

  const handleConfirm = async (): Promise<void> => {
    if (confirmDisabled) return;
    const draft = {
      tagId: tagId ?? '',
      reason,
      replacementTagId,
      migrateReferences: effectiveMigrate,
    };
    const nextErrors = validateDisableDraft(tags, draft);
    setTouched(true);
    if (nextErrors.length > 0) {
      setErrors(nextErrors);
      return;
    }
    setErrors([]);
    setSubmitting(true);
    setSubmitError(null);
    try {
      const result = await client.disableTag({
        tagId: draft.tagId,
        reason: normalizeReason(draft.reason),
        replacementTagId: draft.replacementTagId,
        migrateReferences: effectiveMigrate,
        operatorId,
      });
      setSubmitting(false);
      onDisabled(result);
    } catch (error: unknown) {
      setSubmitting(false);
      setSubmitError(error instanceof Error ? error.message : String(error));
    }
  };

  const replacementSelectOptions = replacementOptions.map((tag) => ({ label: tag.name, value: tag.id }));

  return (
    <div data-testid={DISABLE_DIALOG_TESTID} data-dialog-visible={visible ? 'true' : 'false'}>
      <Dialog
        visible={visible}
        header="停用标签"
        width={620}
        attach="body"
        destroyOnClose
        onClose={onClose}
        footer={
          <div className="dialog-footer">
            <Button
              tag="button"
              variant="outline"
              data-testid={DISABLE_CANCEL_TESTID}
              onClick={onClose}
              disabled={submitting}
            >
              取消
            </Button>
            <Button
              tag="button"
              theme="danger"
              data-testid={CONFIRM_DISABLE_TESTID}
              disabled={confirmDisabled}
              loading={submitting}
              onClick={() => {
                void handleConfirm();
              }}
            >
              确认停用
            </Button>
          </div>
        }
      >
        <div className="dialog-body">
          <p className="dialog-note" data-testid="disable-source-line">
            来源标签：
            <strong data-testid="disable-source-name">{source?.name ?? '未选择'}</strong>
            {source ? (
              <>
                <span className="dialog-sep">·</span>
                所属字典：
                <span data-testid="disable-source-dict">{source.dictId}</span>
              </>
            ) : null}
          </p>

          <div className="dialog-section">
            <h4 className="dialog-section__title">引用数量</h4>
            <ReferenceCountPanel
              status={reference.status}
              summary={reference.summary}
              errorMessage={reference.errorMessage}
              emptyHint="当前标签没有业务对象引用，停用不会影响任何业务数据。"
            />
            {reference.status === 'error' ? (
              <div className="dialog-actions">
                <button
                  type="button"
                  className="dialog-link"
                  data-testid="disable-reference-retry"
                  onClick={reference.reload}
                >
                  重新加载引用数量
                </button>
                {!forceWithoutReference ? (
                  <button
                    type="button"
                    className="dialog-link dialog-link--danger"
                    data-testid="disable-force-confirm"
                    disabled={submitting}
                    onClick={handleForceWithoutReference}
                  >
                    仍要停用（不迁移引用）
                  </button>
                ) : null}
              </div>
            ) : null}
          </div>

          <div className="dialog-section">
            <Checkbox
              data-testid={DISABLE_MIGRATE_TESTID}
              checked={migrateReferences}
              disabled={referenceFailed}
              onChange={(checked) => handleMigrateChange(Boolean(checked))}
            >
              同时迁移引用
            </Checkbox>
            {migrateReferences ? (
              <div className="dialog-field dialog-field--nested">
                <span className="dialog-field__label">
                  替代标签
                  <span className="dialog-field__required" aria-hidden="true">
                    *
                  </span>
                </span>
                <div
                  className="dialog-field__control"
                  data-testid={DISABLE_REPLACEMENT_TESTID}
                  data-replacement-candidate-ids={replacementOptions.map((tag) => tag.id).join(',')}
                >
                  <Select
                    value={replacementTagId ?? undefined}
                    options={replacementSelectOptions}
                    placeholder="请选择同字典下的替代标签"
                    popupProps={{ attach: 'body', zIndex: 5000 }}
                    onChange={(value) => {
                      setReplacementTagId(typeof value === 'string' && value.length > 0 ? value : null);
                      setErrors([]);
                    }}
                  />
                </div>
                {errorsByField.replacementTagId ? (
                  <p className="dialog-error" data-testid="disable-replacement-error" role="alert">
                    {errorsByField.replacementTagId}
                  </p>
                ) : null}
              </div>
            ) : null}
          </div>

          <div className="dialog-field">
            <label className="dialog-field__label" htmlFor="disable-reason">
              停用原因
              <span className="dialog-field__required" aria-hidden="true">
                *
              </span>
            </label>
            <div data-testid={DISABLE_REASON_TESTID}>
              <Textarea
                id="disable-reason"
                value={reason}
                autosize={{ minRows: 3, maxRows: 5 }}
                placeholder="请填写停用原因，例如：该标签已并入新分类体系"
                aria-invalid={reasonError ? 'true' : 'false'}
                onChange={(value) => {
                  setReason(value === undefined ? '' : String(value));
                  if (reasonError) setErrors([]);
                }}
                onBlur={() => {
                  setTouched(true);
                }}
              />
              <p
                className={reasonOverLimit ? 'dialog-error' : 'dialog-hint'}
                data-testid="disable-reason-counter"
                data-over-limit={reasonOverLimit ? 'true' : 'false'}
              >
                {reasonLength}/{DISABLE_REASON_MAX_LENGTH}
              </p>
            </div>
            {reasonError ? (
              <p className="dialog-error" data-testid="disable-reason-error" role="alert">
                {reasonError}
              </p>
            ) : (
              <p className="dialog-hint" data-testid="disable-reason-hint">
                停用原因必填，提交后写入标签操作审计日志
              </p>
            )}
          </div>

          {submitError ? (
            <p className="dialog-error" data-testid="disable-submit-error" role="alert">
              {submitError}
            </p>
          ) : null}
          <p className="dialog-hint" data-testid="disable-confirm-hint">
            {!referenceReady
              ? referenceFailed
                ? forceWithoutReference
                  ? '引用数量未加载，已选择不迁移引用，请再次点击确认停用'
                  : '引用数量加载失败或超时，请重试，或选择不迁移引用后停用'
                : '引用数量加载中，暂不可确认'
              : submitting
                ? '正在提交'
                : '确认后标签立即停用，不可再被业务对象选用'}
          </p>
        </div>
      </Dialog>
    </div>
  );
}
