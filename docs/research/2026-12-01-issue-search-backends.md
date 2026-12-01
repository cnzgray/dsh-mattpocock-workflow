# 工单关键词搜索：四个工单后端能搜什么，本仓库能承担什么

> 面向对象：为工单 [#65](https://github.com/cnzgray/dsh-mattpocock-workflow/issues/65)（任务面板：按关键词搜索工单）查清四个工单后端（GitHub / GitLab / Gitea / 本地 Markdown）的服务端搜索能力、CLI 是否暴露同一能力，以及本仓库侧的硬约束——列表快照到底带了哪些字段、列表窗口的覆盖口径、现有筛选管线的位置与顺序、人员筛选的计数口径。
> 调研日期：2026-12-01。
> 版本基线：本机 `gh` 2.102.0、`glab` 1.126.0、`tea` 0.16.0（2026-12-01 取 `--help` 原文）；GitHub / GitLab 官方文档取 2026-12-01 当日在线版本；Gitea 上游取 [`go-gitea/gitea`](https://github.com/go-gitea/gitea) `main` 分支（2026-12-01 拉取）；本仓库取当前工作区 `main`。
> 引用约定：`【官方要求】`＝文档或源码明确规定；`【默认行为】`＝未配置时实际发生；`【本仓库】`＝当前仓库现状；`【推断】`＝由一手事实推导、无直接条文。
>
> 本文只做调研，不定方案。末尾给出选项与代价，决策留给工单。

---

## 结论摘要

1. **四个后端里只有三个远端后端有服务端关键词搜索；本地 Markdown 完全没有查询能力。** GitHub 是 `GET /search/issues`（REST）与 `search(query:, type: ISSUE)`（GraphQL）；GitLab 是 `GET /projects/:id/issues?search=`；Gitea 是 `GET /repos/{owner}/{repo}/issues?q=`。本地 Markdown 只扫目录，没有任何查询接口，客户端过滤是唯一可能。来源：[GitHub REST search](https://docs.github.com/en/rest/search/search#search-issues-and-pull-requests)、[GitHub GraphQL Search](https://docs.github.com/en/graphql/reference/search)、[GitLab Issues API](https://docs.gitlab.com/api/issues/#list-all-project-issues)、[`routers/api/v1/repo/issue.go` 的 `ListIssues`](https://github.com/go-gitea/gitea/blob/main/routers/api/v1/repo/issue.go)、`src/adapters/markdown/tracker.ts`。
2. **能搜哪些字段，三家并不一致。** GitHub 默认搜标题 + 正文 + 评论（`in:title,body,comments`）；GitLab 的 issue 列表接口只搜标题与描述（`search` 对 `title` 和 `description`，`in` 可限定其中之一）；Gitea 的 `q` 搜标题 + 正文 + 评论。来源：[GitHub 搜索语法](https://docs.github.com/en/search-github/searching-on-github/searching-issues-and-pull-requests#search-by-the-title-body-or-comments)、[GitLab `search` 属性](https://docs.gitlab.com/api/issues/#list-all-project-issues)、[`modules/indexer/issues/db/db.go` 的关键词条件](https://github.com/go-gitea/gitea/blob/main/modules/indexer/issues/db/db.go)。
3. **GitHub 的搜索有 1,000 条硬顶，搜索式列表必然不完整。** REST 搜索"每次搜索最多返回 1,000 条结果"，GraphQL `search` 同样"最多 1,000 条结果"；REST 搜索还有独立限流：认证请求 30 次/分钟（未认证 10 次/分钟）。来源：[REST search "About search" 与 "Rate limit"](https://docs.github.com/en/rest/search/search#about-search)、[GraphQL `search` 字段说明](https://docs.github.com/en/graphql/reference/search)。
4. **GitLab 没有条数硬顶，但排序与分页口径与面板现状不同。** `GET /projects/:id/issues` 的 `per_page` 上限 100、默认 20，offset 分页还有最大偏移限制；面板现在用的是 `order_by=updated_at&sort=desc`，而搜索结果默认按 `created_at` 倒序。来源：[GitLab REST 分页](https://docs.gitlab.com/api/rest/#pagination)、[GitLab 项目 issue 属性表](https://docs.gitlab.com/api/issues/#list-all-project-issues)。
5. **Gitea 的 `q` 走 issue 索引器，语义与时序都有坑。** 关键词命中 `issue.name`（标题）、`issue.content`（正文）与评论正文；纯数字关键词会改走数据库路径，命中条件里额外带上 `` `index` = 关键词 ``（即工单编号）。但非数字关键词走的是 bleve/Elasticsearch 索引，索引有延迟——上游注释明确说"刚创建的工单可能暂时搜不到"。页大小上限 50、默认 30。来源：[`modules/indexer/issues/db/db.go`](https://github.com/go-gitea/gitea/blob/main/modules/indexer/issues/db/db.go)、[`modules/indexer/issues/bleve/bleve.go`](https://github.com/go-gitea/gitea/blob/main/modules/indexer/issues/bleve/bleve.go)、[`modules/indexer/issues/indexer.go` 的 `SearchIssues`](https://github.com/go-gitea/gitea/blob/main/modules/indexer/issues/indexer.go)、[`modules/setting/api.go`](https://github.com/go-gitea/gitea/blob/main/modules/setting/api.go)。
6. **编号不是四家共通的"关键词字段"，但都有各自的精确查法。** GitLab 用 `iids[]`（精确 iid），自由文本 `search` 不匹配编号；Gitea 的纯数字关键词会额外按 `issue.index` 命中；GitHub 的搜索语法文档里**没有**"按编号搜"的限定符，精确取号要走 `GET /repos/{owner}/{repo}/issues/{issue_number}`。客户端侧四家都可行：快照里都有 `number`（本地 Markdown 为 `null`）。来源：[GitLab `iids[]`](https://docs.gitlab.com/api/issues/#list-all-project-issues)、[`modules/indexer/issues/db/db.go`](https://github.com/go-gitea/gitea/blob/main/modules/indexer/issues/db/db.go)、[GitHub Get an issue](https://docs.github.com/en/rest/issues/issues#get-an-issue)、[GitHub 搜索语法限定符总表](https://docs.github.com/en/search-github/searching-on-github/searching-issues-and-pull-requests)。
7. **三个 CLI 都暴露了与 API 等价的入口，flag 名各不相同。** `gh search issues --match title|body|comments`（也可 `gh issue list --search`）、`glab issue list --search`（配 `--in title,description`）、`tea issues list --keyword/-k`。来源：本机 `gh search issues --help` 与 `gh issue list --help`（2.102.0）、`glab issue list --help`（1.126.0）、`tea issues list --help`（0.16.0）。
8. **本仓库的列表快照只有 240 字正文摘要，没有评论正文。** `TicketSnapshot` 携带 `excerpt`（≤240 字的正文纯文本摘要）与 `commentCount`（评论条数），不携带评论正文、不携带完整正文。来源：`src/core/ticket.ts` 的 `Ticket.excerpt` / `commentCount`，`src/core/excerpt.ts` 的 `EXCERPT_LIMIT = 240`，`src/protocol/tracker.ts` 的 `TicketSnapshot.excerpt`。
9. **本地 Markdown 的列表快照连摘要都没有，正文永远搜不到。** `parseMarkdownTickets` 只产出标题、`Status:` 行派生的标签、状态、时间戳与父子/阻塞引用，没有 `excerpt`；Markdown 正文全文只在详情里读。来源：`src/core/markdown.ts` 的 `parseMarkdownTickets`、`src/adapters/markdown/detail.ts`。
10. **客户端能搜的范围因此非常窄：标题 + 编号 + 标签 + （远端三家的）正文前 240 字。** 评论正文在任何后端都搜不到——快照里只有条数。来源：同第 8、9 条。
11. **"已加载 N / 共 M" 是列表窗口的覆盖口径，窗口上限 2,000。** 快照的 `loaded` 是已加载数、`total` 是同口径总数，窗口每页 +100、封顶 `SNAPSHOT_MAX_WINDOW = 2000`；本地 Markdown 一次扫全目录，`loaded == total`。客户端筛选只能诚实地声称覆盖"已加载窗口"。来源：`src/protocol/tracker.ts` 的 `SNAPSHOT_PAGE_SIZE` / `SNAPSHOT_MAX_WINDOW`、`src/host/snapshot-window.ts` 的 `loadMore`、`src/client/tickets-view.tsx` 的"已加载 {loaded} / 共 {total}"。
12. **现有筛选管线在 `src/client/tickets-view.tsx`，顺序固定为 状态 → 人员 → 排序。** `filterTickets` → `countMyTickets` → `filterMyTickets` → `sortTickets`，四个纯函数都在 `src/client/ticket-view.ts`。第三维插在"人员"之后、"排序"之前，与现状最一致。来源：`src/client/tickets-view.tsx` 的 `useTicketsViewState`、`src/client/ticket-view.ts`。
13. **人员筛选的计数按"状态筛选后的集合"算，但没有自己的覆盖率声明。** 提示语是"数字按当前状态筛选统计"；仓库里唯一显式的分维度覆盖说明是父子树的"父子关系只覆盖已加载的 {loaded} 张票"。搜索维度若要同样的诚实，需要新增一条覆盖说明，而不是套用人员筛选的做法。来源：`src/client/ticket-view.ts` 的 `countMyTickets`、`src/client/my-tickets-bar.tsx` 的 `mine.countHint`、`src/client/messages.ts` 的 `tree.coverage`。
14. **后端契约 `Tracker` 里没有"搜索"这一能力。** 现有可选能力是 `fetchChanges` / `resolveBlockers` / `fetchDetail` / `updateTicket` / `fetchOptions` / `fetchAttachment` / `canDeleteTickets` / `deleteTicket`；把查询下推到后端意味着新增一个可选能力，并决定它与"列表窗口"快照的关系。来源：`src/core/ticket.ts` 的 `Tracker` 接口。

---

## 1. 四个后端的搜索能力

### 1.1 GitHub

【官方要求】REST 搜索工单的端点是 `GET /search/issues`，参数只有 `q`（必填）、`sort`、`order`、`per_page`（最大 100，默认 30）、`page`、`advanced_search`、`search_type`。返回 `total_count`、`incomplete_results` 与 `items`。来源：[REST API endpoints for search](https://docs.github.com/en/rest/search/search#search-issues-and-pull-requests)。

【官方要求】默认匹配范围是标题、正文与评论三者："With the `in` qualifier you can restrict your search to the title, body, comments, or any combination of these. **When you omit this qualifier, the title, body, and comments are all searched.**" 来源：[Searching issues and pull requests](https://docs.github.com/en/search-github/searching-on-github/searching-issues-and-pull-requests#search-by-the-title-body-or-comments)。

【官方要求】可组合的限定符包括 `repo:<owner>/<repo>`、`is:issue`、`state:open|closed`、`label:`、`assignee:`、`author:`、`in:`、`comments:`、`created:`、`updated:` 等；`repo:` 只能限定一个仓库时用 `repo:owner/name`。来源：[同上](https://docs.github.com/en/search-github/searching-on-github/searching-issues-and-pull-requests)。

【官方要求】默认结果里既有工单也有 PR："By default, GitHub search will return both issues and pull requests. However, you can restrict search results to just issues or pull requests using the `type` or `is` qualifier." 面板的列表只含工单，所以 GitHub 侧的搜索必须显式带 `is:issue`。来源：[同上 · Search only issues or pull requests](https://docs.github.com/en/search-github/searching-on-github/searching-issues-and-pull-requests#search-only-issues-or-pull-requests)。

【官方要求】条数硬顶与限流：

- "the GitHub REST API provides **up to 1,000 results for each search**"；
- 认证请求对除 Search code 外的所有搜索端点是 **30 次/分钟**，未认证是 **10 次/分钟**；
- 查询超时时会返回已找到的匹配并把 `incomplete_results` 置为 `true`；
- 查询长度不得超过 256 字符（不含操作符与限定符），`AND`/`OR`/`NOT` 不得超过 5 个。

来源：[About search / Rate limit / Limitations on query length / Timeouts and incomplete results](https://docs.github.com/en/rest/search/search#about-search)。

【官方要求】GraphQL 侧是 `search(query: String!, type: SearchType!, first: Int, after: String)`，注释写明 "Perform a search across resources, returning a maximum of 1,000 results"；`SearchResultItemConnection.issueCount` 给出命中总数，但"regardless of the total number of matches, a maximum of 1,000 results will be available across all types"。`SearchType` 的取值含 `ISSUE`、`ISSUE_ADVANCED`、`ISSUE_SEMANTIC`、`ISSUE_HYBRID`。来源：[GraphQL Search reference](https://docs.github.com/en/graphql/reference/search)。

【官方要求】GraphQL 的配额是点数制：用户认证 5,000 点/小时；"The minimum point value of a call to the GraphQL API is 1"；连接参数 `first`/`last` 必须落在 1–100；单次调用不得超过 500,000 个节点；单请求处理超过 10 秒会被服务端掐断。来源：[Rate limits and query limits for the GraphQL API](https://docs.github.com/en/graphql/overview/resource-limitations)。

【默认行为】CLI 侧两处入口：

- `gh search issues [<query>]`：`--match strings`（"Restrict search to specific field of issue: {title|body|comments}"）、`-R, --repo OWNER/REPO`、`--state {open|closed}`、`--label strings`、`--assignee string`、`--author string`、`-L, --limit int`（默认 30）、`--sort`（默认 `best-match`）、`--search-type {lexical|semantic|hybrid}`。来源：本机 `gh search issues --help`（gh 2.102.0）。
- `gh issue list`：`-S, --search query`（"Search issues with query"）、`-s, --state {open|closed|all}`、`-l, --label strings`、`-a, --assignee string`、`-L, --limit int`（默认 30）。来源：本机 `gh issue list --help`（gh 2.102.0）。

【本仓库】GitHub 后端的列表走 `gh api graphql`，查的是 `repository.issues(first: $limit, after: $after, orderBy: { field: UPDATED_AT, direction: DESC })`，节点里已含 `bodyText`、`labels(first: 50)`、`comments { totalCount }`；单页上限 100（GraphQL `first` 的最大值）。仓库里没有任何搜索调用。来源：`src/adapters/github/tracker.ts` 的 `ISSUE_NODES` / `ISSUE_QUERY`、`src/adapters/github/graphql.ts` 的 `parseIssueNode`。

【推断】把搜索下推到 GitHub 会同时改变两件事：排序口径（搜索默认按 best-match，可切成 `updated`）与覆盖口径（1,000 条硬顶）。如果面板保留"按更新时间倒序 + 窗口 N 张"的既有语义，GitHub 的搜索结果无法直接替换列表快照，只能作为"另一路结果来源"。若要证伪：GitHub 官方文档若提供超过 1,000 条的检索能力，此条不成立。

### 1.2 GitLab

【官方要求】项目级 issue 列表是 `GET /projects/:id/issues`，其属性表里：

- `search`：string，"Search project issues against their `title` and `description`."；
- `in`：仅在全局 `GET /issues` 的属性表里列出，"Modify the scope of the `search` attribute. `title`, `description`, or a string joining them with comma. Default is `title,description`."；
- 可与之组合：`state`、`labels`、`assignee_id`/`assignee_username`、`author_id`、`author_username`、`milestone`、`issue_type`、`iids[]`、`order_by`（含 `title`、`updated_at`）、`sort`、`created_after`、`updated_after` 等。

来源：[Issues API — List all project issues](https://docs.gitlab.com/api/issues/#list-all-project-issues)（`in` 见同页 [List all issues](https://docs.gitlab.com/api/issues/#list-all-issues)）。

【官方要求】分页：`per_page` 默认 20、最大 100；offset 分页另有最大偏移限制；项目 issue 接口同时支持 keyset 分页（`cursor` 参数）。响应头有 `x-total`、`x-total-pages`、`link`。来源：[GitLab REST API — Pagination](https://docs.gitlab.com/api/rest/#pagination)。

【官方要求】限流（GitLab.com 当前生效值）：认证 API 流量 **2,000 次/分钟/用户**；"Advanced, project, or group search API for a user" **100 次/分钟**（另有同值的按 IP 限制）。来源：[GitLab.com rate limits — Current rate limits](https://docs.gitlab.com/user/gitlab_com/rate_limits/#current-rate-limits)。

【官方要求】评论正文不在 issue 列表接口的搜索范围内；要搜评论得走项目搜索 API `GET /projects/:id/search?scope=notes`，而 `notes` 属于"高级搜索/精确代码搜索启用后才有"的额外 scope。来源：[Search API — Search a project](https://docs.gitlab.com/api/search/#search-a-project)、[`lib/api/helpers/search_helpers.rb` 的 `project_search_scopes`](https://gitlab.com/gitlab-org/gitlab/-/blob/master/lib/api/helpers/search_helpers.rb)。

【默认行为】CLI 侧：`glab issue list` 有 `--search`（"Search <string> in the fields defined by '--in'"）、`--in`（"Search in: title, description. (title,description)"）、`-l/--label`、`-a/--assignee`、`--author`、`-c/--closed`、`-p/--page`（默认 1）、`-P/--per-page`（默认 30）、`--order`、`-s/--sort`。来源：本机 `glab issue list --help`（glab 1.126.0）。

【本仓库】GitLab 后端的列表走 `glab api projects/<编码路径>/issues`，查询串是 `state=all&order_by=updated_at&sort=desc&per_page=<n>&page=<n>`（增量分支改成 `sort=asc` 并加 `updated_after`），总数从 `X-Total` 响应头读；仓库里没有任何搜索调用。来源：`src/adapters/gitlab/tracker.ts` 的 `issuesEndpoint`、`src/adapters/gitlab/parse.ts` 的 `parseGlabInclude`。

【推断】GitLab 的 `search` 是"标题 + 描述"的文本匹配，且能跟状态、标签、分配人同一请求里组合，是四个后端里与面板现有口径最接近的一家。风险在于它没有"必须带 `is:issue`"这种坑——GitLab 的 issue 接口天然不含 merge request。证伪条件：若某实例的 `search` 实际也匹配评论，则"评论搜不到"的结论要修正。

### 1.3 Gitea

【官方要求】仓库内 issue 列表是 `GET /repos/{owner}/{repo}/issues`，上游 swagger 注释列出参数：`state`（`closed|open|all`）、`labels`（逗号分隔）、`q`（"search string"）、`type`（`issues|pulls`）、`milestones`、`since`、`before`、`created_by`、`assigned_by`、`mentioned_by`、`page`、`limit`。来源：[`routers/api/v1/repo/issue.go` 的 `ListIssues`](https://github.com/go-gitea/gitea/blob/main/routers/api/v1/repo/issue.go)。

【官方要求】`q` 的语义由 issue 索引器决定，命中三处字段：

- 数据库索引器（`modules/indexer/issues/db/db.go`）：`issue.name`（标题）、`issue.content`（正文）、以及评论表的 `content`；纯数字关键词再 OR 上 `` `index` = 关键词 ``（即按工单编号命中）。
- bleve 索引器（`modules/indexer/issues/bleve/bleve.go`）：`title`、`content`、`comments` 三个字段，外加 fuzzy 与 phrase 查询。

来源：[`modules/indexer/issues/db/db.go`](https://github.com/go-gitea/gitea/blob/main/modules/indexer/issues/db/db.go)、[`modules/indexer/issues/bleve/bleve.go`](https://github.com/go-gitea/gitea/blob/main/modules/indexer/issues/bleve/bleve.go)。

【官方要求】搜索词按空白切分后逐词 AND；精确模式用大小写不敏感的 LIKE，模糊模式用 bleve 的 fuzzy。来源：同 `db.go` 的 `buildMatchQuery`。

【官方要求】时序坑：非数字关键词走索引器，索引有延迟——上游注释写明 "if the user creates an issue and list issues immediately, the issue may not be listed because the indexer needs time to index the issue"；纯数字关键词或空关键词会回退到数据库路径。来源：[`modules/indexer/issues/indexer.go` 的 `SearchIssues`](https://github.com/go-gitea/gitea/blob/main/modules/indexer/issues/indexer.go)。

【官方要求】分页与响应：`limit` 经 `convert.ToCorrectPageSize` 规整——小于等于 0 用 `setting.API.DefaultPagingNum`（30），大于 `setting.API.MaxResponseItems`（50）截断为 50；总数从 `X-Total-Count` 响应头读。来源：[`modules/setting/api.go`](https://github.com/go-gitea/gitea/blob/main/modules/setting/api.go)、[`services/convert/utils.go` 的 `ToCorrectPageSize`](https://github.com/go-gitea/gitea/blob/main/services/convert/utils.go)。

【官方要求】Gitea 的 API 设置里没有请求速率限制项——`modules/setting/api.go` 只定义分页与响应体大小上限。来源：同 `api.go`。【推断】因此实例侧的速率约束来自反向代理或实例自身的额外配置，不是 Gitea 内建的。证伪条件：若某 Gitea 版本在别处定义了 API 限流，此条需改。

【默认行为】CLI 侧：`tea issues list` 有 `--keyword string, -k string`（"Filter by search string"）、`--state string`（`all|open|closed`）、`--labels string, -L string`、`--author/-A`、`--assignee/-a`、`--page int, -p int`（默认 1）、`--limit int, --lm int`（默认 30）、`--kind issues, -K issues`（默认 `issues`，"you can use this to apply advanced search filters to PRs"）。来源：本机 `tea issues list --help`（tea 0.16.0）。

【本仓库】Gitea 后端的列表走 `tea api /repos/<owner>/<name>/issues?state=all&type=issues&sort=recentupdate&page=<n>&limit=<n>`，页大小默认 50；总数取 `X-Total-Count`。上游 `ListIssues` 只读 `state`/`labels`/`q`/`type`/`milestones`/`since`/`before`/`created_by`/`assigned_by`/`mentioned_by`/`page`/`limit`，排序硬编码 `issue_indexer.SortByCreatedDesc`。来源：`src/adapters/gitea/tracker.ts` 的 `issuesEndpoint`、`src/adapters/gitea/parse.ts` 的 `readTotal`。

【推断】本仓库 Gitea 列表里带的 `sort=recentupdate` 不会被上游读取，实际顺序是创建时间倒序，而不是仓库注释与窗口语义假设的"更新时间倒序"。这条与搜索设计无关，但会影响"下推搜索后如何与既有窗口口径对齐"的判断。证伪条件：若所用 Gitea 版本确实支持 `sort` 参数，此推断不成立。

### 1.4 本地 Markdown

【本仓库】本地 Markdown 后端没有远端接口，只做目录扫描：读 `<workspaceRoot>/.scratch/<feature>/issues/*.md`，解析出工单模型，返回时 `loaded` 与 `total` 都等于解析出的票数，没有 `windowLimit`。来源：`src/adapters/markdown/tracker.ts` 的 `fetchSnapshot`、`src/adapters/markdown/files.ts` 的 `readLocalTicketFiles`。

【本仓库】文件格式约定里能进入列表模型的只有：`# 标题`、`Status:` 行、`Blocked by:`、`Parent:`；`## Comments` 之后的内容只属于详情。来源：`docs/local-issues.md`。

【推断】因此本地 Markdown 没有任何"查询"能力：既没有服务端搜索，也没有可下推的条件；唯一可行的是在客户端对已解析的工单做过滤，且过滤可命中的字段只有标题、文件路径（`ref`）、`Status:` 派生的标签——**正文不在快照里**。证伪条件：若 `parseMarkdownTickets` 之后新增了 `excerpt`，此结论随之改变。

### 1.5 四后端对照

| 维度                   | GitHub                                                                     | GitLab                                                       | Gitea                                                                     | 本地 Markdown              |
| ---------------------- | -------------------------------------------------------------------------- | ------------------------------------------------------------ | ------------------------------------------------------------------------- | -------------------------- |
| 服务端搜索入口         | `GET /search/issues`（REST）/ `search(type: ISSUE)`（GraphQL）             | `GET /projects/:id/issues?search=`                           | `GET /repos/{o}/{r}/issues?q=`                                            | 无                         |
| 仓库限定               | `repo:owner/name`                                                          | 端点路径即项目                                               | 端点路径即仓库                                                            | 不适用                     |
| 命中的文本字段（默认） | 标题 + 正文 + 评论                                                         | 标题 + 描述                                                  | 标题 + 正文 + 评论                                                        | 无                         |
| 收窄字段               | `in:title` / `in:body` / `in:comments`                                     | `in=title,description`                                       | 无（统一关键词）                                                          | 不适用                     |
| 编号                   | 文档里无"按编号搜"的限定符；精确取号走 `GET /repos/{o}/{r}/issues/{n}`     | `iids[]` 精确命中                                            | 纯数字关键词按 `issue.index` 命中                                         | 无编号（`ref` 是文件路径） |
| 排除 PR                | 必须 `is:issue`                                                            | 端点天然不含 MR                                              | `type=issues`                                                             | 不适用                     |
| 可组合的过滤           | state / label / assignee / author / 日期…                                  | state / labels / assignee / author / milestone / 日期…       | state / labels / created_by / assigned_by / mentioned_by / since / before | 不适用                     |
| 单页上限               | 100（REST `per_page`；GraphQL `first` ≤ 100）                              | 100（`per_page`，默认 20）                                   | 50（`limit`，默认 30）                                                    | 不适用                     |
| 条数硬顶               | **1,000**（REST 与 GraphQL 同）                                            | 官方文档无硬顶（offset 分页有最大偏移限制；高级搜索 10,000） | 官方文档无硬顶                                                            | 不适用（一次全量）         |
| 排序                   | 默认 best-match，可改 `updated`/`created`                                  | 默认 `created_at` 倒序，可 `order_by=updated_at`             | 硬编码创建时间倒序                                                        | 文件名序                   |
| 限流                   | 搜索端点 30 次/分钟（认证）；GraphQL 5,000 点/小时                         | 认证 API 2,000 次/分钟；项目/高级搜索 100 次/分钟            | 内建无限流配置                                                            | 不适用                     |
| 完整性与时序           | `incomplete_results` 可能为 true                                           | 无                                                           | 索引延迟，新票可能搜不到                                                  | 无                         |
| CLI flag               | `gh search issues --match title\|body\|comments`；`gh issue list --search` | `glab issue list --search` + `--in`                          | `tea issues list --keyword/-k`                                            | 无                         |

---

## 2. 本仓库侧的约束

### 2.1 列表快照实际带了哪些字段

【本仓库】工单模型 `Ticket`（core）与 `TicketSnapshot`（protocol）里与搜索相关的字段只有三处：

- `excerpt`：正文纯文本摘要，最多 240 个字符，"后端给不出正文时省略"；
- `labels`：工单上的全部标签名；
- `commentCount`：评论总数，"后端给不出时省略，0 表示确实没有评论"。

没有正文全文，没有评论正文。来源：`src/core/ticket.ts` 的 `Ticket`、`src/protocol/tracker.ts` 的 `TicketSnapshot`。

【本仓库】240 字摘要在 core 里统一生成：`plainExcerpt` 做保守的 Markdown 剥离（标题、列表、引用、链接、图片、代码围栏、HTML）后取前 240 个码点。来源：`src/core/excerpt.ts` 的 `EXCERPT_LIMIT = 240` 与 `plainExcerpt`。

【本仓库】三个远端后端都在列表阶段就取到了正文并折成摘要：

| 后端     | 列表里取正文的字段 | 折算                                               | 来源                                                 |
| -------- | ------------------ | -------------------------------------------------- | ---------------------------------------------------- |
| GitHub   | GraphQL `bodyText` | `plainExcerpt(bodyText)`                           | `src/adapters/github/graphql.ts` 的 `parseIssueNode` |
| GitLab   | `description`      | `plainExcerpt(stripLeadingBlockedBy(description))` | `src/adapters/gitlab/parse.ts` 的 `parseIssue`       |
| Gitea    | `body`             | `plainExcerpt(giteaExcerptBody(body))`             | `src/adapters/gitea/parse.ts` 的 `parseIssue`        |
| Markdown | 不取               | 不产生 `excerpt`                                   | `src/core/markdown.ts` 的 `parseMarkdownTickets`     |

【推断】因此"客户端侧搜正文"在三个远端后端上是**部分可用**的：只能匹配正文前 240 字的纯文本摘要，超出部分与所有评论正文都搜不到。本地 Markdown 上完全不可用——正文全文虽已被 adapter 读进内存，却在 `parseMarkdownTickets` 里被丢弃。证伪条件：若摘要长度上限被调大或改为全文，此结论随之改变。

### 2.2 列表窗口与覆盖口径

【本仓库】快照带三个覆盖相关字段：`loaded`（本次实际加载到的票数）、`total`（仓库里的票总数，"大于 `loaded` 时列表不完整"）、`windowLimit`（按更新时间倒序实际覆盖的票数上限，"达到 `SNAPSHOT_MAX_WINDOW` 后界面不再请求下一页"）。来源：`src/protocol/tracker.ts` 的 `WorkspaceSnapshot`。

【本仓库】窗口常量：`SNAPSHOT_PAGE_SIZE = 100`、`SNAPSHOT_MAX_WINDOW = 2000`。扩窗逻辑在宿主：向后一页、按引用去重、按更新时间倒序、裁到新窗口；`loaded >= total` 或窗口已到上限时不再请求。来源：`src/protocol/tracker.ts`、`src/host/snapshot-window.ts` 的 `loadMore`。

【本仓库】界面上的覆盖声明就是那一行"已加载 {loaded} / 共 {total}"，窗口到顶时追加"，已达上限"。可扩与否由 `moreStateOf` 判定：本地 Markdown 不扩（一次扫全），其余后端按 `loaded < total && windowLimit < SNAPSHOT_MAX_WINDOW`。来源：`src/client/tickets-view.tsx`、`src/client/tickets-more.tsx`、`src/client/messages.ts`。

【推断】客户端筛选能声称的覆盖只有"当前已加载窗口"。任何"搜不到就是没有"的暗示都不成立——窗口之外的票根本没进内存。GitHub / GitLab / Gitea 的 `total` 是同口径总数（排除搜索条件），所以"已加载 N / 共 M"在有搜索时也不能直接说成"搜索命中 N 条 / 共 M 条"。证伪条件：若搜索改成走服务端并自带总数口径，此限制解除。

### 2.3 现有筛选管线与固定顺序

【本仓库】管线在 `src/client/tickets-view.tsx` 的 `useTicketsViewState` 里，四步固定顺序：

```
tickets            = snapshot?.tickets ?? []
statusFiltered     = filterTickets(tickets, preference.filter)      // 1. 状态
myCounts           = countMyTickets(statusFiltered, viewer)         // 计数（状态之后）
visible            = sortTickets(
                        filterMyTickets(statusFiltered, preference, viewer),  // 2. 人员
                        preference.sortKey, preference.direction)            // 3. 排序
```

四个纯函数都在 `src/client/ticket-view.ts`：`filterTickets`（`all|open|closed|blocked|ready`）、`countMyTickets`、`filterMyTickets`（两个开关都开时取并集）、`sortTickets`。来源：`src/client/tickets-view.tsx`、`src/client/ticket-view.ts`。

【推断】要加"关键词"这一维，与现状最一致的插法是放在**人员之后、排序之前**：状态与人员都是"筛掉一部分"，排序永远最后生效；插在排序之后会让排序语义与另外两维不同层。证伪条件：若产品决定关键词优先于状态筛选（例如"关键词命中即无视状态筛选"），那它就不是管线里的一维，而是另一套列表。

【本仓库】视图偏好是按工作区存浏览器本地的（key 前缀 `dsh-mattpocock-workflow:view:`，最多 50 条，版本号 `STORAGE_VERSION = 1`），字段是 `filter` / `sortKey` / `direction` / `assignedToMe` / `createdByMe` / `layout` / 四个行内显示开关；读时逐字段回退，写时整体写入。若搜索词要进偏好，需要新增字段并同步 `FILTERS`/`SORT_KEYS` 那类穷尽 `Record`。来源：`src/client/view-preference.ts`。

### 2.4 人员筛选的计数与覆盖口径

【本仓库】人员筛选是两个独立开关（`assignedToMe`、`createdByMe`），两个都开时取并集；当前登录用户为 `null` 时整行不渲染、开关被忽略（"身份识别不出时不假装能按人筛选"）。来源：`src/client/ticket-view.ts` 的 `filterMyTickets`、`countMyTickets`。

【本仓库】两个计数按**状态筛选之后**的集合统计，胶囊上的提示语是"数字按当前状态筛选统计"（英文 "Counts follow the current status filter"）。计数本身只覆盖已加载窗口——它数的是 `statusFiltered`，而 `statusFiltered` 来自 `snapshot.tickets`。来源：`src/client/tickets-view.tsx` 的 `myCounts`、`src/client/my-tickets-bar.tsx` 的 `mine.countHint`、`src/client/messages.ts`。

【本仓库】仓库里唯一"某一维度只覆盖已加载窗口"的显式文案是父子树的："父子关系只覆盖已加载的 {loaded} 张票；继续向下滚动会补齐。"来源：`src/client/messages.ts` 的 `tree.coverage`、`src/client/tickets-tree-controls.tsx`。

【推断】人员筛选**没有**自己的覆盖率声明：它只借用了全局那行"已加载 N / 共 M"。搜索维度若照抄人员筛选，就会继承同样的沉默；仓库里已有的父子树文案说明"分维度补一句覆盖说明"是有先例的做法。证伪条件：若产品决定只保留全局那一行覆盖声明，则搜索不需要额外文案。

### 2.5 后端契约里没有"搜索"

【本仓库】`Tracker` 契约的可选能力是 `fetchChanges`（增量）、`resolveBlockers`（阻塞补齐）、`fetchDetail`、`updateTicket`、`fetchOptions`、`fetchAttachment`、`canDeleteTickets`、`deleteTicket`；没有查询/搜索方法。契约注释还规定了列表口径："窗口为 N 的结果必须等价于「按更新时间倒序取前 N 张」"。来源：`src/core/ticket.ts`。

【推断】把查询下推到后端需要新增一个可选能力（像 `fetchChanges` 那样的"不实现就退化"式契约），并决定它与快照的关系：是替换快照、还是作为快照之外的第二路结果。契约里"窗口 = 按更新时间倒序前 N 张"这条不变量与搜索结果天然冲突（搜索结果按相关度或创建时间排），所以下推不是加一个参数那么简单。证伪条件：若产品接受搜索时放弃窗口口径，则只需给 `fetchSnapshot` 加参数。

---

## 3. 命中范围的选项与代价

下表按"命中范围"列出每个后端的可行性与代价。所有"服务端"列的代价都是**一次请求**，不涉及逐票请求——这点是本调研的一个关键结论：三个远端后端的搜索都是集合级查询，不需要为每张票再拉一次详情。

| 命中范围    | GitHub                                                                                                                                                           | GitLab                                                                                      | Gitea                                                                          | 本地 Markdown                               |
| ----------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------ | ------------------------------------------- |
| 标题 + 编号 | 服务端：`repo:o/r` + `is:issue` + 关键词；文档里没有"按编号搜"的限定符，精确取号走 `GET /repos/{o}/{r}/issues/{n}`。客户端：快照有 `title` 与 `number`，直接匹配 | 服务端：`search` 搜标题，编号用 `iids[]`；客户端：快照有 `title` 与 `number`                | 服务端：`q` 搜标题；纯数字关键词按编号命中。客户端：快照有 `title` 与 `number` | 只能客户端：标题 + `ref` 文件路径；没有编号 |
| + 正文      | 服务端：默认就搜正文（`in:body` 可显式限定）。客户端：**只能匹配前 240 字摘要**                                                                                  | 服务端：`search` 默认含描述（`in=description` 可限定）。客户端：**只能匹配前 240 字摘要**   | 服务端：`q` 默认含正文。客户端：**只能匹配前 240 字摘要**                      | **不可用**：快照里没有正文                  |
| + 标签      | 服务端：`label:bug` 是限定符而非文本匹配，"关键词命中标签名"不成立                                                                                               | 服务端：`labels=` 是精确过滤，不做子串匹配                                                  | 服务端：`labels=` 精确过滤                                                     | 客户端：标签只有一个值（`Status:` 行）      |
| + 评论      | 服务端：默认搜评论正文（`in:comments` 可限定）。客户端：**不可用**（快照只有 `commentCount`）                                                                    | 服务端：issue 列表接口**不搜评论**；要搜评论得用项目搜索 API 的 `notes` scope（需高级搜索） | 服务端：`q` 搜评论正文。客户端：**不可用**                                     | **不可用**                                  |

【推断】由此得到三条可辩护的边界：

1. **"标题 + 编号"是唯一在四个后端都成立、且不依赖任何远端特性的口径。** 它可以纯客户端实现，四后端行为一致。
2. **"+ 正文"在三个远端后端上服务端可用、客户端半可用（前 240 字），在 Markdown 上不可用。** 要让四后端一致，客户端口径必须接受"只搜摘要"，或接受"Markdown 落后一档"。
3. **"+ 评论"只有 GitHub 与 Gitea 服务端可用，GitLab 需要高级搜索，本地 Markdown 与所有客户端口径都不可用。** 若把它写进"搜索工单"的定义，四后端就无法给出同一行为。

## 4. 客户端过滤 vs 把查询下推到后端

### 4.1 客户端过滤

【本仓库】成本：只动 `src/client/ticket-view.ts`（新增一个纯函数）与 `src/client/tickets-view.tsx`（管线插一维）+ `src/client/view-preference.ts`（若要记住搜索词）+ 一条 i18n 文案。不动 `Tracker` 契约、不动四个适配器、不动宿主快照服务。来源：同 2.3、2.5。

【推断】优点：四后端行为天然一致；没有额外网络请求与限流压力；能复用现有的"已加载 N / 共 M"覆盖声明。缺点：只能搜到已加载窗口（上限 2,000 张），且正文只有前 240 字、评论永远搜不到；窗口越大越慢（首屏就拉 2,000 张不现实，实际是用户滚动后才扩窗，所以搜索结果会随滚动变化）。证伪条件：若快照改为一次拉全仓，客户端过滤的覆盖率限制随之解除。

### 4.2 把查询下推到后端

【推断】成本：新增一个 `Tracker` 可选能力（如 `searchTickets`）+ protocol/RPC 通路 + 宿主侧的搜索结果缓存与"搜索结果 vs 列表快照"两套数据的关系 + 每个适配器的查询串拼装 + 四个后端各自的限流/条数/时序差异（GitHub 1,000 硬顶、GitLab 排序不同、Gitea 索引延迟、本地 Markdown 无此能力）。

优点：能搜到完整正文与（GitHub/Gitea 的）评论，能突破已加载窗口；坏处是引入四个后端四种语义，"搜到了什么"不再有统一定义。

【推断】一致性要求：若走下推路线，一致性不能靠"每个后端都实现搜索"来保证，只能靠**把四个后端的搜索结果统一投影成同一份列表语义**——至少要统一：命中范围（见第 3 节）、排序（面板现在是"可接 / 阻塞 / 其他开放 / 已关闭"分组 + 组内按编号）、以及总数口径（面板的 `total` 是"同过滤条件下的总数"，搜索结果的总数是"命中数"，两者不能混用）。证伪条件：若产品接受各后端搜索行为不同并明示（例如 GitHub 搜评论、GitLab 不搜），则一致性要求降级为"至少 UI 不崩、不谎报"。

### 4.3 折中：客户端过滤 + 可选的服务端补齐

【推断】一条既能保持一致又不放弃能力的路线：默认走客户端过滤（覆盖标题 + 编号 + 标签 + 正文前 240 字），并在界面上明确"只搜已加载的 N 张"；对三个远端后端，额外提供"在远端搜全文"的入口（各自一次请求），把结果并入列表。这条路线把"一致"放在默认路径上，把"能力差异"放进显式的第二路径。代价是要同时维护两套命中语义与两套计数。

---

## 5. 仍待决定的问题

1. **命中范围定义**：只搜标题 + 编号？还是加上正文（服务端全文 / 客户端 240 字摘要）？评论是否算"工单内容"的一部分？（GitHub/Gitea 能搜、GitLab 需高级搜索、Markdown 与全部客户端口径不能。）
2. **搜索词是否进入视图偏好**：进则需要改 `ViewPreference` 与 `STORAGE_VERSION`（当前 `1`，旧存档在版本不符时整体退回默认视图）；不进则每次开面板都要重输。
3. **搜索与既有筛选维度的关系**：是管线里的第三维（状态 → 人员 → 搜索 → 排序），还是"命中即无视状态筛选"的另一套列表？两者的 UI 与计数口径完全不同。
4. **是否下推到后端**：若下推，需要先决定"搜索结果"与"列表快照 / 已加载 N / 共 M"如何共存——两条数据源、两套总数、两套排序。
5. **若下推，GitHub 的 1,000 条硬顶怎么表述**：说"最多 1,000 条命中"是诚实的，但和面板现有的"共 M 张"是两种口径，需要新的覆盖文案。
6. **Gitea 的索引延迟要不要在界面上说明**：新票可能搜不到——这是后端事实，不是 bug。
7. **客户端路径的覆盖率文案**：是否照人员筛选那样沉默（只借全局那行），还是像父子树那样补一句"关键词只覆盖已加载的 N 张"？

---

## 6. 未找到与限制

- **未找到** GitHub 在 GraphQL `search` 上单次结果的字段级"命中位置"权威说明：REST 有 `text-match` 媒体类型给出 `text_matches`（含 `property` 与片段），GraphQL 侧有 `SearchResultItemEdge.textMatches`，但两者都不是"这次到底匹配了哪个字段"的稳定契约。来源：[REST Text match metadata](https://docs.github.com/en/rest/search/search#text-match-metadata)、[GraphQL `SearchResultItemEdge`](https://docs.github.com/en/graphql/reference/search)。
- **未找到** GitLab 项目级 `GET /projects/:id/issues` 属性表里显式列出 `in` 参数（只有全局 `GET /issues` 列了它），因此"项目级接口支持 `in`"这一点只有 `glab` 的 CLI 帮助与文档描述可依据，实例版本差异未验证。
- **未验证** GitLab `search` 在真实实例上的匹配算法（是否子串、是否分词、是否大小写不敏感）——文档只写"search against title and description"。
- **未验证** Gitea 各实例配置的索引器类型（db / bleve / elasticsearch / meilisearch）不同会导致关键词语义不同（精确 LIKE vs fuzzy）；上游源码给出了四种实现，面板无法从 API 侧探测。
- **未验证** `tea issues list --keyword` 在 0.16.0 里映射到 API 的哪个参数名（本机 `tea` 源码树未取到对应 tag），本文只依据 `--help` 原文断言 CLI 具备该能力。
- **本机限制**：本机没有配置 `glab` / `tea` 的登录态，CLI 能力只从 `--help` 原文与上游源码确认，未做真实请求验证。
