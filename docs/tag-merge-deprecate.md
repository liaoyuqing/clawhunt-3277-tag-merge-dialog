# 标签合并与停用确认弹窗 · 验收与操作剧本

本文件给出在浏览器里逐条复现三条验收标准的操作步骤、可见状态与对应截图；数值与 `shots/*.assert.json` 一致。

## 1. 启动

```
npm install
npm run build
node scripts/serve.mjs dist 4177
```

浏览器打开静态服务根路径，用查询参数进入场景：`?scenario=merge&tag=tag-m1&refDelay=6000`（合并弹窗、引用统计故意延迟 6 秒），`?scenario=disable&tag=tag-m2&refDelay=0`（停用弹窗）。`refDelay`、`writeDelay` 只影响 mock 的延迟，不改变业务规则。

## 2. 剧本 A：合并目标只来自同一字典（AC1）

1. 打开 `?scenario=merge&tag=tag-m1&refDelay=0`，等待引用面板 `data-testid="reference-panel"` 的 `data-state` 变为 `loaded`。
2. 点击目标标签下拉（`data-testid="merge-target-select"` 内的输入框）。
3. 期望：下拉恰好 2 项，文案为「沉睡会员」「企业会员」，容器属性 `data-target-candidate-ids` 恰为 `tag-m2,tag-m3`；知识库字典的标签不出现。合并目标同时排除来源自身与全部子孙，避免 A 合并进 A 的子节点。
4. 选择「企业会员」，确认按钮从禁用变为可用，提示文案变为「确认后将把全部引用迁移到目标标签」。
5. 点击「确认合并」，期望弹窗关闭、标签树中 `[data-located="true"]` 的 `data-tag-id` 为 `tag-m3`，来源 `tag-m1` 的 `data-tag-status` 变为 `merged`。

截图证据：`shots/02-merge-target-scope.png` + `shots/02.assert.json`（optionCount=2、candidateIds=tag-m2,tag-m3），`shots/07-merge-tree-located.png` + `shots/07.assert.json`（locatedId=tag-m3、sourceStatus=merged）。

## 3. 剧本 B：停用必须填原因（AC3）

1. 打开 `?scenario=disable&tag=tag-m2&refDelay=0`，等待面板 `data-state=loaded`（该标签 41 条引用、4 类对象）。
2. 原因留空，直接点击「确认停用」。
3. 期望：出现 `data-testid="disable-reason-error"`，文案「请填写停用原因」；`textarea#disable-reason` 的 `aria-invalid=true`；不发生任何写调用。
4. 只输入空白或零宽字符同样被拦截；勾选「同时迁移引用」但未选替代标签时，错误出现在替代标签下方，而不是原因下方。
5. 输入「沉睡会员与新分层重复」并确认，期望弹窗关闭、标签树定位到替代标签（勾选迁移时）或被停用标签自身，来源标签 `data-tag-status=disabled`。替代标签只能是同字典、active，且不是自身/祖先/后代；根标签停用时其直接子标签提升为根，仍在候选，更深后代排除。若候选为空，确认按钮禁用并显示「没有可用的替代标签」，不会发出停用请求。
6. 原因输入超过 200 字：textarea 不设 maxlength，输入框保留全部字符，计数变为 `201/200`，出现可见错误「停用原因不能超过 200 个字符」，点击确认不产生写调用；删到 200 字后错误消失并可提交。即使绕过输入层直接提交 201 字，后端契约要求返回 400 + `code=reason_too_long`，mock 以同一错误形状复现（`src/mock/reasonContract.test.ts`）。

截图证据：`shots/04-disable-reason-required.png` + `shots/04.assert.json`（errorText、ariaInvalid=true、referenceTotal=41），`shots/05-disable-migrate-replacement.png` + `shots/05.assert.json`（optionCount=4），`shots/08-disable-tree-located.png` + `shots/08.assert.json`（locatedId=tag-m3、sourceStatus=disabled）。
超长边界：`shots/09-disable-reason-too-long.png` + `shots/09.assert.json`（valueLength=201、counter=201/200、ariaInvalid=true、sourceStatus=active）。

## 4. 剧本 C：引用没统计完不许确认（AC2）

