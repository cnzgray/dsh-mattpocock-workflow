# 工单详情页维护标题、正文与评论：三个远端后端的写入能力边界

> 面向对象：为工单 [#66](https://github.com/cnzgray/dsh-mattpocock-workflow/issues/66)（任务面板：工单详情页支持维护标题、正文与评论）查清三个远端后端（GitHub / GitLab / Gitea）通过各自 CLI 与 API 写入工单**标题、正文、评论**的能力边界、权限要求与失败语义，并核对本仓库当前的写路径与能力位现状。
> 调研日期：2026-12-01。
> 版本基线：本机 `gh` 2.102.0（2026-09-30）、`glab` 1.126.0（4dd0d32d1）、`tea` 0.16.0；Gitea 以 gitea.com 实例的 Swagger `29.0.0+dev-160-g55186ca39b` 为准，源码以 `go-gitea/gitea` 镜像的 `d25a2dca` 为准；GitLab 以 `master` 分支 `2a56ddd0` 为准；GitHub REST 文档页面标注的 API 版本为 `2026-03-10`，CLI 源码以 `cli/cli` 的 `aec38089` 为准。
> 引用约定：`【官方要求】`＝文档或源码明确规定；`【默认行为】`＝未配置时实际发生；`【本仓库】`＝当前仓库现状；`【推断】`＝由一手事实推导、无直接条文。
>
> 只读约束：本次调研只读源码、官方文档与 CLI `--help`，并在公开仓库上做过一次只读读取（`gh issue view 8000 --repo cli/cli --json comments`，用于确认评论对象的字段形状）。没有对任何远端仓库发起写操作，没有修改仓库源码，没有建 issue，没有提交 git。

---

## 结论摘要

1. **三个远端后端都能改标题、改正文、发表评论，且都能用 CLI 覆盖这三件事**，差别只在参数名与字段名：GitHub 用 `title` / `body`，GitLab 用 `title` / `description`，Gitea 用 `title` / `body`。来源：GitHub [`PATCH /repos/{owner}/{repo}/issues/{issue_number}`](https://docs.github.com/en/rest/issues/issues)、GitLab [`PUT /projects/:id/issues/:issue_iid`](https://docs.gitlab.com/api/issues/)、Gitea [`EditIssueOption`](https://gitea.com/api/swagger)（字段 `title` / `body`）。
2. **「编辑 / 删除已有评论」在三个后端上不等价**：GitHub CLI 只能改或删**当前用户的最后一条**评论（`gh issue comment --edit-last` / `--delete-last`），GitLab CLI **完全没有**改 / 删评论的子命令，Gitea CLI 有按评论 id 的 `tea comments edit` / `tea comments delete`。所以要做到「维护任意一条评论」，GitHub 与 GitLab 必须落到 API，GitHub 的 REST 还要数字 `comment_id` 而 CLI 给的是 GraphQL node id。来源：本机 `gh issue comment --help`、`glab issue --help`、`tea comments --help`，见第 2–4 节。
3. **权限模型三套，互不对齐**：GitHub 用仓库角色（Read / Triage / Moderate / Write / Maintain / Admin），「改自己的评论」Read 即可，「改别人的评论」要 Moderate+、「删别人的评论」要 Write+；GitLab 用项目角色（Guest / Reporter / Developer / Maintainer / Owner），Guest 只能看与评论，改工单要 Planner+，**改评论只有评论作者本人或实例管理员**；Gitea 用「作者本人 or 对 issues 单元有写权限」，工单锁定时只有写权限能改。来源：[GitHub 仓库角色表](https://docs.github.com/en/organizations/managing-user-access-to-your-organizations-repositories/managing-repository-roles/repository-roles-for-an-organization)、[GitLab 角色与权限表](https://docs.gitlab.com/user/permissions/)、[`app/policies/note_policy.rb`](https://gitlab.com/gitlab-org/gitlab/-/blob/2a56ddd073ba471c010a59c1f5438a56fcf27729/app/policies/note_policy.rb#L57-L63)。
4. **失败形态可以区分，但三个后端的判据不同**：GitHub REST 明确列 403 / 404 / 410 / 422 / 503，限流是 403 或 429；GitLab 的官方状态码表写明 404 混合「资源不存在」与「无权访问」，401 混合「未认证」与「权限不足」，429 带 `Retry-After`；Gitea 的 `tea api` 对 4xx **仍然退出 0**，状态码只能从 stderr 的状态行读。来源：[GitHub 限流文档](https://docs.github.com/en/rest/using-the-rest-api/rate-limits-for-the-rest-api)、[GitLab 状态码表](https://docs.gitlab.com/api/rest/troubleshooting/)、[`cmd/api.go`](https://gitea.com/gitea/tea/raw/commit/397e6300ec93937b7745ebcc19b95ca9cb30568b/cmd/api.go)。
5. **长度上限只有 GitLab 有官方明文**：标题 255（`TITLE_LENGTH_MAX`）、描述 1,048,576、评论 1,000,000。GitHub 的 REST 文档与官方 OpenAPI **都没有**给 issue 标题 / 正文的 `maxLength`；Gitea 的 Swagger 与源码也没有任何长度校验。来源：[`app/models/concerns/issuable.rb`](https://gitlab.com/gitlab-org/gitlab/-/blob/2a56ddd073ba471c010a59c1f5438a56fcf27729/app/models/concerns/issuable.rb#L35)、[`application_setting.rb`](https://gitlab.com/gitlab-org/gitlab/-/blob/2a56ddd073ba471c010a59c1f5438a56fcf27729/app/models/application_setting.rb#L1115)，以及第 6 节。
6. **【本仓库】现有写路径只覆盖标签 / 分配人 / 状态**：`TicketPatch` 只有 4 个字段（`labels` / `assignees` / `assignSelf` / `state`），三个适配器各自把补丁翻译成 `gh issue edit` / `glab issue update` / `tea issues edit` 与 `close|reopen`，标题、正文、评论**没有任何写通道**。来源：`src/protocol/tracker.ts:L481-L487`、`src/adapters/github/detail.ts:L87-L118`、`src/adapters/gitlab/detail.ts:L100-L136`、`src/adapters/gitea/detail.ts:L123-L165`。
7. **【本仓库】详情视图没有「外层保存 / 取消」**：标签、分配人、状态都是改一下就立刻发一次 `ticket.update`，没有事务式提交与回滚；面板里唯一的「取消」是删除工单的确认框。正文与评论是纯只读渲染。来源：`src/client/ticket-detail-fields.tsx:L177-L233`、`src/client/ticket-detail-hooks.ts:L249-L314`、`src/client/ticket-timeline.tsx:L35-L85`。详见第 1.3 节。
8. **【本仓库】`DetailCapabilities` 只有 5 个位，且由宿主统一计算**：`labels` / `assignees` / `state` / `link` / `delete`；客户端只按位禁用控件并在属性条下用一句话说明「哪个后端缺哪项能力」，不自己判断后端。来源：`src/protocol/tracker.ts:L426-L442`、`src/host/ticket-service.ts:L332-L351`、`src/client/ticket-detail-fields.tsx:L383-L391`。
9. **【本仓库】评论缺少稳定身份，是「维护评论」的第一道硬约束**：`TicketComment` 只有 `author` / `body` / `createdAt`；三个后端里只有 Gitea 的解析读了服务端 `id`，GitHub 的 CLI 给的是 GraphQL node id，GitLab 的 notes 接口给的是数字 id 但本仓库没取。没有 id 就无法定位「要维护的那条评论」。来源：`src/protocol/tracker.ts:L416-L421`、`src/adapters/gitea/detail.ts:L295-L303`、`src/adapters/gitlab/detail.ts:L264-L286`。
10. **本机 CLI 齐备但登录状态不齐**：`gh` 已登录 github.com（账号 `cnzgray`，token scope 含 `repo`）；`glab` 已配置 `gitlab.chyait.top` 但 API 调用当前失败（`oauth2: cannot fetch token: 502 Bad Gateway`）；`tea` 有两个登录（`xpow` / `chyait`）。见第 7 节。

---

## 1. 本仓库现状

### 1.1 三类写操作的完整落点

【本仓库】写操作走四层，边界清楚：

| 层     | 位置                                          | 职责                                                                                                                             |
| ------ | --------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| 协议   | `src/protocol/tracker.ts:L481-L487`           | `TicketPatch` 定义「属性期望最终状态」；`TicketUpdateParams`（`:L503-L506`）与 `TicketUpdateResult`（`:L508-L511`）定义 RPC 载荷 |
| 宿主   | `src/host/ticket-service.ts:L132-L169`        | 校验参数 → 解析后端 → 调用 `tracker.updateTicket` → 成功后同步本地快照缓存                                                       |
| 适配器 | `src/adapters/<backend>/detail.ts`            | 把补丁翻译成各自 CLI 命令                                                                                                        |
| 客户端 | `src/client/ticket-detail-hooks.ts:L249-L314` | 提交补丁，成功后并行重读详情 + 刷新列表快照，不做乐观更新                                                                        |

【本仓库】三个适配器实际发的命令：

| 后端          | 标签                                               | 分配人                                                                        | 状态                                     | 源码                                      |
| ------------- | -------------------------------------------------- | ----------------------------------------------------------------------------- | ---------------------------------------- | ----------------------------------------- |
| GitHub        | `gh issue edit <n> --add-label/--remove-label`     | `gh issue edit <n> --add-assignee/--remove-assignee`（`@me` 由 CLI 原生支持） | `gh issue close` / `gh issue reopen`     | `src/adapters/github/detail.ts:L87-L137`  |
| GitLab        | `glab issue update <n> --label/--unlabel`          | `glab issue update <n> --assignee a,b`（整体替换；清空用 `!` 前缀逐个移除）   | `glab issue close` / `glab issue reopen` | `src/adapters/gitlab/detail.ts:L100-L156` |
| Gitea         | `tea issues edit <n> --add-labels/--remove-labels` | `tea issues edit <n> --set-assignees`（空串即清空）                           | `tea issues close` / `tea issues reopen` | `src/adapters/gitea/detail.ts:L123-L165`  |
| 本地 Markdown | 无（不实现 `updateTicket`）                        | 无                                                                            | 无                                       | `src/adapters/markdown/tracker.ts:L98`    |

【本仓库】三个适配器都是**先读当前值、再算差量**：GitHub / GitLab 用 `core` 的 `planSetChange` 算 `--add-*` / `--remove-*`，状态变更要读回当前 `state` 才知道要不要发命令（`src/adapters/github/detail.ts:L115-L118`）。这意味着一次 `ticket.update` 至少要两条命令（一条读、一条写）。

【本仓库】失败如何映射成 UI 语义：

1. 适配器抛 `TrackerError`（错误码集合见 `src/core/tracker-error.ts:L7-L19`：`gh-missing` / `gh-unauthenticated` / `glab-missing` / `glab-unauthenticated` / `tea-missing` / `tea-unauthenticated` / `markdown-read-failed` / `fetch-failed` / `ticket-not-found` / `rate-limited`）；
2. 宿主 `mapError` 把 `TrackerError` 的 `code` 与 `message` 原样带回协议（`src/host/ticket-service.ts:L426-L431`），非 `TrackerError` 一律转 `internal`；
3. 客户端 `errorText` 只对「装 CLI / 未登录 / 票不存在」给固定文案，其余直接显示后端诊断文本（`src/client/error-text.ts:L10-L30`）；
4. 「票不存在」在三处分别识别：GitHub 看 stderr 是否匹配 `/Could not resolve to an Issue/i`（`src/adapters/github/detail.ts:L35,L139-L157`），GitLab 看 `/404 Not Found|404 page not found|Not Found/i`（`src/adapters/gitlab/detail.ts:L34,L197-L216`），Gitea 看 HTTP 状态 404（`src/adapters/gitea/detail.ts:L318-L323`）。

【本仓库】**只有 GitHub 映射限流**：`mapGhError` 识别 `/rate limit|too many requests|HTTP 429/i` 并解析 `retry after 27s` 形式的等待时间（`src/adapters/github/shared.ts:L133-L151`）。GitLab 与 Gitea 的错误映射里没有限流分支（`src/adapters/gitlab/shared.ts:L110-L136`、`src/adapters/gitea/shared.ts:L155-L186`）。

### 1.2 `TicketPatch` 与 `DetailCapabilities` 现状

【本仓库】`TicketPatch` 只有四个字段，语义是「属性的期望最终状态」，字段省略即不改：

```ts
export interface TicketPatch {
  readonly labels?: readonly string[] | undefined
  readonly assignees?: readonly string[] | undefined
  readonly assignSelf?: boolean | undefined
  readonly state?: TicketState | undefined
}
```

来源：`src/protocol/tracker.ts:L481-L487`（core 侧同形状声明在 `src/core/ticket.ts:L181-L191`）。

【本仓库】`DetailCapabilities` 五个位：`labels`（增删标签）、`assignees`（增删分配人）、`state`（关闭 / 重开）、`link`（有远端链接）、`delete`（当前登录用户能否删这张票）。来源：`src/protocol/tracker.ts:L426-L442`。

【本仓库】**能力位全部由宿主统一计算，客户端只读**（`src/host/ticket-service.ts:L332-L351`）：

```ts
const writable = !readOnly && tracker.updateTicket !== undefined
const capabilities: DetailCapabilities = {
  labels: writable,
  assignees: writable,
  state: writable,
  link: detail.url !== null,
  delete: !readOnly && canDelete,
}
```

即：只要后端实现了 `updateTicket` 且不是跨仓库只读详情，前三个位一起为 true——**当前没有「标签可写但标题不可写」这种细粒度位**。`delete` 单独判定，且「权限查询失败按没有权限处理」（`src/host/ticket-service.ts:L354-L361`）。

【本仓库】后端不支持时 UI 的降级路径：

- 控件**不渲染**，而不是渲染成禁用态：`PropertyStrip` 把 `detail.capabilities.labels` / `.assignees` 传给 `TokenGroup` 的 `editable`，为 false 时加号与编辑器整段不出现（`src/client/ticket-detail-fields.tsx:L177-L233`、`L283-L313`）；状态按钮按 `detail.capabilities.state` 决定是否渲染（`src/client/ticket-detail-fields.tsx:L84-L108`）；删除的「更多」菜单按 `detail.capabilities.delete` 决定（`src/client/ticket-detail-view.tsx:L175`）；
- 属性条下方用一句话说明「哪个后端、缺哪些能力」：`unsupportedActions()` 汇总缺失项（`src/client/ticket-detail-fields.tsx:L383-L391`），文案模板 `detail.unsupported`（`src/client/messages.ts:L477-L481`）；
- 宿主不返回空数据冒充成功：不支持的能力返回 `capability-unsupported`（`src/host/ticket-service.ts:L419-L424`）。

### 1.3 详情视图的编辑控件组织

【本仓库】**没有「外层保存 / 取消」式的批量提交**，与工单描述里的预期不同：

- 标签 / 分配人：属性条的每个改动（加一个、删一个、分配给我）都直接调 `props.onApply({ labels })` / `({ assignees })` / `({ assignSelf: true })`，即一次改动 = 一次 `ticket.update` RPC（`src/client/ticket-detail-fields.tsx:L177-L233`、`L341-L381`）；
- 状态：头部「关闭工单 / 重新打开」按钮直接调 `props.onApply({ state: next })`（`src/client/ticket-detail-fields.tsx:L84-L108`）；
- 补全输入框的「关闭」（`TokenEditor` 的 `onClose`）只收起输入框，**不回滚已提交的改动**（`src/client/ticket-detail-fields.tsx:L283-L313`）；
- 唯一的「取消」是删除工单的确认框（`src/client/ticket-delete.tsx:L104-L182`，确认词字面量 `delete`，见 `src/protocol/tracker.ts:L513-L519`）。

【本仓库】写操作的统一出口是 `useTicketMutation.apply`（`src/client/ticket-detail-hooks.ts:L249-L314`）：成功后**并行**做两件事——重读详情（`getDetail`）与刷新列表快照（`refresh`），任一失败不影响另一项；不做乐观更新，详情以重读结果为准。

【本仓库】正文与评论是纯只读渲染：`Timeline` 用 `MarkdownBody` 渲染 `detail.body` 与 `detail.comments`（`src/client/ticket-timeline.tsx:L35-L85`），标题是纯文本 `<h2>`（`src/client/ticket-detail-view.tsx:L519-L546`）。整个客户端里没有针对 `body` / `comments` 的输入控件或写调用。

### 1.4 本地 Markdown 后端在正文 / 评论上的既有约定

【官方要求（本仓库文档）】本地工单是 `.scratch/<feature>/issues/NN-<slug>.md`：

- `# 标题` 取第一处一级标题；
- 正文取标题之后、`## Comments` 之前的内容；
- `## Comments` 之后的段落按空行分段，**每段算一条评论**；
- `Status:` 必须在 `## Comments` 之前；
- 环境检查只读扫描，**不创建、不改写任何文件**。

来源：`docs/local-issues.md:L1-L40`；解析实现 `src/core/markdown.ts`，详情装配 `src/adapters/markdown/detail.ts:L46-L84`（评论的 `author` 与 `createdAt` 恒为 null）。

【本仓库】本地 Markdown 后端**只实现 `fetchDetail`**，不实现 `updateTicket` / `fetchOptions` / `deleteTicket`，因此详情里的全部写控件禁用（`src/adapters/markdown/tracker.ts:L98`）。这是「后端不支持时 UI 降级」的既有样本：能力位为 false → 控件不出现 + 一句话说明。

### 1.5 三个适配器的 CLI 调用封装

【本仓库】有统一封装，分两层：

1. **执行层**（宿主）：`createCommandRunner` 把 DSH 的 `subprocess` 服务包装成 core 的 `CommandRunner`（`src/host/subprocess-runner.ts:L50-L99`）。规则：stdout 上限 8 MB、stderr 上限 256 KB、单条命令 30 秒超时（`:16-L21`）；**退出码非 0 就抛 `CommandError('failed', '<命令> 退出码 N', stderr, exitCode)`**（`:84-L88`）；找不到可执行文件抛 `CommandError('not-found', ...)`，并为 `gh` / `glab` / `tea` 准备 Homebrew 绝对路径兜底（`:20-L26`、`:101-L109`）。参数以 argv 直传，不经 shell 拼接。
2. **语义层**（各适配器 `shared.ts`）：把 `CommandError` 翻译成 `TrackerError`——`github/shared.ts:L96-L124`、`gitlab/shared.ts:L110-L136`、`gitea/shared.ts:L155-L186`。三者都识别「缺 CLI」「未登录」，**只有 GitHub 额外识别限流**。

【本仓库】Gitea 走的是 `tea api --include` 而不是子命令：响应头与状态行写在 stderr、响应体写在 stdout，**非 2xx 也照常退出 0**，所以状态码只能从 stderr 解析（`src/adapters/gitea/parse.ts:L44-L46`、`L53-L56`、`L126-L131`）。这一点是 tea 的官方实现决定的（见第 4.4 节），也是本仓库选 API 通道的直接原因。

---

## 2. GitHub（gh CLI + REST / GraphQL）

### 2.1 CLI 能力

【官方要求】`gh issue edit` 支持：`--title/-t` 设标题、`--body/-b` 设正文、`--body-file/-F` 从文件读正文（`-` 读标准输入）、`--add-label` / `--remove-label`、`--add-assignee` / `--remove-assignee`（支持 `@me`、`@copilot`）。来源：本机 `gh issue edit --help`（gh 2.102.0）。

【官方要求】`gh issue comment` 支持：`--body/-b`、`--body-file/-F`、`--edit-last`（编辑当前用户的最后一条评论）、`--delete-last`、`--create-if-none`（只能与 `--edit-last` 同用）。来源：本机 `gh issue comment --help`。

【官方要求】`gh api` 支持 `--method`、`-f/--raw-field`、`-F/--field`（`@` 开头读文件，`-` 读标准输入）、`key[subkey]=value` 嵌套写法。来源：本机 `gh api --help`。

【官方要求】gh 的退出码：0 成功、1 一般错误、2 用户取消、4 认证错误、8 等待中（扩展 / shell alias）。来源：[`internal/ghcmd/cmd.go`](https://github.com/cli/cli/blob/aec38089147ae38264668843fa6126022c56a0e4/internal/ghcmd/cmd.go#L41-L48)。

### 2.2 API 能力

| 动作                                 | 端点                                                   | 方法   | 字段                                                                                  | 文档列出的响应码                        |
| ------------------------------------ | ------------------------------------------------------ | ------ | ------------------------------------------------------------------------------------- | --------------------------------------- |
| 改标题 / 正文 / 状态 / 标签 / 分配人 | `/repos/{owner}/{repo}/issues/{issue_number}`          | PATCH  | `title`、`body`、`state`、`state_reason`、`labels`、`assignees`、`milestone`、`type`… | 200 / 301 / 403 / 404 / 410 / 422 / 503 |
| 发评论                               | `/repos/{owner}/{repo}/issues/{issue_number}/comments` | POST   | `body`（必填）                                                                        | 201 / 403 / 404 / 410 / 422             |
| 改评论                               | `/repos/{owner}/{repo}/issues/comments/{comment_id}`   | PATCH  | `body`（必填）                                                                        | 200 / 422                               |
| 删评论                               | `/repos/{owner}/{repo}/issues/comments/{comment_id}`   | DELETE | —                                                                                     | 204                                     |

来源：[REST API endpoints for issues](https://docs.github.com/en/rest/issues/issues)、[REST API endpoints for issue comments](https://docs.github.com/en/rest/issues/comments)。

【官方要求】PATCH issue 的权限原文：「Issue owners and users with push access or Triage role can edit an issue.」并且「Only users with push access can set labels for issues. Without push access to the repository, label changes are silently dropped.」分配人同理。来源：同上「Update an issue」段。

【官方要求】发评论端点「triggers notifications. Creating content too quickly using this endpoint may result in secondary rate limiting.」来源：同上「Create an issue comment」段。

【官方要求】评论不能删，只能改正文：「The initial comment (or body) of an issue or pull request can't be deleted. Instead, you can edit issue and pull request bodies to remove unwanted content.」来源：[Managing disruptive comments](https://docs.github.com/en/communities/moderating-comments-and-conversations/managing-disruptive-comments)。

### 2.3 权限

【官方要求】仓库角色对工单写操作的矩阵（节选自[官方角色表](https://docs.github.com/en/organizations/managing-user-access-to-your-organizations-repositories/managing-repository-roles/repository-roles-for-an-organization)）：

| 动作                                     | Read | Triage | Moderate | Write | Maintain | Admin |
| ---------------------------------------- | ---- | ------ | -------- | ----- | -------- | ----- |
| 编辑并删除**自己**的评论                 | ✓    | ✓      | ✓        | ✓     | ✓        | ✓     |
| 开 issue                                 | ✓    | ✓      | ✓        | ✓     | ✓        | ✓     |
| 应用 / 移除标签                          | ✗    | ✓      | ✓        | ✓     | ✓        | ✓     |
| 关闭、重开、指派工单                     | ✗    | ✓      | ✓        | ✓     | ✓        | ✓     |
| **改别人的** issue 标题与正文            | ✗    | ✗      | ✓        | ✓     | ✓        | ✓     |
| **改别人的** issue 评论                  | ✗    | ✗      | ✓        | ✓     | ✓        | ✓     |
| **删别人的** 评论（issue / PR / commit） | ✗    | ✗      | ✗        | ✓     | ✓        | ✓     |

【官方要求】评论区管理另有表述：moderate 权限可以编辑 issue 评论，write 权限可以删除 issue / PR / commit 上的任何评论。来源：[Managing disruptive comments](https://docs.github.com/en/communities/moderating-comments-and-conversations/managing-disruptive-comments)。

【推断】REST 文档的「issue owner 或 push access 或 Triage 可编辑 issue」与角色表的「改别人标题正文要 Moderate+」不矛盾：前者覆盖「改自己开的 issue」与 Triage 可做的编辑，后者限定「改别人 issue 的标题与正文」。**Triage 可以编辑 issue，但改标签 / 分配人会被静默丢弃**——这对本仓库现有的 `gh issue edit --add-label` 路径有直接影响（用 Triage 角色的账号操作标签会「成功但不生效」）。

### 2.4 失败语义

【官方要求】HTTP 状态码：403 Forbidden、404 Resource not found、410 Gone、422 Validation failed or the endpoint has been spammed、503 Service unavailable。来源：REST issue / comment 端点页。

【官方要求】限流：主限流超额返回 **403 或 429** 且 `x-ratelimit-remaining` 为 0；次限流返回 403 或 429，若带 `retry-after` 头就按它等待，否则至少等一分钟；持续触发会被 ban。来源：[Rate limits for the REST API](https://docs.github.com/en/rest/using-the-rest-api/rate-limits-for-the-rest-api)。

【官方要求】本仓库已映射的 GitHub 侧判据：stderr 匹配 `gh auth login|not logged in|authentication failed|bad credentials|HTTP 401|requires authentication` → `gh-unauthenticated`；匹配 `rate limit|too many requests|HTTP 429` → `rate-limited`（`src/adapters/github/shared.ts:L96-L151`）。

【未在官方文档中找到】GitHub 是否把「不存在」与「无可见权限」都折叠成 404：REST 文档只写「404 - Resource not found」，没有像 GitLab 那样明确写「或用户无权访问」。因此**不能**按「404 = 不存在或无权限」在 GitHub 上做判定，只能按「404 = 资源不可见」处理。

---

## 3. GitLab（glab CLI + REST）

### 3.1 CLI 能力

【官方要求】`glab issue update <id>` 支持：`--title/-t`、`--description/-d`（`-` 打开编辑器）、`--description-file`（`-` 读标准输入）、`--label/-l`、`--unlabel/-u`、`--assignee/-a`（`!` 或 `-` 前缀移除、`+` 前缀追加、否则整体替换）、`--unassign`。来源：本机 `glab issue update --help`（glab 1.126.0）。

【官方要求】`glab issue note <id> --message <text>` 创建评论；不带 `--message` 会打开编辑器；另有 `--internal`（仅项目成员可见）。来源：本机 `glab issue note --help`。

【官方要求】**glab 1.126.0 没有评论的修改 / 删除子命令**：`glab issue --help` 的 COMMANDS 只有 `board` / `close` / `create` / `delete` / `list` / `note` / `reopen` / `subscribe` / `unsubscribe` / `update` / `view`；`glab issue note update --help` 与 `glab issue note --help` 输出完全相同（都打印 `USAGE glab issue note <issue-id> [--flags]`），说明 `update` 不是独立子命令。

【官方要求】`glab api` 支持 `--method`、`-f/--raw-field`、`-F/--field`（`@` 读文件、`-` 读 stdin）、`--input` 传原始 JSON body。来源：本机 `glab api --help`。

### 3.2 API 能力

| 动作                                 | 端点                                             | 方法   | 字段                                                                                                                 | 限制                                              |
| ------------------------------------ | ------------------------------------------------ | ------ | -------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------- |
| 改标题 / 正文 / 标签 / 分配人 / 状态 | `/projects/:id/issues/:issue_iid`                | PUT    | `title`、`description`、`labels`、`add_labels`、`remove_labels`、`assignee_ids`、`state_event`、`discussion_locked`… | `description` 限 1,048,576 字符；至少要给一个参数 |
| 发评论                               | `/projects/:id/issues/:issue_iid/notes`          | POST   | `body`（必填）、`internal`                                                                                           | `body` 限 1,000,000 字符                          |
| 改评论                               | `/projects/:id/issues/:issue_iid/notes/:note_id` | PUT    | `body`                                                                                                               | 限 1,000,000 字符                                 |
| 删评论                               | `/projects/:id/issues/:issue_iid/notes/:note_id` | DELETE | —                                                                                                                    | —                                                 |

来源：[Issues API](https://docs.gitlab.com/api/issues/)、[Notes API](https://docs.gitlab.com/api/notes/)。

【官方要求】「Update an issue」要求至少给一个参数：`assignee_id` / `assignee_ids` / `confidential` / `created_at` / `description` / `discussion_locked` / `due_date` / `issue_type` / `labels` / `milestone_id` / `severity` / `start_date` / `state_event` / `title` 之一。来源：[Issues API](https://docs.gitlab.com/api/issues/)。

【官方要求】评论正文会被 GitLab **归一化**：执行并移除 quick actions、去掉 `\r`、去掉尾部空白（含尾部换行）；因此「发出去的 body」与「之后读回来的 body」可能不一致。来源：[Notes API「Note body normalization」](https://docs.gitlab.com/api/notes/)。

【官方要求】讨论被锁时「only project members can add or edit comments」。来源：[Issues API「Update an issue」的 `discussion_locked` 说明](https://docs.gitlab.com/api/issues/)。

### 3.3 权限

【官方要求】项目角色权限（节选自[角色与权限表](https://docs.gitlab.com/user/permissions/)）：

| 动作                          | Guest | Planner | Reporter | Developer | Maintainer | Owner |
| ----------------------------- | ----- | ------- | -------- | --------- | ---------- | ----- |
| View issues                   | ✓     | ✓       | ✓        | ✓         | ✓          | ✓     |
| Create issues                 | ✓     | ✓       | ✓        | ✓         | ✓          | ✓     |
| Leave comments                | ✓     | ✓       | ✓        | ✓         | ✓          | ✓     |
| Edit issues（含元数据与锁定） | ✗     | ✓       | ✓        | ✓         | ✓          | ✓     |
| Close and reopen issues       | ✗     | ✓       | ✓        | ✓         | ✓          | ✓     |
| Delete issues                 | ✗     | ✓       | ✓        | ✓         | ✓          | ✓     |

角色描述里 Guest 是「View and comment on issues and epics.」、Reporter 是「create issues」，但同一页的权限表把「Create issues」列在 Guest 也勾选的一行——**两处对 Guest 能否建 issue 的说法不一致**，本笔记以权限表的勾选为准，差异见第 8 节。

【官方要求】**改 / 删评论只有评论作者本人或实例管理员**：`app/policies/note_policy.rb` 里 `rule { is_author }.policy` 打开 `update_note` / `delete_note`，`rule { admin }.policy`（实例管理员）也打开；项目 Maintainer 没有任何规则打开这两个能力。来源：[`app/policies/note_policy.rb`](https://gitlab.com/gitlab-org/gitlab/-/blob/2a56ddd073ba471c010a59c1f5438a56fcf27729/app/policies/note_policy.rb#L57-L63) 与同文件 `L105-L115`。

【推断】GitLab 的「改别人评论」在面板里基本没有可用的用户角色：唯一能改他人评论的是实例管理员。这与 GitHub（Moderate+ 可改他人评论、Write+ 可删）和 Gitea（issues 单元写权限可改他人评论）都不同。

### 3.4 失败语义

【官方要求】GitLab 官方状态码表（[Troubleshooting the REST API](https://docs.gitlab.com/api/rest/troubleshooting/)）：

| 码        | 官方含义（摘）                                     |
| --------- | -------------------------------------------------- |
| 400       | 缺必填属性（如没给 issue 标题）或属性校验失败      |
| 401       | 未认证；**部分端点在已认证但权限不足时也返回 401** |
| 403       | 请求不被允许（如无权删除项目）                     |
| 404       | 资源访问不到：ID 找不到，**或用户无权访问该资源**  |
| 409       | 冲突资源已存在                                     |
| 422       | 实体无法处理                                       |
| 429       | 超出应用限流，按 `Retry-After` 头等待              |
| 500 / 503 | 服务端错误 / 过载                                  |

【官方要求】改 issue 端点默认限流每用户每分钟 1,200 次（feature flag 控制），超额返回 `429 Too Many Requests`。来源：[Issues API「Update an issue」](https://docs.gitlab.com/api/issues/)。

【官方要求】**GitLab 的 404 与 401 都混合了「不存在 / 无权限」语义**，不能单靠状态码区分「票不存在」和「没权限看」——这也是本仓库在 GitLab 侧用 stderr 文本 `/404 Not Found|404 page not found|Not Found/i` 兜底识别「票不存在」的原因（`src/adapters/gitlab/detail.ts:L34`）。

---

## 4. Gitea（tea CLI + Swagger API）

### 4.1 CLI 能力

【官方要求】`tea issues edit <idx>` 支持：`--title/-t`、`--description/-d`、`--description-file`（`'(- for stdin)'`）、`--set-assignees`、`--add-assignees/-a`、`--remove-assignees`、`--add-labels/-L`、`--remove-labels`。来源：本机 `tea issues edit --help`（tea 0.16.0）。

【官方要求】`tea issues` 下**没有**评论子命令（COMMANDS 只有 `list` / `create` / `edit` / `reopen` / `close`）；评论在顶层 `tea comments`：`add`（`tea comments add <idx> [body]`，或 `-d/--description`）、`list`、`edit`（`tea comments edit <comment id> [new body]`）、`delete`（`tea comments delete <comment id>...`）。来源：本机 `tea issues --help`、`tea comments --help`、`tea comments add|edit|delete --help`。

【官方要求】`tea api` 支持 `-X/--method`、`-f/--field`、`-F/--Field`（`@file` / `@-` 读 stdin）、`-d/--data`（原始 JSON，`@file` / `@-`）、`--include`；`--include` 的说明是「Include HTTP status and response headers in output (written to stderr)」。来源：本机 `tea api --help`。

### 4.2 API 能力

| 动作                          | 端点                                            | 方法   | 请求体                                                                                    | Swagger 列出的响应码        |
| ----------------------------- | ----------------------------------------------- | ------ | ----------------------------------------------------------------------------------------- | --------------------------- |
| 改标题 / 正文 / 状态 / 分配人 | `/repos/{owner}/{repo}/issues/{index}`          | PATCH  | `EditIssueOption`：`title`、`body`、`state`、`assignees`、`milestone`、`content_version`… | 201 / 403 / 404 / 412 / 423 |
| 发评论                        | `/repos/{owner}/{repo}/issues/{index}/comments` | POST   | `CreateIssueCommentOption`：`body`                                                        | 201 / 403 / 404 / 423       |
| 改评论                        | `/repos/{owner}/{repo}/issues/comments/{id}`    | PATCH  | `EditIssueCommentOption`：`body`                                                          | 200 / 204 / 403 / 404 / 423 |
| 删评论                        | `/repos/{owner}/{repo}/issues/comments/{id}`    | DELETE | —                                                                                         | 204 / 403 / 404             |

来源：gitea.com 实例的 Swagger（`https://gitea.com/swagger.v1.json`，版本 `29.0.0+dev-160-g55186ca39b`，2026-12-01 读取）。旧路径 `/repos/{owner}/{repo}/issues/{index}/comments/{id}` 的 PATCH / DELETE 在 Swagger 里标为 `deprecated`，且 `index` 参数「this parameter is ignored」。

【官方要求】Gitea 支持**乐观锁**：「Pass `content_version` to enable optimistic locking on body edits. If the version doesn't match the current value, the request fails with 409 Conflict.」来源：同上 Swagger 的 `issueEditIssue` 描述。

### 4.3 权限

【官方要求】改工单：`if !issue.IsPoster(ctx.Doer.ID) && !canWrite { ctx.Status(http.StatusForbidden) }`，其中 `canWrite = ctx.Repo.Permission.CanWriteIssuesOrPulls(issue.IsPull)`——**工单作者本人或对 issues 有写权限的人**可以改标题与正文。来源：[`routers/api/v1/repo/issue.go` 的 `EditIssue`](https://github.com/go-gitea/gitea/blob/d25a2dcaf8655922ef5782b780cdcc351ce68990/routers/api/v1/repo/issue.go#L670-L681)。

【官方要求】改标题与改正文的触发条件不同：`if len(form.Title) > 0` 才改标题（**空标题被忽略，不报错**）；`if form.Body != nil` 才改正文（传空串即清空正文）。来源：同上 `L692-L712`。

【官方要求】发评论：`CreateIssueComment` 只检查「被拉黑的用户」与「工单是否被锁定」（`isIssueLockedForDoer`），没有额外的最低角色检查；路由层要求 `reqToken()`（必须带令牌）。来源：[`routers/api/v1/repo/issue_comment.go` 的 `CreateIssueComment`](https://github.com/go-gitea/gitea/blob/d25a2dcaf8655922ef5782b780cdcc351ce68990/routers/api/v1/repo/issue_comment.go#L315-L370)、[`routers/api/v1/api.go` 的路由注册](https://github.com/go-gitea/gitea/blob/d25a2dcaf8655922ef5782b780cdcc351ce68990/routers/api/v1/api.go#L1641-L1643)。

【官方要求】改 / 删评论：`CanSelfChangeOrAccessContent(doer, perm, issue, posterID, perm.AccessModeWrite)`，源码注释写明规则：「If the doer is the content poster, then the doer can access the content if they have read access to issues. If the doer is not the content poster, then the doer can access the content if they have the required access mode… If the issue is locked, then the doer can only access the content if they have write access.」——即**评论作者本人（只需读权限）或对 issues 单元有写权限的人**可以改；不满足则 403。来源：[`services/issue/issue.go`](https://github.com/go-gitea/gitea/blob/d25a2dcaf8655922ef5782b780cdcc351ce68990/services/issue/issue.go#L330-L349) 与 [`routers/api/v1/repo/issue_comment.go` 的 `editIssueComment`](https://github.com/go-gitea/gitea/blob/d25a2dcaf8655922ef5782b780cdcc351ce68990/routers/api/v1/repo/issue_comment.go#L521-L553)。

### 4.4 失败语义

【官方要求】**`tea api` 对非 2xx 仍然返回成功**：实现里 `resp, err := client.Do(...)` 之后只打印状态行与响应头（`--include` 时写 stderr）、把响应体复制到 stdout，然后 `return nil`；只有网络层错误（`err != nil`）才返回错误。来源：[`cmd/api.go`](https://gitea.com/gitea/tea/raw/commit/397e6300ec93937b7745ebcc19b95ca9cb30568b/cmd/api.go)（`runApi` 函数）。

【本仓库】因此 Gitea 适配器的状态判定完全依赖解析 stderr 的状态行：`STATUS_LINE = /^HTTP\/\S+\s+(\d{3})/m`，没有状态行时按 200 处理（`src/adapters/gitea/parse.ts:L44-L46`、`L126-L131`）。

【官方要求】Gitea 的 404 混合「不存在」与「不可见」：`getRepoIssueByIndexForDoer` 在无读权限时调用 `ctx.APIErrorNotFound()`。来源：[`routers/api/v1/repo/issue.go`](https://github.com/go-gitea/gitea/blob/d25a2dcaf8655922ef5782b780cdcc351ce68990/routers/api/v1/repo/issue.go#L956-L968)。

【本仓库】Gitea 侧 401 / 403 被合并成同一个错误码 `tea-unauthenticated`（「tea 未登录该实例或令牌已失效」），**没有单独的无权限语义**（`src/adapters/gitea/shared.ts:L116-L130`）。这是本仓库当前把「没权限」与「没登录」混在一起的地方。

---

## 5. 横向对比

### 5.1 语义是否等价：不等价

【推断】把三个后端按「面板要做的四件事」对齐：

| 能力            | GitHub                                                                | GitLab                                                                   | Gitea                                                             | 是否等价                                                                           |
| --------------- | --------------------------------------------------------------------- | ------------------------------------------------------------------------ | ----------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| 改标题          | `gh issue edit --title` / PATCH `title`                               | `glab issue update --title` / PUT `title`                                | `tea issues edit --title` / PATCH `title`                         | ✅ 等价（CLI 都能一条命令搞定）                                                    |
| 改正文          | `gh issue edit --body/--body-file` / PATCH `body`                     | `glab issue update --description/--description-file` / PUT `description` | `tea issues edit --description/--description-file` / PATCH `body` | ✅ 等价（字段名不同：GitLab 是 `description`）                                     |
| 发表评论        | `gh issue comment --body/--body-file` / POST comments                 | `glab issue note --message`（无文件输入）/ POST notes                    | `tea comments add <idx> [body]`（或 `-d`）/ POST comments         | ⚠️ 基本等价，但 GitLab 的 CLI **没有从文件读评论正文**的入口，tea 的正文是位置参数 |
| 改 / 删指定评论 | ❌ CLI 只有 `--edit-last` / `--delete-last`；REST 用数字 `comment_id` | ❌ CLI 无；REST 用 `note_id`                                             | ✅ CLI `tea comments edit/delete <id>`；REST 用 `id`              | ❌ **不等价**：只有 Gitea 的 CLI 覆盖                                              |

【推断】不对称点清单：

1. **评论的编辑 / 删除**：只有 Gitea 的 CLI 够用；GitHub 只能改自己的最后一条；GitLab 完全不能。
2. **字段名**：GitLab 正文叫 `description`，其余两家叫 `body`；GitLab 评论叫 note，其余叫 comment。
3. **评论正文的输入方式**：GitHub 有 `--body-file`，GitLab 只有 `--message`（无文件输入），tea 用位置参数或 `-d`。
4. **评论正文的归一化**：GitLab 会在保存前去 quick actions、去 `\r`、去尾空白，回读可能与发出不一致；GitHub / Gitea 无此行为（【官方要求】GitLab Notes API；另两家的等价行为**未找到**官方说明）。
5. **评论身份**：GitHub REST 用数字 `comment_id`、GraphQL 用 node id；GitLab 用数字 `note_id`；Gitea 用数字 `id`。而 `gh issue view --json comments` 返回的是 GraphQL node id（实测形状：`{"id":"IC_kwDODKw3uc5mifNR","url":"...#issuecomment-1720316753","body":...,"author":{...},"createdAt":...}`），**不能直接当 REST 的 `comment_id` 用**；要拿数字 id 得走 `GET /repos/{owner}/{repo}/issues/{issue_number}/comments`（该端点返回 `id` 为整数的 Issue Comment 列表）。
6. **乐观锁**：只有 Gitea 提供 `content_version`（版本不匹配 → 409）；GitHub / GitLab 没有等价字段。
7. **改别人的评论**：GitHub（Moderate+ 可改、Write+ 可删）、Gitea（issues 写权限可改可删）、GitLab（**只有作者本人或实例管理员**）差别很大。
8. **标签 / 分配人的静默丢弃**：GitHub 对无 push 权限的用户「silently dropped」，而 Triage 角色恰好「能编辑 issue 但改不了标签」——本仓库现有的标签写路径在 Triage 账号下会出现「命令成功但没生效」。

### 5.2 CLI 落点 vs API 落点

【推断】依据能力覆盖、权限粒度、错误可读性三条：

| 动作            | 建议落点                                          | 依据                                                                                                            |
| --------------- | ------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| 改标题          | **CLI**                                           | 三家 CLI 都支持；一条命令一个语义；错误信息由 CLI 直接给出                                                      |
| 改正文          | **CLI**                                           | 同上；三家都有文件输入入口，避免长正文走命令行参数                                                              |
| 发表评论        | **CLI**                                           | 三家都能一条命令发出；`gh issue comment --body-file` / `glab issue note --message` / `tea comments add -d` 足够 |
| 改 / 删指定评论 | **API**（GitHub / GitLab），**CLI 可用**（Gitea） | GitHub CLI 只能 `--edit-last`、GitLab CLI 无此能力；要按 id 定位评论必须走 REST；Gitea 已可直接用 CLI           |

【推断】**只用 CLI 的代价**：拿不到稳定的评论 id（GitHub 的 node id 与 REST 的 `comment_id` 不是一回事；GitLab 的 `note_id` 根本没有 CLI 出口；只有 Gitea 的 `tea comments list/edit` 能按 id 操作），也拿不到结构化的 HTTP 状态码（GitHub / GitLab 的 CLI 只给退出码与 stderr 文本；tea 的 `tea api` 更是退出 0）。

【推断】**只用 API 的代价**：要绕开三个 CLI 的封装差异（GitHub `gh api --method PATCH -f title=`；GitLab `glab api --method PUT -f title=`；Gitea `tea api --method PATCH -f title=`），并自己处理「响应体在 stdout、状态行在 stderr」这类差异；同时会丢掉 GitHub CLI 提供的 `@me` 之类的便利（但这不适用于标题 / 正文 / 评论）。

【本仓库】现状是**混合**的：详情读取在 GitLab / Gitea 走 API（`glab api` / `tea api --include`）、在 GitHub 走 `gh issue view --json`；变更三类全走 CLI（`src/adapters/github/detail.ts`、`src/adapters/gitlab/detail.ts`、`src/adapters/gitea/detail.ts`）。删除则按后端分别落到 `gh issue delete --yes` / `glab api --method DELETE` / `tea api --method DELETE`（`src/adapters/README.md` 的能力表）。

### 5.3 哪些能力进 `DetailCapabilities`

【推断】依据现有能力位的设置方式（`withCapabilities` 一次性算好、客户端只读、位为 false 即隐藏控件）：

**适合进能力位的（后端之间有真实的布尔差异）**：

- `title`（改标题）：三个远端后端都支持，本地 Markdown 不支持 → 与现有 `labels` / `assignees` / `state` 同构，一个位即可。
- `body`（改正文）：同上。
- `comment`（发表评论）：同上。
- 若要做「编辑 / 删除评论」，需要**两个独立位**（如 `commentEdit` / `commentDelete`），因为三家的能力面不同：Gitea 全有；GitHub 改得了但 CLI 只能改最后一条；GitLab 只有作者本人能改。**这三个后端的可编辑集合在同一个后端内部也是随评论作者变化的**（GitHub / GitLab / Gitea 都区分「自己的评论」与「别人的评论」），所以位只能表达「这个后端支持这类操作」，不能表达「当前这条评论能不能改」——后者必须按评论逐条判定。

**必须按后端硬编码分支的**：

- 字段名映射（`body` ↔ `description`）与命令参数名（`--body` / `--description` / `--title`）：属于 adapter 内部，不该上浮到能力位。
- 「评论正文归一化」（GitLab 会改写）、「乐观锁」（Gitea 的 `content_version`）、「空标题被忽略」（Gitea 的 `len(form.Title) > 0`）：都是后端语义差异。
- 「Triage 角色能改标题正文但标签被静默丢弃」（GitHub）：这是权限维度，不是能力维度；本仓库现有能力位表达的是「后端有没有这项能力」，不是「当前用户能不能用」，因此不宜硬塞进能力位。

【推断】跨仓库只读详情（`readOnly`）已经让所有写位一起为 false（`src/host/ticket-service.ts:L333-L350`），新增的位应沿用同一处理。

### 5.4 面板侧新增写通道的既有约束

【本仓库】只列约束，不给设计稿：

1. **协议层要同时改三处**：`src/protocol/tracker.ts` 的 `TicketPatch` 与 `TicketUpdateParams`、core 侧同形状的 `src/core/ticket.ts:L181-L191`、宿主 `src/host/ticket-service.ts:L63-L68` 的 `PATCH_KEYS` 白名单与 `readPatch`（`:L363-L391`）的逐字段解析——**任何新字段不加进 `PATCH_KEYS` 会被 `readPatch` 判为形状非法而整次拒绝**。
2. **补丁语义是「属性期望最终状态」**（`src/protocol/tracker.ts:L477-L481`），而**评论是新增对象，没有「最终状态」可表达**；把评论塞进 `TicketPatch` 会破坏这个语义，需要独立形状（独立 RPC 方法，或补丁里带一个「新增一条评论」的载荷）。
3. **`ticket.update` 一次只带一份补丁**，且现有适配器都是「先读后写」（`planSetChange` + 当前值），所以一次改标题 + 一次改正文会是两轮读 + 两轮写。
4. **写后不乐观更新**：`useTicketMutation.apply` 成功后并行 `getDetail` + `refresh`（`src/client/ticket-detail-hooks.ts:L249-L314`）；详情缓存以 `updatedAt` 为有效性键（`src/client/detail-cache.ts`），换票 / 重读路径各有一次作废逻辑（`src/client/ticket-detail-hooks.ts:L154-L217`）。
5. **列表快照只同步列表级字段**：宿主 `syncCachedTicket` 只把 `labels` 与 `state` 写回本地快照缓存，**分配人、标题、正文都不进列表快照**（`src/host/ticket-service.ts:L292-L310`）；改了标题后，列表行的标题要等下一次 `refresh` 才同步。
6. **能力位由宿主算、客户端只读**：新增能力位要在 `src/protocol/tracker.ts:L426-L442` 加位，并在 `withCapabilities`（`src/host/ticket-service.ts:L332-L351`）给值；客户端的 `unsupportedActions`（`src/client/ticket-detail-fields.tsx:L383-L391`）与文案表（`src/client/messages.ts:L477-L481`）要同步，否则「缺能力」的一句话说明会漏项。
7. **本地 Markdown 后端必须全部为 false**：它不实现 `updateTicket`，能力位天然为 false；`docs/local-issues.md:L1-L40` 明确「只读扫描，不创建、不改写任何文件」，新增写通道不得为它开洞。
8. **跨仓库详情只读**：`ticket.get` / `ticket.update` 都对 `repository !== undefined` 直接返回 `capability-unsupported`（`src/host/ticket-service.ts:L108-L111`、`L155-L158`）。
9. **评论身份目前没有通道**：`TicketComment` 只有 `author` / `body` / `createdAt`（`src/protocol/tracker.ts:L416-L421`）；Gitea 的解析读了服务端 `id` 但只用于去重（`src/adapters/gitea/detail.ts:L295-L303`），GitLab 的 notes 解析没取 id（`src/adapters/gitlab/detail.ts:L264-L286`），GitHub 的 `gh issue view --json comments` 给的是 GraphQL node id。要「维护指定评论」，三个后端的评论 id 都要进协议与解析。
10. **错误码集合是封闭的**：`TrackerErrorCode`（`src/core/tracker-error.ts:L7-L19`）与 `ERROR_CODES`（`src/protocol/tracker.ts:L593-L611`）是两份并列的封闭清单；新增语义（如「无权限但已登录」）要么复用 `fetch-failed` 携带后端诊断，要么同时扩两份清单 + `src/client/error-text.ts` 的文案表。

---

## 6. 长度与非空限制（逐个核实）

| 后端   | 标题                                                                           | 正文 / 描述                                                                                             | 评论                                               | 依据                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| ------ | ------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------- | -------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| GitHub | **官方 REST 文档与官方 OpenAPI 都没有给出上限**                                | 同左                                                                                                    | 同左                                               | [REST issues](https://docs.github.com/en/rest/issues/issues) 的 `title` / `body` 参数只有「The title of the issue.」这类说明；官方 OpenAPI（`github/rest-api-description`）的 issue schema 也没有 `maxLength`                                                                                                                                                                                                                                            |
| GitLab | **255**（`TITLE_LENGTH_MAX`，且 `presence: true` 即不可为空）                  | 描述**限 1,048,576 字符**（文档）；模型侧按 `description_and_note_max_size` 的**字节数**校验，默认 1 MB | 评论正文**限 1,000,000 字符**（文档）；`body` 必填 | [`app/models/concerns/issuable.rb:L35,L82,L85`](https://gitlab.com/gitlab-org/gitlab/-/blob/2a56ddd073ba471c010a59c1f5438a56fcf27729/app/models/concerns/issuable.rb#L35)、[`app/models/application_setting.rb:L1115`](https://gitlab.com/gitlab-org/gitlab/-/blob/2a56ddd073ba471c010a59c1f5438a56fcf27729/app/models/application_setting.rb#L1115)、[Issues API](https://docs.gitlab.com/api/issues/)、[Notes API](https://docs.gitlab.com/api/notes/) |
| Gitea  | **Swagger 与源码都没有长度校验**；标题列在 DB 层是 `name` 列（字符串默认列宽） | 无校验（`ChangeContent` 只做拉黑检查）                                                                  | 无校验                                             | [Swagger `EditIssueOption`](https://gitea.com/api/swagger)、[`services/issue/issue.go` 的 `ChangeTitle`](https://github.com/go-gitea/gitea/blob/d25a2dcaf8655922ef5782b780cdcc351ce68990/services/issue/issue.go#L103-L144)、[`services/issue/content.go`](https://github.com/go-gitea/gitea/blob/d25a2dcaf8655922ef5782b780cdcc351ce68990/services/issue/content.go)                                                                                    |

【官方要求】非空约束：GitLab 的 `validates :title, presence: true` 明确标题不可为空；GitHub 的 REST 文档在 `title` 上没有 required 标记（PATCH 时可选）；Gitea 的 PATCH 只有 `len(form.Title) > 0` 才生效（空标题被忽略）。

【官方要求】GitLab 的评论 `body` 在 PUT 时是**可选**（`optional :body, type: String, allow_blank: false`），也就是说不能传空串；创建时 `body` 必填。

---

## 7. 本机 CLI 版本与登录状态

【默认行为】本机实测（2026-12-01，只读检查，未触发任何登录流程）：

| CLI    | 版本                                   | 登录状态                                                                                                                                                                                                                                                                                           |
| ------ | -------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `gh`   | 2.102.0（2026-09-30）                  | 已登录 github.com，账号 `cnzgray`，token 在 keyring，scope：`admin:public_key`、`delete_repo`、`gist`、`read:org`、`repo`；Git 操作走 ssh                                                                                                                                                          |
| `glab` | 1.126.0（4dd0d32d1）                   | 已配置 `gitlab.chyait.top`（https + ssh 两种协议、REST 端点 `https://gitlab.chyait.top/api/v4/`、token 在系统 keyring），但 **API 调用当前失败**：`oauth2: cannot fetch token: 502 Bad Gateway`，`glab auth status` 报「could not authenticate to one or more of the configured GitLab instances」 |
| `tea`  | 0.16.0（golang 1.27.1，go-sdk v1.2.0） | 两个登录：`xpow`（`https://git.xpow.site`，用户 `zgray`）、`chyait`（`https://gitea.chyait.top`，用户 `zbzhang`）                                                                                                                                                                                  |

来源：`gh --version` / `gh auth status`、`glab --version` / `glab auth status`、`tea --version` / `tea login list` 的本机输出。

【本仓库】与本机环境相关的既有事实：宿主执行器为 `gh` / `glab` / `tea` 准备了 Homebrew 绝对路径兜底，因为桌面端从 Finder 启动时 PATH 只有系统目录（`src/host/subprocess-runner.ts:L20-L26`）；并对 `glab` 关闭遥测与更新检查（`GLAB_SEND_TELEMETRY=false`、`GLAB_CHECK_UPDATE=false`），因为实测每次调用多花 120–170 ms（`src/host/subprocess-runner.ts:L37-L44`）。仓库的 `src/adapters/README.md` 还写明 GitLab 适配器要求 `glab >= 1.126`。

---

## 8. 未找到与限制

- **GitHub 的标题 / 正文 / 评论长度上限没有官方出处**：REST 文档的 `title` / `body` 参数说明、官方 OpenAPI（`github/rest-api-description` 的 `api.github.com.json`）都没有 `maxLength`；在 `github/docs` 仓库里搜 `"65536 characters"` 与 `"256 characters"` 命中的都是无关文件（Actions runner 脚本与 release notes）。**因此本笔记不给出 GitHub 的长度数字**。同样地，「GitHub issue body 上限 65536」「标题 256」这类说法在本次调研中**没有一手出处**，未采纳。
- **GitHub 是否把「无可见权限」折叠成 404，没有官方明文**：REST 文档只写「404 - Resource not found」，不像 GitLab 的状态码表那样明确写「或用户无权访问」。因此「404 = 不存在或无权限」这条判据在 GitHub 上**不成立为官方事实**。
- **GitHub 的「Triage 角色能编辑 issue」与角色表「改别人标题正文要 Moderate+」的关系没有官方解释**：两处都是官方原文，但合起来的精确边界（例如 Triage 改 issue 作者本人开的票到底允许到哪一步）未找到明文。
- **GitLab 的评论编辑权限缺文档表述**：官方权限表只有「Leave comments」一行，没有「Edit others' comments」；结论来自源码 `app/policies/note_policy.rb`（作者本人 + 实例管理员），未找到对应的官方文档段落。GitLab 是否允许项目 Maintainer 编辑他人评论也未在文档中确认。
- **GitLab 对「Guest 能否创建 issue」的两处说法不一致**：角色描述把「create issues」写在 Reporter 一行，权限表的「Create issues」却给 Guest 也打勾；本笔记按权限表记为 Guest 可建，但未找到解释该差异的官方条文。
- **GitLab 的「Guest 能否编辑自己创建的 issue」未核实**：权限表「Edit issues」一行 Guest 为 ✗，但没有找到说明「作者本人是否有例外」的官方条文。
- **Gitea 的标题 / 正文 / 评论长度上限未找到官方来源**：Swagger 无 `maxLength`，源码无校验；`Issue.Title` 映射到 DB 的 `name` 列（xorm 标签 `xorm:"name"`），其实际列宽取决于数据库与迁移，未逐项核实，因此不给出数字。
- **Gitea 的 412 / 423 语义未查**：Swagger 在 issue 与 comment 端点上列出 412 与 423，但本次没有定位到官方对这两个码的说明。
- **glab / tea 各子命令的退出码没有逐条核实**：本次只确认了 gh 的退出码表（0/1/2/4/8）与 tea `api` 对 4xx 退出 0 的实现；`glab issue update` / `glab issue note` / `tea issues edit` / `tea comments add` 失败时的具体退出码未验证。
- **`gh issue comment --edit-last` 的确切语义未读到源码**：「编辑当前用户的最后一条评论」来自本机 `--help` 文本；它在多评论、跨作者、并发场景下的具体选取规则未核实。
- **`gh api` / `glab api` / `tea api` 传长正文时的命令行长度限制未核实**；本仓库的执行器不经 shell，长文本走参数是否会在某些系统上触到 `ARG_MAX` 未做验证。
- **本机 `glab` 当前对 `gitlab.chyait.top` 的 API 调用失败（502）**，因此本次**没有**在真实 GitLab 实例上验证任何写入命令的实际行为；GitLab 的行为结论全部来自官方文档与官方源码。
- **没有在真实仓库上执行任何写操作**，因此三个后端在「标题超长 / 正文超长 / 评论超长」时**实际返回什么**没有实测证据；GitHub 与 Gitea 的长度限制条目因此是空的（见第 6 节）。
- **面板侧的「外层保存 / 取消」形态在本仓库不存在**（第 1.3 节）：这是对工单前提的**事实修正**，不是遗漏；若 #66 的交互要求是批量提交，需要先决定是沿用现有的「改一下发一次」还是引入新的批量提交形态，这属于产品决策，本笔记不代做。
- **GitHub GraphQL 侧（`UpdateIssueInput` / `AddComment` / `UpdateIssueComment` / `DeleteIssueComment`）的字段与权限本次只查了 REST**；面板若走 `gh api graphql`，需要单独核对 GraphQL 的输入类型与错误形态。
