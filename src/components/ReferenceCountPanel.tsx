import type { ReferenceSummary } from '../domain/types';

export interface ReferenceCountPanelProps {
  status: 'idle' | 'loading' | 'loaded' | 'error';
  summary: ReferenceSummary | null;
  errorMessage?: string | null;
  emptyHint?: string;
}

export function ReferenceCountPanel(props: ReferenceCountPanelProps): JSX.Element {
  const { status, summary, errorMessage, emptyHint } = props;

  if (status === 'loading' || status === 'idle') {
    return (
      <div className="ref-panel ref-panel--loading" data-testid="reference-panel" data-state="loading">
        <span className="ref-panel__spinner" aria-hidden="true" />
        <span>正在统计引用数量…</span>
      </div>
    );
  }

  if (status === 'error') {
    return (
      <div className="ref-panel ref-panel--error" data-testid="reference-panel" data-state="error" role="alert">
        <span>引用数量加载失败，请关闭窗口后重试。</span>
        {errorMessage ? <span className="ref-panel__detail">{errorMessage}</span> : null}
      </div>
    );
  }

  const total = summary?.total ?? 0;
  const buckets = summary?.buckets ?? [];

  if (total === 0) {
    return (
      <div className="ref-panel" data-testid="reference-panel" data-state="empty">
        <div className="ref-panel__headline">
          <span className="ref-panel__total" data-testid="reference-total">
            0
          </span>
          <span className="ref-panel__unit">条引用</span>
          <span className="ref-panel__divider">·</span>
          <span className="ref-panel__types" data-testid="reference-type-count">
            0
          </span>
          <span className="ref-panel__unit">类受影响对象</span>
        </div>
        <ul className="ref-panel__buckets" data-testid="reference-buckets" />
        <span className="ref-panel__hint">{emptyHint ?? '当前标签没有业务对象引用，可直接执行。'}</span>
      </div>
    );
  }

  return (
    <div className="ref-panel" data-testid="reference-panel" data-state="loaded">
      <div className="ref-panel__headline">
        <span className="ref-panel__total" data-testid="reference-total">
          {total}
        </span>
        <span className="ref-panel__unit">条引用</span>
        <span className="ref-panel__divider">·</span>
        <span className="ref-panel__types" data-testid="reference-type-count">
          {buckets.length}
        </span>
        <span className="ref-panel__unit">类受影响对象</span>
      </div>
      <ul className="ref-panel__buckets" data-testid="reference-buckets">
        {buckets.map((bucket) => (
          <li className="ref-panel__bucket" key={bucket.objectType} data-object-type={bucket.objectType}>
            <span className="ref-panel__bucket-label">{bucket.objectTypeLabel}</span>
            <span className="ref-panel__bucket-count" data-count={bucket.count}>
              {bucket.count}
            </span>
            <span className="ref-panel__bucket-unit">条</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
