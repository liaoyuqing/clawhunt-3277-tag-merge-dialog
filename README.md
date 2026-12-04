# 标签合并与停用确认弹窗（会员空间平台 · 管理后台）

字典与标签中心的两个确认弹窗：合并标签、停用标签。React 18 + TypeScript + TDesign React，Vite 构建，Vitest + Testing Library 单测，Playwright 出截图。

## 需求对照

- AC1 合并目标选择器只出现同一字典的标签；替代标签还排除自身与同链上下级，避免把父标签替换成自己的子孙。
- AC2 引用数量加载完成前确认按钮为禁用状态。
- AC3 停用未填原因时无法提交。
- 合并弹窗显示将迁移的引用数量与受影响对象类型；停用弹窗显示引用数量、可选替代标签并勾选「同时迁移引用」、必须填写原因；成功后关闭弹窗并在标签树定位目标标签。

## 环境与依赖

- Node 18+（实测 Node 26.13.1）。
- 安装：`npm install`（镜像可用 https://registry.npmmirror.com/）。
- 主要依赖：react 18.3.1、react-dom 18.3.1、tdesign-react 1.19.0。
- 开发依赖：typescript 5.9.3、vite 7.3.8、vitest 5.1.2、@testing-library/react 16.3.3、jsdom 31.0.1、@playwright/test 1.65.2。

## 常用命令

- 类型检查：`npm run typecheck`（tsc --noEmit，退出码 0 为通过）。
- 单元测试：`npm test`（vitest run，退出码 0 为通过）。
- 构建：`npm run build`（先 tsc 再 vite build，产物在 dist/）。
- 本地预览：`npm run preview`，默认端口 4177。
- 截图：先 `npm run build` 并起静态服务器，再 `npm run shots`（详见下文）。

## 目录结构

- `src/domain/types.ts`：领域类型与 TagCenterClient 接口。
- `src/domain/tagRules.ts`：目标候选过滤、子树/祖先链收集、合并/停用校验规则。
- `src/domain/requestId.ts`：每次确认生成幂等键（crypto.randomUUID 优先，时间戳+序号+随机兜底）。
- `src/mock/`：测试数据与内存版 TagCenterClient（默认引用加载延迟 600ms）。
- `src/components/MergeTagDialog.tsx`、`DisableTagDialog.tsx`：两个确认弹窗。
- `src/components/ReferenceCountPanel.tsx`、`useTagReference.ts`：引用数量面板与加载状态。
- `src/components/TagTreePanel.tsx`：标签树与定位。
- `src/pages/TagCenterPage.tsx`：页面装配，负责关窗与定位。
- `src/test/`：测试工具、挂起式引用客户端、反向对照守卫。
- `scripts/serve.mjs`、`scripts/screenshot.mjs`：静态服务与截图脚本。
- `shots/`：9 组已入库的静态证据（不是运行时才生成）：01…09 各一张 PNG + 同名 `.assert.json`，另有 `inventory.json`；例如 `shots/01-merge-loading-confirm-disabled.png`（44018 B）与 `shots/01.assert.json`（109 B）、`shots/09-disable-reason-too-long.png`（47596 B）与 `shots/09.assert.json`（158 B）。
- `docs/tag-merge-deprecate.md`：浏览器逐条验收剧本、截图对照与提案对应关系。

## 对接点（依赖 S2-WB 工作台前端框架）

真实后端未接入，本单用接口桩先行。对接点在 `src/domain/types.ts` 的 `TagCenterClient` 接口：

- `listDictionaries()` / `listTags()`：字典与标签列表。
- `getReferenceSummary(tagId)`：某标签的引用统计，返回 `total` 与按对象类型分桶的 `buckets`。
- `mergeTags(input)`：合并，返回迁移引用数与受影响类型数。
- `disableTag(input)`：停用，返回迁移引用数与替代标签。

把 `src/mock/client.ts` 的 `createMockTagCenterClient` 换成调用真实 HTTP 的客户端实现即可，组件与页面无需改动。

## 后端对接契约（本单不实现后端）

本单范围是管理后台的合并/停用确认弹窗（前端）。按订单约定「依赖其他工单接口时用接口桩并写明对接点」，`disableTag` / `mergeTags` 的真实服务端实现由后续工单完成；本单只定义并消费契约，不写后端代码。

| 动作 | HTTP（约定） | 请求体 | 成功响应 | 失败码 |
| --- | --- | --- | --- | --- |
| 停用 | `POST /admin/taxonomy/tags/{tagId}/disable` | `{reason, replacementTagId, migrateReferences, operatorId, requestId}` | 200 `{tagId, status:"disabled", migratedReferences, replacementTagId}` | 400 `reason_required` / `reason_too_long` / `replacement_required` / `replacement_invalid` / `cross_dict`；409 `duplicate_request` / `tag_already_disabled` / `reference_conflict`；403 `forbidden`；500 |
| 合并 | `POST /admin/taxonomy/tags/{tagId}/merge` | `{targetTagId, migrateReferences:true, operatorId, requestId}` | 200 `{sourceTagId, targetTagId, migratedReferences, affectedTypes}` | 400 `target_invalid` / `cross_dict`；409 `duplicate_request` / `tag_already_merged`；403 `forbidden`；500 |

客户端方法签名（`src/domain/types.ts` 第 109–115 行）：

- `disableTag(input: DisableInput): Promise<DisableResult>`
- `mergeTags(input: MergeInput): Promise<MergeResult>`

前端不假设成功：

