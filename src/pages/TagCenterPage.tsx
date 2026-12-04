import { useCallback, useEffect, useMemo, useState } from 'react';
import { MessagePlugin } from 'tdesign-react';
import type { DisableResult, MergeResult, Tag, TagCenterClient, TagDictionary } from '../domain/types';
import { MergeTagDialog } from '../components/MergeTagDialog';
import { DisableTagDialog } from '../components/DisableTagDialog';
import { TagTreePanel } from '../components/TagTreePanel';

export interface TagCenterPageProps {
  client: TagCenterClient;
  operatorId: string;
  initialDialog?: DialogState | null;
}

type DialogKind = 'merge' | 'disable';

interface DialogState {
  kind: DialogKind;
  tagId: string;
}

export function TagCenterPage(props: TagCenterPageProps): JSX.Element {
  const { client, operatorId, initialDialog } = props;
  const [dictionaries, setDictionaries] = useState<TagDictionary[]>([]);
  const [tags, setTags] = useState<Tag[]>([]);
  const [dialog, setDialog] = useState<DialogState | null>(null);
  const [locatedTagId, setLocatedTagId] = useState<string | null>(null);
  const [selectedTagId, setSelectedTagId] = useState<string | null>(null);
  const [opening, setOpening] = useState(false);

  const reloadTags = useCallback(async (): Promise<void> => {
    const list = await client.listTags();
    setTags(list);
  }, [client]);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const [dicts, list] = await Promise.all([client.listDictionaries(), client.listTags()]);
      if (cancelled) return;
      setDictionaries(dicts);
      setTags(list);
      if (initialDialog) {
        setSelectedTagId(initialDialog.tagId);
        setDialog(initialDialog);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [client, initialDialog]);

  const openDialog = useCallback(
    (kind: DialogKind, tagId: string) => {
      setOpening(true);
      setSelectedTagId(tagId);
      setDialog({ kind, tagId });
      setOpening(false);
    },
    [],
  );

  const closeDialog = useCallback(() => {
    setDialog(null);
  }, []);

  const handleMerged = useCallback(
    async (result: MergeResult) => {
      setDialog(null);
      await reloadTags();
      setLocatedTagId(result.targetTagId);
      setSelectedTagId(result.targetTagId);
      void MessagePlugin.success(
        `已合并：迁移引用 ${result.migratedReferences} 条，涉及 ${result.affectedTypes} 类对象`,
      );
    },
    [reloadTags],
  );

  const handleDisabled = useCallback(
    async (result: DisableResult) => {
      setDialog(null);
      await reloadTags();
      const anchor = result.replacementTagId ?? result.tagId;
      setLocatedTagId(anchor);
      setSelectedTagId(anchor);
      void MessagePlugin.success(
        result.migratedReferences > 0
          ? `已停用并迁移 ${result.migratedReferences} 条引用`
          : '标签已停用',
      );
    },
    [reloadTags],
  );

  const locatedName = useMemo(
    () => tags.find((tag) => tag.id === locatedTagId)?.name ?? null,
    [tags, locatedTagId],
  );

  return (
    <main className="page" data-testid="tag-center-page">
      <header className="page__header">
        <div>
          <h1 className="page__title">字典与标签中心</h1>
          <p className="page__subtitle">会员空间平台 · 管理后台 · 标签治理</p>
        </div>
        <div className="page__anchor" data-testid="located-anchor" data-located-tag-id={locatedTagId ?? ''}>
          <span className="page__anchor-label">当前定位</span>
          <span className="page__anchor-value" data-testid="located-anchor-name">
            {locatedName ?? '尚未定位'}
          </span>
        </div>
      </header>

      <section className="page__body">
        <TagTreePanel
          dictionaries={dictionaries}
          tags={tags}
          locatedTagId={locatedTagId}
          selectedTagId={selectedTagId}
          onMerge={(tagId) => openDialog('merge', tagId)}
          onDisable={(tagId) => openDialog('disable', tagId)}
        />
      </section>

      <MergeTagDialog
        visible={dialog?.kind === 'merge'}
        sourceTagId={dialog?.kind === 'merge' ? dialog.tagId : null}
        tags={tags}
        client={client}
        operatorId={operatorId}
        onClose={closeDialog}
        onMerged={(result) => {
          void handleMerged(result);
        }}
      />

      <DisableTagDialog
        visible={dialog?.kind === 'disable'}
        tagId={dialog?.kind === 'disable' ? dialog.tagId : null}
        tags={tags}
        client={client}
        operatorId={operatorId}
        onClose={closeDialog}
        onDisabled={(result) => {
          void handleDisabled(result);
        }}
      />

      {opening ? <span className="page__opening" data-testid="dialog-opening" /> : null}
    </main>
  );
}
