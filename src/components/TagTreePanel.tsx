import { useEffect, useMemo, useRef } from 'react';
import { Tag } from 'tdesign-react';
import type { Tag as TagModel } from '../domain/types';

export interface TagTreePanelProps {
  dictionaries: { id: string; name: string }[];
  tags: TagModel[];
  locatedTagId: string | null;
  selectedTagId: string | null;
  onMerge: (tagId: string) => void;
  onDisable: (tagId: string) => void;
}

interface TreeNode {
  tag: TagModel;
  children: TreeNode[];
}

function buildForest(tags: TagModel[]): Map<string, TreeNode[]> {
  const byDict = new Map<string, TreeNode[]>();
  const nodes = new Map<string, TreeNode>();
  for (const tag of tags) {
    nodes.set(tag.id, { tag, children: [] });
  }
  for (const tag of tags) {
    const node = nodes.get(tag.id) as TreeNode;
    const bucket = byDict.get(tag.dictId);
    if (tag.parentId && nodes.has(tag.parentId)) {
      (nodes.get(tag.parentId) as TreeNode).children.push(node);
      continue;
    }
    if (bucket) bucket.push(node);
    else byDict.set(tag.dictId, [node]);
  }
  return byDict;
}

function ancestorsOf(tags: TagModel[], tagId: string): string[] {
  const byId = new Map(tags.map((tag) => [tag.id, tag]));
  const chain: string[] = [];
  let current = byId.get(tagId)?.parentId ?? null;
  const guard = new Set<string>();
  while (current && !guard.has(current)) {
    guard.add(current);
    chain.push(current);
    current = byId.get(current)?.parentId ?? null;
  }
  return chain;
}

export function TagTreePanel(props: TagTreePanelProps): JSX.Element {
  const { dictionaries, tags, locatedTagId, selectedTagId, onMerge, onDisable } = props;
  const forest = useMemo(() => buildForest(tags), [tags]);
  const locatedRef = useRef<HTMLLIElement | null>(null);
  const expanded = useMemo(() => {
    const set = new Set<string>();
    if (locatedTagId) {
      for (const id of ancestorsOf(tags, locatedTagId)) set.add(id);
      set.add(locatedTagId);
    }
    return set;
  }, [locatedTagId, tags]);

  useEffect(() => {
    if (!locatedTagId) return;
    const node = locatedRef.current;
    if (node && typeof node.scrollIntoView === 'function') {
      node.scrollIntoView({ block: 'center' });
    }
  }, [locatedTagId]);

  const renderNode = (node: TreeNode, depth: number): JSX.Element => {
    const { tag } = node;
    const isLocated = tag.id === locatedTagId;
    const isSelected = tag.id === selectedTagId;
    const mergedNote =
      tag.status === 'merged' && tag.mergedIntoId
        ? `已合并至 ${tags.find((item) => item.id === tag.mergedIntoId)?.name ?? tag.mergedIntoId}`
        : null;
    const statusText =
      tag.status === 'disabled' ? '已停用' : tag.status === 'merged' ? '已合并' : '使用中';

    return (
      <li
        key={tag.id}
        ref={isLocated ? locatedRef : undefined}
        className={`tag-tree__node${isLocated ? ' tag-tree__node--located' : ''}${isSelected ? ' tag-tree__node--selected' : ''}`}
        data-tag-id={tag.id}
        data-dict-id={tag.dictId}
        data-tag-status={tag.status}
        data-located={isLocated ? 'true' : 'false'}
        data-depth={depth}
      >
        <div className="tag-tree__row">
          <span className="tag-tree__name">{tag.name}</span>
          {tag.status === 'active' ? null : (
            <Tag
              className="tag-tree__badge"
              size="small"
              variant="light"
              theme={tag.status === 'disabled' ? 'default' : 'warning'}
            >
              {statusText}
            </Tag>
          )}
          {mergedNote ? <span className="tag-tree__note">{mergedNote}</span> : null}
          {tag.status === 'active' ? (
            <span className="tag-tree__actions">
              <button
                type="button"
                className="tag-tree__action"
                data-action="merge"
                data-tag-id={tag.id}
                onClick={() => onMerge(tag.id)}
              >
                合并
              </button>
              <button
                type="button"
                className="tag-tree__action"
                data-action="disable"
                data-tag-id={tag.id}
                onClick={() => onDisable(tag.id)}
              >
                停用
              </button>
            </span>
          ) : null}
        </div>
        {node.children.length > 0 && expanded.has(tag.id) ? (
          <ul className="tag-tree__children">
            {node.children.map((child) => renderNode(child, depth + 1))}
          </ul>
        ) : null}
      </li>
    );
  };

  return (
    <section className="tag-tree" data-testid="tag-tree">
      {dictionaries.map((dict) => {
        const roots = forest.get(dict.id) ?? [];
        return (
          <div className="tag-tree__dict" key={dict.id} data-dict-id={dict.id}>
            <h3 className="tag-tree__dict-name">{dict.name}</h3>
            {roots.length === 0 ? (
              <p className="tag-tree__empty">该字典暂无标签</p>
            ) : (
              <ul className="tag-tree__roots">{roots.map((node) => renderNode(node, 0))}</ul>
            )}
          </div>
        );
      })}
    </section>
  );
}