- 只有 promise resolve 才触发 `onDisabled` / `onMerged`：关窗、`await client.listTags()` 重新拉取、定位目标标签。
- reject 时弹窗保持打开、显示 `submitError`、不清空 reason/替代标签/迁移勾选，也不定位。
- `submitting` 期间确认按钮 `disabled` + `loading`；`handleConfirm` 首行还有同步 `submittingRef` 守卫，同一帧连点也只发一次。
- 每次确认生成 `requestId`（`src/domain/requestId.ts`），随 `MergeInput` / `DisableInput` 发出；同一次确认的重复提交由后端按 `requestId` 返回 409 `duplicate_request`，不得产生第二次副作用。请求 resolve 后才关窗、重新拉取、定位；reject 恢复按钮并显示错误；关闭弹窗不取消已发请求，回来以 `listTags()` 为准。
- 客户端字段校验（`REASON_*`、`REPLACEMENT_*`）在对应字段下展示；服务端 400/409/500 统一显示提交错误条，保留已填内容供重试。

## mock 与真实后端的边界（软删除与审计）

`createMockTagCenterClient` 只是内存态：写入改内存数组并追加审计，刷新即回种子数据，不能当持久化实现用。换成真实客户端时，语义必须由后端保证：

- `disableTag` / `mergeTags` 由后端在同一事务里写 `deleted_at` 完成软删除（不物理删行），并保留审计记录：`operatorId`、`before` / `after`（status、mergedIntoId、deletedAt）、发生时间。`Tag` 已含 `deletedAt`，审计结构见 `src/domain/types.ts` 的 `TagAuditEntry`。
- 前端只发请求，不就地改本地状态：`TagCenterPage` 在 `onMerged` / `onDisabled` 里 `await client.listTags()` 重新拉取后再定位，标签树状态全部来自服务端。
- `DisableInput` 已带 `operatorId`、`requestId`（`MergeInput` 同理），后端据此落审计与幂等判断，前端不自行拼操作人。
- mock 用 `processedRequests: Set` 记录已处理的 `requestId`；重复提交在改状态前抛 `MockApiError(409, 'duplicate_request', ...)`，状态与审计都不变。这只是契约模拟，真实后端须用唯一约束/事务保证。
- 原因长度：textarea 不设 `maxlength`，超过 200 字显示可见错误与 `n/200` 计数，不静默截断。后端对归一化后长度 > 200 必须返回 HTTP 400 + `code=reason_too_long`（与前端错误条同一文案「停用原因不能超过 200 个字符」）；mock 用 `MockApiError(400, 'reason_too_long', ...)` 复现同一错误形状，`src/mock/reasonContract.test.ts` 断言 201 字触发、200 字通过。前端 `maxlength`/禁用只是第一道，错误码判据不丢。
- 引用超时/失败：8 秒未返回进入 `error` 态，确认按钮保持 `disabled`，只显示「引用检查失败，请重试」与「重新加载引用数量」；不发送任何 disable 请求，也不存在跳过迁移的强制停用。重试成功（loaded）后按钮才可用。AC2 要求被引用标签先迁移引用，失败时只能重试。
- mock 里的本地 status/deletedAt 改动只用于演示；`src/mock/softDelete.test.ts` 断言的是 `client.calls.disable` / `client.calls.merge` 实际收到的指令字段（tagId、reason、replacementTagId、migrateReferences、operatorId 等），不是本地状态。

## 截图流程

1. `npm run build` 生成 dist/。
2. 起静态服务：`node scripts/serve.mjs dist 4177`。
3. 另开终端：`npm run shots`（可用 `SHOT_HOST` / `SHOT_PORT` 环境变量指向服务地址，用 `CHROME_PATH` 指定浏览器可执行文件）。
4. 产物在 `shots/`，每张 png 旁有同名 `*.assert.json` 记录关键断言值；脚本末行打印 `SHOTS_EXIT=0 shots=N`（当前 N=9）。

截图可复现的是 assert.json 里的判定值（候选数、引用总数、错误文案、`aria-invalid`、计数、定位 id）与生成命令/退出码；PNG 字节会随浏览器版本、字体回退、渲染时序变化，不承诺字节级一致。`inventory.json` 记录的是本机一次实测体积，仅作参考。

## 单测覆盖

- AC1：候选集合与领域规则集合相等，跨字典数量为 0；停用替代排除自身/祖先/后代，根标签停用时直接子标签保留、更深后代排除；选项为空时确认禁用并提示。含反向对照（朴素全站过滤会漏出 6 个跨字典候选/同链标签，守卫必须抛错）。
- AC2：首个渲染即禁用，挂起请求期间点击不产生写调用；含反向对照（把禁用条件改成只看已选目标时断言必须失败）。
- AC2 失败分支：引用统计 8 秒未返回按失败处理，按钮保持禁用，只给重试；重试后重新查询，成功前不发送 disable（`src/components/referenceTimeout.test.tsx` 断言零写调用）。
- AC3（`src/components/disableReason.test.tsx` 15 例，纯离线 jsdom）：空/纯空白原因被拦截且零写调用；200 字通过；201 字不经过输入层截断，DOM 保留 201 字、计数器 201/200、显示可见超长错误且零写调用，退到 200 字后提交成功；含反向对照（校验改成恒真时空原因会提交成功，断言必须失败）。后端契约与 mock 的 `reason_too_long` 见 `src/mock/reasonContract.test.ts`。
- 指令契约：`disableTag` / `mergeTags` 收到的请求字段与弹窗输入一致（含 operatorId、requestId）；页面写入成功后重新 listTags，不就地改本地状态。
- 幂等与竞态：连点 3 次只 1 次写调用；同 requestId 重复提交返回 409 且状态/审计不变；写入失败后按钮恢复可点、重试使用新 requestId；两个标签并发写入 requestId 不同（`src/components/idempotency.test.tsx` 4 条）。
- 成功路径：关窗并在标签树定位目标标签；disable/merge 失败时弹窗保持打开、显示错误、保留已填内容，提交中连点只发一次请求。
