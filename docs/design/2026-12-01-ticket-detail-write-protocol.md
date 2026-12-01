# 工单详情写入：协议形状与提交形态（#66）

> 面向对象：工单 [#66](https://github.com/cnzgray/dsh-mattpocock-workflow/issues/66) 的协议形状决策——新增评论是否独立于 `TicketPatch`、评论 id 如何进协议、能力位加哪几位、提交形态沿用即时提交还是改批量。
> 日期：2026-12-01。
> 依据：[`docs/research/2026-12-01-ticket-title-body-comment-write-backends.md`](../research/2026-12-01-ticket-title-body-comment-write-backends.md)（三后端写入能力边界）与当前 `Tracker` / 协议 / 宿主 / 客户端实现。
> 术语：设计词用**模块 / 接口 / 实现 / 接缝 / 适配器 / 深度 / 杠杆 / 局部性**；领域词用**工单详情、详情能力位、变更补丁**（`GLOSSARY.md`）。

---

## 1. 结论

| 问题                   | 决策                                                                               | 一句话理由                                                                                                      |
| ---------------------- | ---------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| 新增评论是否独立于补丁 | **独立**：新增 RPC `ticket.comment` 与可选 `Tracker.createComment`                 | 补丁只表达属性最终状态；评论是追加事件，放进补丁既破坏语义，又让重试变成重复发帖                                |
| 评论 id 如何进协议     | `TicketComment.id: string \| null`，后端原生 id 字符串化、不透明                   | 三个远端后端都有稳定 id，但类型不同（GitHub 是 GraphQL node id，GitLab / Gitea 是数字）；本地 Markdown 没有身份 |
| 能力位加哪几位         | 恰好三位：`title`、`body`、`comment`                                               | 标题 / 正文是属性写能力，评论是独立写能力；不预留尚不存在的评论改 / 删位                                        |
| 提交形态               | **沿用即时提交**：标题 / 正文各自「编辑 → 保存」发一次请求，评论独立发布；不做批量 | 三个后端都没有跨字段事务；批量保存只能制造原子性假象，并迫使回执形状升级为部分成功                              |

一句话概括接缝变化：**属性写继续走 `TicketPatch`，事件写新开一条方法；能力位只表达后端支持面，不表达逐条评论的权限。**

---

## 2. 现状与约束

- **适配器接缝**：`Tracker`（`src/core/ticket.ts`）的写能力全是可选方法。`updateTicket` 存在即支持属性写；本地 Markdown 只实现 `fetchDetail`，没有任何写方法。
- **补丁语义**：`TicketPatch` 表达「属性期望最终状态」，字段省略即不改；`ticket.update` 一次只带一份补丁，回执只有 `{ applied: true }`，界面随后重读详情，不做乐观更新。
- **能力位**：`DetailCapabilities` 由宿主 `withCapabilities` 统一计算，客户端只读。现有 `labels` / `assignees` / `state` 三个位共享同一个判据 `writable = !readOnly && tracker.updateTicket !== undefined`；`delete` 单独按权限查。
- **降级方式**：位为 false 时控件**不渲染**，属性条下用一句话说明「哪个后端、缺哪项能力」。工单正文里写的「禁用控件」是研究前的假设，实现按既有做法保持「不渲染 + 说明」，与标签 / 分配人 / 状态一致。
- **只读边界**：跨仓库详情（`repository !== undefined`）只读，`ticket.update` / `ticket.delete` 在宿主直接拒绝；本地 Markdown 全部写位为 false。
- **客户端写入口**：`useTicketMutation.apply(patch)` 是唯一写入口；成功后并行重读详情 + 刷新列表快照，`busy` 期间所有写控件禁用。
- **评论现状**：`TicketComment` 只有 `author` / `body` / `createdAt`；Gitea 的解析读了服务端 `id` 但只用于分页去重，GitLab 的 notes 解析没取 id，GitHub 的 `gh issue view --json comments` 给的是 GraphQL node id 但没进协议。

---

## 3. 决策一：新增评论独立于 `TicketPatch`

**选：独立。** 标题和正文进 `TicketPatch`（它们是属性的最终状态），评论不进；评论走自己的 RPC 与自己的可选适配器方法。

```ts
RPC_METHODS.ticketComment = 'ticket.comment'

export interface TicketCommentParams extends TicketDetailParams {
  readonly body: string
}

export interface TicketCommentResult {
  readonly created: true
}

// core Tracker
createComment?: (
  workspaceRoot: string,
  reference: TicketReference,
  body: string,
) => Promise<void>
```

理由：

1. **语义**：补丁是「设成什么」，评论是「追加一条」。混在一起，接口必须额外解释顺序（先改正文还是先发评论）与幂等性（同一份补丁重试两次会怎样）。
2. **重试安全**：RPC 没有请求 id，也没有自动重试。属性补丁是幂等的（再设一次同样的最终状态无害）；带评论的补丁不幂等，重试就是重复发帖。独立方法把不可重试的动作显式隔离出来。
3. **部分失败**：如果 `ticket.update` 同时带属性和评论，回执 `{ applied: true }` 无法表达「属性成功、评论失败」。独立方法各给各的回执（`{ applied: true }` / `{ created: true }`），客户端按实际结果决定保留哪些草稿。
4. **能力独立**：`createComment` 是独立可选方法，`comment` 位因此可以独立于 `updateTicket`——一个后端可以只会发评论、不会改属性，反之亦然；把评论塞进补丁会把两个能力绑死。
5. **回执语义**：两件事的回执动词本来就不同（applied / created），合并会得到一个含混的结果形状。

**被否**：`TicketPatch.comment?: string`；`ticket.update` 带一个补丁之外的 `comment` 字段。两者都保留了一次 RPC 内两种动作的混合语义，且都需要新的部分成功回执。

---

## 4. 决策二：评论 id 进 `TicketComment`

**选：`TicketComment.id: string | null`，后端原生 id 字符串化，调用方按不透明标识使用。**

```ts
export interface TicketComment {
  /** 后端原生稳定 id（字符串化，不透明）；本地 Markdown 段落没有身份，为 null。 */
  readonly id: string | null
  readonly author: string | null
  readonly body: string
  readonly createdAt: string | null
}
```

理由与不变量：

- **为什么是 string**：GitHub 的 `gh issue view --json comments` 给的是 GraphQL node id（如 `IC_kwDODKw3uc5mifNR`），GitLab / Gitea 给数字。协议是叶子，不按后端分叉；适配器把数字 `String()`，GitHub 保留原字符串。
- **为什么可空**：本地 Markdown 的评论按段落解析，没有服务端身份；用段落序号伪造 id 会在编辑、插入、删除后漂移。`null` 如实表达「没有稳定身份」，界面退回现有的 `作者:时间:序号` key。
- **作用域**：id 只在「后端实例 + 仓库 + 这张票」内唯一；跨票、跨仓库不承诺可比。调用方不得解析 id 的内部格式。
- **稳定性**：同一评论在多次详情读取之间必须保持同一个 id。GitHub node id、GitLab note id、Gitea comment id 都满足。
- **不回传新建评论对象**：`ticket.comment` 只回 `{ created: true }`，新评论由界面重新读取详情获得，与现有「写后重读、不乐观更新」一致。返回新建评论会逼三个适配器各解析一份创建响应，而且 GitLab 会在服务端归一化正文（去 quick actions、去尾空白），回传的 body 可能与用户发出的不同，界面还得再读一次。
- **未来改 / 删评论**：方法可以直接接收这个 id，不需要改 `TicketComment`。GitHub 的 node id 适用于 GraphQL mutation；若将来改走 REST（要数字 `comment_id`），由适配器更换读取通道，协议里的 id 仍然不透明。**本票不加** `commentEdit` / `commentDelete` 位：没有对应 UI，且研究已证明三家的逐条权限不等价，后端级能力位回答不了「这一条能不能改」。

适配器落点：

| 后端          | id 来源                                    | 解析动作                       |
| ------------- | ------------------------------------------ | ------------------------------ |
| GitHub        | `comments[].id`（GraphQL node id）         | `readOptionalString(entry.id)` |
| GitLab        | `notes[].id`（数字，system note 已被过滤） | 数字 → `String()`              |
| Gitea         | `comments[].id`（数字，已读但只用于去重）  | 数字 → `String()`              |
| 本地 Markdown | 无                                         | 恒为 `null`                    |

---

## 5. 决策三：能力位加三位

**选：只加 `title`、`body`、`comment`，不加评论改 / 删位。**

```ts
export interface DetailCapabilities {
  /** 能否修改标题。 */
  readonly title: boolean
  /** 能否修改正文。 */
  readonly body: boolean
  /** 能否发表评论。 */
  readonly comment: boolean
  readonly labels: boolean
  readonly assignees: boolean
  readonly state: boolean
  readonly link: boolean
  readonly delete: boolean
}
```

宿主计算：

```ts
const writable = !readOnly && tracker.updateTicket !== undefined
const commentable = !readOnly && tracker.createComment !== undefined
const capabilities: DetailCapabilities = {
  title: writable,
  body: writable,
  comment: commentable,
  labels: writable,
  assignees: writable,
  state: writable,
  link: detail.url !== null,
  delete: !readOnly && canDelete,
}
```

理由：

- **沿用逐动作位**：现有 `labels` / `assignees` / `state` 已经是一位一个控件；UI 按位决定渲染与缺席说明。新增三个位保持同一套降级契约，不引入「一个大 edit 位 + 客户端再拆」的反向耦合。
- **标题 / 正文共用一个判据**：两者都是 `TicketPatch` 字段，由同一个 `updateTicket` 实现。接口契约因此规定：**实现 `updateTicket` 就必须支持补丁里的全部字段**；只支持一部分的后端不应实现该方法，否则位会撒谎。三个远端适配器在同一次改动里补齐全部字段。
- **评论独立判据**：`comment` 只看 `createComment` 是否存在，与属性写解耦。
- **不加 `commentEdit` / `commentDelete`**：没有消费方；而且「这条评论能不能改」取决于作者身份与仓库角色，属于逐条权限，不是后端能力，位表达不了。等真做评论改 / 删时再加方法、位和逐条判定。

降级文案：`unsupportedActions()` 与 `detail.unsupported.*`（中英两套字典）必须补齐 `title` / `body` / `comment`，否则「缺能力」那句话会漏项。跨仓库详情与本地 Markdown 的六个写位全部为 false。

---

## 6. 决策四：沿用即时提交

**选：即时提交，不做外层「保存 / 取消」。**

- 标题：点编辑 → 输入框 → 保存发一次 `ticket.update`，补丁只带 `{ title }`；取消只丢弃本地草稿，不发请求。
- 正文：同一形态，补丁只带 `{ body }`；空正文是合法值（清空正文）。
- 评论：编辑区 + 发布按钮，发一次 `ticket.comment`；发布成功后重读详情。
- 串行化：沿用现有 `busy` 门——任一写请求在途时，所有写控件禁用，评论与属性写不会并发。

不选批量提交的理由：

1. **后端没有事务**：三个 CLI 都没有跨字段原子写。标题 + 正文 + 评论的「一次保存」实际是 2–3 次远端写；批量按钮会承诺一个不存在的原子性，失败时必须返回「哪些成功、哪些失败」的新回执形状，`{ applied: true }` 表达不了。
2. **同一视图不能有两套提交模型**：标签、分配人、状态已经即时提交；再给标题 / 正文加外层保存，「取消」就无法回滚此前已经落地的即时写，语义是假的。
3. **重试语义不同**：标题 / 正文是幂等的最终状态写；评论不是。把评论留在自己的按钮后面，用户重试属性写不会顺带重复发帖。
4. **协议不需要新信封**：将来若真要做批量 UI，可以一次 `ticket.update` 同时带 `{ title, body }`（补丁本来就允许），再单独调 `ticket.comment`；协议形状不变。**批量的限制在产品层，不在协议层。**

草稿语义：取消只丢弃本地文本，不回滚远端；编辑期间远端被他人改动时按后写覆盖，保存后的重读结果为准——与现有标签编辑的 last-write-wins 一致。

---

## 7. 协议形状（最终）

```ts
// src/protocol/tracker.ts
export const RPC_METHODS = {
  // …现有方法…
  /** 发表一条评论；成功后界面重新读取详情。 */
  ticketComment: 'ticket.comment',
} as const

export interface TicketPatch {
  /** 期望的标题；空白标题由宿主按无效参数拒绝。 */
  readonly title?: string | undefined
  /** 期望的正文；空字符串表示清空正文。 */
  readonly body?: string | undefined
  readonly labels?: readonly string[] | undefined
  readonly assignees?: readonly string[] | undefined
  readonly assignSelf?: boolean | undefined
  readonly state?: TicketState | undefined
}

export interface TicketComment {
  readonly id: string | null
  readonly author: string | null
  readonly body: string
  readonly createdAt: string | null
}

export interface DetailCapabilities {
  readonly title: boolean
  readonly body: boolean
  readonly comment: boolean
  readonly labels: boolean
  readonly assignees: boolean
  readonly state: boolean
  readonly link: boolean
  readonly delete: boolean
}

export interface TicketCommentParams extends TicketDetailParams {
  /** 评论正文；空白正文由宿主按无效参数拒绝。 */
  readonly body: string
}

export interface TicketCommentResult {
  /** 只表明评论已创建；新评论由界面重新读取详情获得。 */
  readonly created: true
}

export interface RpcParamsMap {
  // …现有方法…
  'ticket.comment': TicketCommentParams
}
```

```ts
// src/core/ticket.ts（与协议同形）
export interface TicketPatch {
  readonly title?: string | undefined
  readonly body?: string | undefined
  // …现有字段…
}

export interface TicketComment {
  readonly id: string | null
  readonly author: string | null
  readonly body: string
  readonly createdAt: string | null
}

export interface Tracker {
  // …现有方法…
  /**
   * 可选能力：在工单上发表一条评论。
   *
   * 只追加，不返回新评论；宿主成功后让界面重新读取详情。不实现该能力的后端
   * 没有评论写操作；业务失败抛 TrackerError。
   */
  createComment?: (workspaceRoot: string, reference: TicketReference, body: string) => Promise<void>
}
```

宿主校验（`readPatch` / `ticket.comment`）：

- `PATCH_KEYS` 增加 `title`、`body`；未知字段仍然整次拒绝。
- `title`：字符串且 `trim()` 后非空；原样保存，不裁剪。
- `body`：任意字符串，允许空串（清空正文）。
- 评论 `body`：字符串且 `trim()` 后非空；原样发送。长度不设宿主上限：GitLab 的 255 / 1MB / 1MB 是后端限制，GitHub 与 Gitea 没有官方数字，硬编码会误伤其他后端；后端错误照常映射给界面。
- `ticket.comment` 与 `ticket.update` 一样，遇到 `repository !== undefined` 直接返回 `capability-unsupported`（写 RPC 只按工作区仓库定位，避免改到同号本地票）。

---

## 8. 适配器落点与实现约束

写命令（字段名差异收敛在适配器内）：

| 后端   | 标题 / 正文                                                                          | 评论                                                                                   |
| ------ | ------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------- |
| GitHub | `gh issue edit <n> --title <t>` + 正文走 `--body-file -`（或 `--body`）              | `gh issue comment <n> --body-file -`（或 `--body`）                                    |
| GitLab | `glab issue update <iid> --title <t>` + `--description-file -`（或 `--description`） | `glab issue note <iid> --message <text>`；长正文走 `glab api … -F body=@-` / `--input` |
| Gitea  | `tea issues edit <n> --title <t>` + `--description-file -`（或 `--description`）     | `tea comments add <index> -d <text>`；长正文走 `tea api … -F body=@-`                  |
| 本地   | 无                                                                                   | 无                                                                                     |

实现约束：

1. **先读后写只适用于需要差量的字段**：标签 / 分配人 / 状态要先读当前值；标题 / 正文是最终状态，补丁只含这两项时可以直接发写命令，省掉一次读。适配器可以按补丁字段决定是否预读。
2. **长文本不走 argv**：正文与评论可达 1 MB（GitLab），`ARG_MAX` 是真实风险。`gh` / `glab` / `tea` 的正文文件参数都支持 `-` 读 stdin；执行器当前只声明 `stdin: 'ignore'`（`src/host/dsh-types.ts`、`src/host/subprocess-runner.ts`），实现前要么确认 DSH 子进程服务的 stdin 写入能力并扩展 `CommandRunner`，要么退到临时文件 + `--body-file` / `--description-file` / `-F body=@file`。这是实现的第一步，不是协议的一部分。
3. **GitLab 评论的 CLI 没有文件输入**：`glab issue note` 只有 `--message`。长评论必须走 `glab api` 的 stdin/输入文件通道，或接受 argv 限制；实现时先验证 `glab api -F body=@-` 的实际行为。
4. **错误文案是读向的**：三个 `shared.ts` 的失败文案目前写「读取 … 失败」。新增写路径后要改成不区分读写（如「操作工单失败」）或在调用处带动作名，避免「保存标题失败」显示成「读取工单失败」。
5. **缓存同步**：`syncCachedTicket` 现在只写 `labels` / `state`；标题要一起写进快照库（`SnapshotStore.patchTicket` 扩展 `title`），否则写后刷新失败时列表行还是旧标题。**评论数不在这里加**：宿主不持有计数，评论数由客户端写后的整份 `snapshot.refresh` 收敛；那次刷新失败时下一次刷新修正。
6. **日志**：`TICKET_ACTIONS` 增加 `comment`，只记结果、后端与耗时，不记正文。
7. **不幂等**：评论发布失败后不做自动重试；手动重试可能重复发帖（三个后端都没有幂等键），这是已知限制，界面只在 `busy` 期间挡住重复点击。

---

## 9. 被否方案

| 方案                                        | 结论 | 理由                                                                                            |
| ------------------------------------------- | ---- | ----------------------------------------------------------------------------------------------- |
| `TicketPatch.comment?: string`              | 不选 | 补丁语义从「最终状态」变成「最终状态 + 追加事件」；重试重复发帖；评论能力被 `updateTicket` 绑死 |
| `ticket.update` 带独立 `comment` 字段       | 不选 | 一次 RPC 两种动作；回执无法表达部分成功；客户端仍要区分失败的是哪一半                           |
| 评论创建返回 `TicketComment`                | 不选 | GitLab 服务端归一化正文，回传值未必等于发出值；三个适配器各解析一份创建响应；界面仍要重读       |
| 评论 id 用 `number`                         | 不选 | GitHub 的 node id 是字符串；协议会按后端分叉                                                    |
| 评论 id 用 `{ backend, id }` 复合           | 不选 | 调用方只需要不透明标识；作用域由票与后端实例决定，多一层结构没有消费方                          |
| 独立 `ticket.title` / `ticket.body` RPC     | 不选 | 同一属性写接缝被拆成三个方法；补丁已经能表达最终状态，新增两个方法只增加接口税                  |
| 外层批量保存 `ticket.commit`                | 不选 | 后端无事务；需要新的部分成功回执；与现有即时提交模型冲突                                        |
| 现在就加 `commentEdit` / `commentDelete` 位 | 不选 | 本票没有改 / 删评论的 UI；三后端逐条权限不等价，后端级位回答不了逐条问题                        |

---

## 10. 实现顺序与验收

顺序（同一分支内一次落地，不留半态）：

1. **协议 + core**：`TicketPatch.title/body`、`TicketComment.id`、`DetailCapabilities` 三位、`ticket.comment` 参数 / 回执、`RpcParamsMap`、`Tracker.createComment`。
2. **适配器**：GitHub / GitLab / Gitea 的详情解析补 id，属性写补 title / body，新增评论方法；Markdown 的评论 id 恒为 null。契约夹具与各适配器测试同步更新。
3. **宿主**：`PATCH_KEYS` 与 `readPatch`、`ticket.comment` 分发与校验、`withCapabilities`、快照标题同步、日志动作、错误映射。
4. **客户端**：`PanelClient.commentTicket` 与响应校验、`useTicketMutation` 增加 `comment` 动词（共享 `busy` / 错误 / 写后重读）、标题与正文的字段级编辑器、评论发布区、`unsupportedActions` 与中英文案。
5. **文档**：`GLOSSARY.md` / `GLOSSARY.zh-CN.md` 的「变更补丁」与「详情能力」定义同步扩展（补丁字段加标题 / 正文；能力位加标题写、正文写、评论写）。

验收（测试名描述行为，不写工单号）：

- 宿主：`ticket.update` 接受 `{ title }` / `{ body }`，拒绝空白标题与未知字段，允许空正文；`ticket.comment` 校验正文、拒绝跨仓库、后端无方法时返回 `capability-unsupported`，成功时调用 `createComment` 并回 `{ created: true }`。
- 能力位：可写远端后端三个新位为 true；只有 `updateTicket` 没有 `createComment` 的假后端 `comment` 为 false；本地 Markdown 与跨仓库全部为 false。
- 适配器：详情解析带回评论 id；属性写命令带标题 / 正文；评论命令落到对应 CLI，失败映射成既有错误码。
- 客户端：`commentTicket` 发送 `ticket.comment`；详情校验认识新能力位；位为 false 时编辑器 / 发布区不渲染且缺席说明列出对应动作；发布或保存后重读详情并刷新列表。
