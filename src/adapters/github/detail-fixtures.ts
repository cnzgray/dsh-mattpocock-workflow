/**
 * GitHub 详情与变更的测试夹具：一个会真正落地 gh issue edit / close / reopen / comment 的假后端。
 */
import type { CommandRunner, Tracker } from '../../core/ticket.ts'
import { CommandError } from '../../core/tracker-error.ts'
import {
  GH_ASSIGNEES_OUTPUT,
  GH_ISSUE_DETAIL,
  GH_LABELS_OUTPUT,
  GH_VIEWER_PERMISSION_OUTPUT,
  GIT_REMOTES_OUTPUT,
} from './fixtures.ts'
import { createGithubTracker } from './tracker.ts'

const NOW = 1_700_000_000_000

export interface MutableGithubIssue {
  labels: string[]
  assignees: string[]
  state: 'OPEN' | 'CLOSED'
  title?: string
  body?: string
  comments?: MutableGithubComment[]
  /** 删除后详情按编号不存在处理。 */
  deleted?: boolean
  /** `gh repo view --json viewerPermission` 的返回值；默认仓库管理员。 */
  viewerPermission?: string
}

interface MutableGithubComment {
  readonly id: string
  readonly author: string
  readonly body: string
  readonly createdAt: string
}

export const REPO = 'cnzgray/dsh-mattpocock-workflow'

const DEFAULT_COMMENTS: MutableGithubComment[] = [
  {
    id: 'IC_kwDODKw3uc5mifNR',
    author: 'bob',
    body: '补充验收标准',
    createdAt: '2026-11-13T09:00:00Z',
  },
  {
    id: 'IC_kwDODKw3uc5mifNS',
    author: 'carol',
    body: '上一次失败的原因',
    createdAt: '2026-11-13T10:00:00Z',
  },
]

function detailOutput(issue: MutableGithubIssue): string {
  return JSON.stringify({
    ...GH_ISSUE_DETAIL,
    title: issue.title ?? '右侧栏任务面板 MVP',
    body: issue.body ?? '## 目标\n\n在面板里看工单。',
    state: issue.state,
    labels: issue.labels.map((name) => ({ name })),
    assignees: issue.assignees.map((login) => ({ login })),
    comments: (issue.comments ?? DEFAULT_COMMENTS).map((comment) => ({
      id: comment.id,
      author: { login: comment.author },
      body: comment.body,
      createdAt: comment.createdAt,
    })),
  })
}

/** 一个会真正落地 `gh issue edit` / `close` / `reopen` 的假后端。 */
function mutableGithubRunner(issue: MutableGithubIssue): {
  readonly runner: CommandRunner
  readonly calls: string[][]
} {
  const calls: string[][] = []
  const runner: CommandRunner = (command, args, options) => {
    calls.push([command, ...args])
    if (command === 'git') return Promise.resolve({ stdout: GIT_REMOTES_OUTPUT, stderr: '' })

    if (args[0] === 'repo' && args[1] === 'view') {
      return Promise.resolve({
        stdout:
          issue.viewerPermission === undefined
            ? GH_VIEWER_PERMISSION_OUTPUT
            : JSON.stringify({ viewerPermission: issue.viewerPermission }),
        stderr: '',
      })
    }
    if (args[0] === 'label' && args[1] === 'list') {
      return Promise.resolve({ stdout: GH_LABELS_OUTPUT, stderr: '' })
    }
    if (args[0] === 'api' && (args[1] ?? '').endsWith('/assignees')) {
      return Promise.resolve({ stdout: GH_ASSIGNEES_OUTPUT, stderr: '' })
    }
    if (args[0] !== 'issue') {
      return Promise.reject(
        new CommandError('failed', 'unexpected', `unexpected gh ${args.join(' ')}`, 1),
      )
    }
    if (issue.deleted === true) {
      return Promise.reject(
        new CommandError(
          'failed',
          'gh 退出码 1',
          'Could not resolve to an Issue or PullRequest with the number of 15.',
          1,
        ),
      )
    }

    switch (args[1] ?? '') {
      case 'view':
        return Promise.resolve({ stdout: detailOutput(issue), stderr: '' })
      case 'edit':
        applyGithubEdit(issue, args, options)
        return Promise.resolve({ stdout: '', stderr: '' })
      case 'comment': {
        const comments = issue.comments ?? DEFAULT_COMMENTS
        issue.comments = [
          ...comments,
          {
            id: `IC_new_${String(comments.length + 1)}`,
            author: 'me',
            body: options?.stdin ?? '',
            createdAt: '2026-11-13T11:00:00Z',
          },
        ]
        return Promise.resolve({ stdout: '', stderr: '' })
      }
      case 'close':
        issue.state = 'CLOSED'
        return Promise.resolve({ stdout: '', stderr: '' })
      case 'reopen':
        issue.state = 'OPEN'
        return Promise.resolve({ stdout: '', stderr: '' })
      case 'delete':
        issue.deleted = true
        return Promise.resolve({ stdout: '', stderr: '' })
      default:
        return Promise.reject(
          new CommandError('failed', 'unexpected', `unexpected gh ${args.join(' ')}`, 1),
        )
    }
  }
  return { runner, calls }
}

function applyGithubEdit(
  issue: MutableGithubIssue,
  args: readonly string[],
  options?: { readonly stdin?: string },
): void {
  for (let index = 3; index + 1 < args.length; index += 2) {
    const flag = args[index]
    const value = args[index + 1] ?? ''
    if (flag === '--title') issue.title = value
    if (flag === '--body-file') issue.body = options?.stdin ?? ''
    if (flag === '--add-label' && !issue.labels.includes(value)) issue.labels.push(value)
    if (flag === '--remove-label') issue.labels = issue.labels.filter((label) => label !== value)
    if (flag === '--add-assignee' && !issue.assignees.includes(value)) {
      issue.assignees.push(value)
    }
    if (flag === '--remove-assignee') {
      issue.assignees = issue.assignees.filter((login) => login !== value)
    }
  }
}

export function mutableTracker(issue: MutableGithubIssue): { tracker: Tracker; calls: string[][] } {
  const recorded = mutableGithubRunner(issue)
  return {
    tracker: createGithubTracker({ run: recorded.runner, now: () => NOW }),
    calls: recorded.calls,
  }
}
