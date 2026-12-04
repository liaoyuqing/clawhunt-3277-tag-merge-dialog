import React from 'react';
import ReactDOM from 'react-dom/client';
import 'tdesign-react/es/style/index.css';
import './styles.css';
import { TagCenterPage } from './pages/TagCenterPage';
import { createMockTagCenterClient, defaultOperatorId } from './mock/client';

function readNumber(name: string, fallback: number): number {
  const raw = new URLSearchParams(window.location.search).get(name);
  if (!raw) return fallback;
  const parsed = Number.parseInt(raw, 10);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : fallback;
}

const params = new URLSearchParams(window.location.search);
const scenario = params.get('scenario');
const scenarioTag = params.get('tag');

const initialDialog =
  scenario === 'merge' && scenarioTag
    ? ({ kind: 'merge', tagId: scenarioTag } as const)
    : scenario === 'disable' && scenarioTag
      ? ({ kind: 'disable', tagId: scenarioTag } as const)
      : null;

const client = createMockTagCenterClient({
  referenceLatencyMs: readNumber('refDelay', 600),
  writeLatencyMs: readNumber('writeDelay', 400),
});

const root = document.getElementById('root');
if (!root) throw new Error('缺少 #root 挂载节点');

ReactDOM.createRoot(root).render(
  <React.StrictMode>
    <TagCenterPage client={client} operatorId={defaultOperatorId} initialDialog={initialDialog} />
  </React.StrictMode>,
);