1. 打开 `?scenario=merge&tag=tag-m1&refDelay=6000`，面板 `data-state=loading`。
2. 期望：确认按钮 `disabled=true`（渲染为真实 button），提示文案「引用数量加载中，暂不可确认」；此时点击按钮不产生任何合并调用。
3. 停用弹窗同一规则：`?scenario=disable&tag=tag-m2&refDelay=6000`，`data-testid="disable-confirm-button"` 的 `disabled=true`。
4. 引用统计超过 8 秒未返回时按失败处理：面板 `data-state=error`，确认按钮保持禁用，只出现「重新加载引用数量」；点击后重新查询，成功（loaded）前按钮不可用，期间不发送 disable。AC2 要求先迁移引用，失败时只能重试，不提供跳过迁移的强制停用。

截图证据：`shots/01-merge-loading-confirm-disabled.png` + `shots/01.assert.json`（confirmDisabled=true、panelState=loading），`shots/06-disable-loading-confirm-disabled.png` + `shots/06.assert.json`。

## 4.1 幂等与竞态（补充验收）

1. 合并场景选好目标后快速连点「确认合并」3 次：网络面板只出现 1 个合并请求；提交期间按钮为 disabled，落盘后弹窗关闭并定位。
2. 同一个 `requestId` 重复调用 `disableTag` / `mergeTags`：第二次返回 409 `duplicate_request`，标签 status、`deletedAt` 与 audit 长度都不变（`src/components/idempotency.test.tsx`）。
3. 写入失败时弹窗保持打开、按钮恢复可点；再次提交会生成新的 `requestId`，成功后正常关窗与定位。关闭弹窗不取消已发出的请求，重开以 `listTags()` 结果为准。

## 5. 截图总表

| 文件 | 画面状态 |
| --- | --- |
| `01-merge-loading-confirm-disabled.png` | 合并弹窗引用加载中，确认禁用 |
| `02-merge-target-scope.png` | 目标下拉只列同字典 2 个标签 |
| `03-merge-loaded-counts.png` | 128 条引用、5 类对象，确认可用 |
| `04-disable-reason-required.png` | 停用未填原因的错误态 |
| `05-disable-migrate-replacement.png` | 勾选迁移后的替代标签下拉 |
| `06-disable-loading-confirm-disabled.png` | 停用弹窗引用加载中，确认禁用 |
| `07-merge-tree-located.png` | 合并完成后定位到目标标签 |
| `08-disable-tree-located.png` | 停用完成后定位到替代标签 |
| `09-disable-reason-too-long.png` | 原因 201 字不截断，可见超长错误（201/200） |

## 6. 与投标提案的对应关系

| 提案承诺 | 实际产物 | 说明 |
| --- | --- | --- |
| `src/features/taxonomy/TagMergeDialog.tsx` | `src/components/MergeTagDialog.tsx` | 目录按 components/domain/pages 分层，组件同名同职责 |
| `src/features/taxonomy/TagDeprecateDialog.tsx` | `src/components/DisableTagDialog.tsx` | 停用弹窗命名与其余代码统一为 Disable；替代候选增加同链排除与空候选门禁 |
| `src/features/taxonomy/useReferenceCount.ts`（count/affectedTypes/loading） | `src/components/useTagReference.ts`（status/summary/reload） | 状态机更细（idle/loading/loaded/error），另加 8 秒超时 |
| `src/features/taxonomy/TagTreeLocator.ts`（locateTag/expandAncestors） | `src/components/TagTreePanel.tsx`（ancestorsOf + scrollIntoView + data-located） | 定位逻辑随树组件内聚 |
| `docs/tag-merge-deprecate.md` | `docs/tag-merge-deprecate.md` | 即本文件 |
| `evidence/*.png` | `shots/*.png` + `shots/*.assert.json` | 每张截图附同前缀断言 JSON |
| `pnpm vitest run --reporter=verbose`、`@tanstack/react-query`、`msw@2` | `npm test`、注入式 mock 客户端（`src/mock/client.ts`） | 单页交付不需要请求缓存与网络拦截层，mock 以接口注入，测试与组件解耦 |
| `/admin/taxonomy` 路由 | 单页 `TagCenterPage` + 查询参数进入弹窗场景 | 标签树与列表页属另一工单，本单只做弹窗与定位 |