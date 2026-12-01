/**
 * 工单列表。每行左边是编号与标题，标题下一行是状态与分类；右边是技能按钮，
 * 不可开工时换成原因徽标。点击整行打开这张票的详情，不注入提示词；注入只走技能按钮。
 * 远端工单点编号复制网页地址，不打开详情。
 */
import * as React from 'react'

import { TRIAGE_LABELS } from '../protocol/labels.ts'
import type { TicketAuthor, TicketSnapshot } from '../protocol/tracker.ts'
import { authorName, authorTitle } from './author-text.ts'
import type { HoverRect } from './hover-card-position.ts'
import { useI18n } from './i18n.tsx'
import type { InjectionTarget, PromptInjection } from './injection.ts'
import { formatRelativeTime } from './relative-time.ts'
import { ManualSkillsMenu } from './manual-skills.tsx'
import { SkillActionBadge } from './skill-action-badge.tsx'
import {
  CARD_ACTION_BADGE_STYLE,
  CARD_ACTION_COLUMN_STYLE,
  CARD_FOCUSED_STYLE,
  CARD_ROW_STYLE,
  CARD_TITLE_STYLE,
  CATEGORY_BADGES,
  EMPTY_STYLE,
  LIST_STYLE,
} from './task-panel-styles.ts'
import { TicketAvatar } from './ticket-avatar.tsx'
import { TicketHoverCard } from './ticket-hover-card.tsx'
import { hoverTargetOf, useTicketHover } from './ticket-hover.ts'
import { TicketNumber } from './ticket-number.tsx'
import {
  ASSIGNEE_GROUP_STYLE,
  ASSIGNEE_MORE_STYLE,
  ASSIGNEE_NAME_STYLE,
  ASSIGNEE_PERSON_STYLE,
  AUTHOR_GROUP_STYLE,
  AUTHOR_NAME_STYLE,
  CARD_CONTENT_STYLE,
  CARD_META_STYLE,
  CARD_OPEN_STYLE,
  LABEL_BADGE_STYLE,
  PARENT_BADGE_STYLE,
  ROLE_LABEL_STYLE,
  ROW_AGE_STYLE,
  TICKET_EXCERPT_STYLE,
  TREE_CHILD_COUNT_STYLE,
  TREE_INDENT,
  TREE_TOGGLE_STYLE,
} from './ticket-row-styles.ts'
import type { TreeRow } from './ticket-tree.ts'
import { extraLabelsOf, TicketStatusBadge } from './ticket-visuals.tsx'
import type { RowFields } from './view-preference.ts'

/** 工单列表依赖。 */
export interface TicketListProps {
  readonly tickets: readonly TicketSnapshot[]
  /**
   * 父子布局的渲染行；省略时按平铺渲染。
   * 提供时 `tickets` 仍用于空状态判断，行序、层级与折叠都以 `rows` 为准。
   */
  readonly rows?: readonly TreeRow[] | undefined
  /** 收起 / 展开一个父票；只在父子布局里传入。 */
  readonly onToggleTree?: ((ref: string) => void) | undefined
  /** 列表为空时的提示：区分仓库本来没有工单和被筛选条件过滤掉。 */
  readonly emptyText: string
  /** 最近一次把提示词填入输入框的工单 `ref`。 */
  readonly injected: string | null
  readonly injection: PromptInjection
  /** 从概览跳过来要定位的工单 `ref`；只高亮，不改其他状态。 */
  readonly focused?: string | null | undefined
  /** 当前时间（毫秒），用于行内的相对创建时间。 */
  readonly now: number
  /** 行内显示哪些字段：创建人、创建时间、更新时间与分配人。 */
  readonly fields: RowFields
  readonly onPick: (ticket: TicketSnapshot) => void
  readonly onSkillAction: (ticket: TicketSnapshot, target: InjectionTarget) => void
  /** 手动技能：把手势提示词填进当前会话；与自动技能共用同一份注入状态。 */
  readonly onInject: (text: string, target: InjectionTarget) => void
  /** 列表底部的附加内容（加载更多哨兵）；跟着列表一起滚动。 */
  readonly footer?: React.ReactNode
}

/** 分类之外最多显示几个标签；超出的折成 `+N`，窄面板不被撑破。 */
const MAX_EXTRA_LABELS = 3

/** 行内最多显示几个分配人登录名；超出的折成 `+N`，完整名单放悬停说明。 */
const MAX_ROW_ASSIGNEES = 2

/** 行容器：滚动在外层，底部哨兵跟着卡片一起滚。 */
const ROWS_STYLE: React.CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: 6,
}

/**
 * 渲染过滤、排序后的工单。
 * @param props - 工单、注入状态与点击回调。
 * @returns 卡片列表或空状态。
 */
export function TicketList(props: TicketListProps): React.ReactElement {
  const renderedTickets =
    props.rows === undefined ? props.tickets : props.rows.map((row) => row.ticket)
  const hover = useTicketHover(renderedTickets)

  if (props.tickets.length === 0) {
    return (
      <div data-testid="empty" style={EMPTY_STYLE}>
        {props.emptyText}
      </div>
    )
  }

  const hovered = hover.hovered
  const activeTicket =
    hovered === null ? undefined : renderedTickets.find((ticket) => ticket.ref === hovered.ref)

  return (
    <>
      <div ref={hover.listRef} data-testid="ticket-scroll" style={LIST_STYLE}>
        <div role="list" data-testid="ticket-list" style={ROWS_STYLE}>
          {props.rows === undefined
            ? props.tickets.map((ticket) => (
                <TicketRow
                  key={ticket.ref}
                  ticket={ticket}
                  injected={ticket.ref === props.injected && ticket.skillAction !== 'none'}
                  injection={props.injection}
                  focused={ticket.ref === props.focused}
                  now={props.now}
                  fields={props.fields}
                  onPick={props.onPick}
                  onSkillAction={props.onSkillAction}
                  onInject={props.onInject}
                  onHoverStart={hover.open}
                  onHoverEnd={hover.leave}
                />
              ))
            : props.rows.map((row) => (
                <TicketRow
                  key={row.ticket.ref}
                  ticket={row.ticket}
                  row={row}
                  injected={row.ticket.ref === props.injected && row.ticket.skillAction !== 'none'}
                  injection={props.injection}
                  focused={row.ticket.ref === props.focused}
                  now={props.now}
                  fields={props.fields}
                  onPick={props.onPick}
                  onSkillAction={props.onSkillAction}
                  onInject={props.onInject}
                  onHoverStart={hover.open}
                  onHoverEnd={hover.leave}
                  {...(props.onToggleTree === undefined
                    ? {}
                    : { onToggleTree: props.onToggleTree })}
                />
              ))}
        </div>
        {props.footer}
      </div>
      {hovered === null || activeTicket === undefined ? null : (
        <TicketHoverCard
          key={activeTicket.ref}
          ticket={activeTicket}
          tickets={renderedTickets}
          anchor={hovered.anchor}
          bounds={hovered.bounds}
          now={props.now}
          onPointerEnter={hover.enterCard}
          onPointerLeave={hover.leaveCard}
        />
      )}
    </>
  )
}

interface TicketRowProps {
  readonly ticket: TicketSnapshot
  readonly row?: TreeRow | undefined
  readonly injected: boolean
  readonly injection: PromptInjection
  readonly focused: boolean
  readonly now: number
  readonly fields: RowFields
  readonly onPick: (ticket: TicketSnapshot) => void
  readonly onSkillAction: (ticket: TicketSnapshot, target: InjectionTarget) => void
  readonly onInject: (text: string, target: InjectionTarget) => void
  readonly onHoverStart: (ref: string, anchor: HoverRect, bounds: HoverRect) => void
  readonly onHoverEnd: (ref: string) => void
  readonly onToggleTree?: ((ref: string) => void) | undefined
}

function TicketRow(props: TicketRowProps): React.ReactElement {
  const { t } = useI18n()
  const { ticket } = props

  return (
    <div
      role="listitem"
      data-hover="card"
      // 卡片的表面在这一层：空白页边距也算行的一部分。内容区里垫着的按钮是键盘可达的
      // 打开入口，它的点击会和这里一样冒泡上来，所以只在行容器上挂一次。
      onClick={() => {
        props.onPick(ticket)
      }}
      style={{
        ...CARD_ROW_STYLE,
        ...(props.focused ? CARD_FOCUSED_STYLE : undefined),
        ...(props.row === undefined ? {} : { marginLeft: props.row.depth * TREE_INDENT }),
      }}
    >
      <div
        data-testid="ticket-row"
        data-ref={ticket.ref}
        data-depth={props.row === undefined ? undefined : String(props.row.depth)}
        data-focused={props.focused ? 'true' : undefined}
        style={CARD_CONTENT_STYLE}
        onPointerEnter={(event) => {
          // 触屏没有悬停语义：点按会先触发 pointerenter，不能把它当成停留。
          if (event.pointerType === 'touch') return
          const target = hoverTargetOf(event.currentTarget)
          props.onHoverStart(ticket.ref, target.anchor, target.bounds)
        }}
        onPointerLeave={(event) => {
          if (event.pointerType === 'touch') return
          props.onHoverEnd(ticket.ref)
        }}
      >
        <button
          type="button"
          data-testid="ticket-open"
          aria-label={t('tickets.a11y.open', { ref: ticket.ref, title: ticket.title })}
          style={CARD_OPEN_STYLE}
        />
        <span style={CARD_TITLE_STYLE}>
          {props.row?.hasChildren === true ? (
            <button
              type="button"
              data-testid="tree-toggle"
              aria-expanded={props.row.expanded}
              aria-label={t(props.row.expanded ? 'tree.collapse' : 'tree.expand', {
                ref: ticket.ref,
                title: ticket.title,
              })}
              onClick={(event) => {
                // 折叠是行内的独立动作：不要顺带打开详情。
                event.stopPropagation()
                props.onToggleTree?.(ticket.ref)
              }}
              style={TREE_TOGGLE_STYLE}
            >
              <span aria-hidden="true">{props.row.expanded ? '▾' : '▸'}</span>
            </button>
          ) : null}
          <TicketNumber ticket={ticket} />
          {ticket.title}
        </span>
        <MetaRow ticket={ticket} row={props.row} now={props.now} fields={props.fields} />
        {ticket.excerpt === undefined ? null : (
          <span data-testid="ticket-excerpt" style={TICKET_EXCERPT_STYLE}>
            {ticket.excerpt}
          </span>
        )}
      </div>
      <TicketRowActions
        ticket={ticket}
        injected={props.injected}
        injection={props.injection}
        onSkillAction={props.onSkillAction}
        onInject={props.onInject}
      />
    </div>
  )
}

/** 行右列：自动技能徽标在上；开放票再加手动技能菜单。 */
function TicketRowActions(props: {
  readonly ticket: TicketSnapshot
  readonly injected: boolean
  readonly injection: PromptInjection
  readonly onSkillAction: (ticket: TicketSnapshot, target: InjectionTarget) => void
  readonly onInject: (text: string, target: InjectionTarget) => void
}): React.ReactElement {
  return (
    <div style={CARD_ACTION_COLUMN_STYLE}>
      <SkillActionBadge
        ticket={props.ticket}
        injected={props.injected}
        injection={props.injection}
        onSkillAction={props.onSkillAction}
        style={CARD_ACTION_BADGE_STYLE}
      />
      {props.ticket.state === 'open' ? (
        <ManualSkillsMenu
          refText={props.ticket.ref}
          injection={props.injection}
          onInject={props.onInject}
        />
      ) : null}
    </div>
  )
}

function MetaRow(props: {
  readonly ticket: TicketSnapshot
  readonly row?: TreeRow | undefined
  readonly now: number
  readonly fields: RowFields
}): React.ReactElement {
  const { t } = useI18n()
  const { ticket, row } = props
  const extra = extraLabelsOf(ticket)
  const { shown, hidden } = pickRowLabels(extra, MAX_EXTRA_LABELS)
  // 两个人员区同时出现时只靠头像和名字无法区分谁是谁，补角色标签。
  const showRoles =
    props.fields.showAssignees &&
    ticket.assignees.length > 0 &&
    props.fields.showAuthor &&
    ticket.author !== null

  return (
    <span style={CARD_META_STYLE}>
      <TicketStatusBadge status={ticket.status} />
      {ticket.category === null ? null : (
        <span style={CATEGORY_BADGES[ticket.category]}>{ticket.category}</span>
      )}
      {row?.hasChildren === true ? (
        <span data-testid="tree-child-count" style={TREE_CHILD_COUNT_STYLE}>
          {t('tree.childCount', { count: row.childCount })}
        </span>
      ) : null}
      {row?.parentOutside === true && ticket.parent !== undefined ? (
        <span
          data-testid="parent-badge"
          title={t('tree.parentOutsideTitle', { parent: ticket.parent })}
          style={PARENT_BADGE_STYLE}
        >
          {t('tree.parentBadge', { parent: ticket.parent })}
        </span>
      ) : null}
      {shown.map((label) => (
        <span key={label} data-testid="ticket-label" style={LABEL_BADGE_STYLE}>
          {label}
        </span>
      ))}
      {hidden > 0 ? (
        <span data-testid="ticket-label-more" style={LABEL_BADGE_STYLE}>
          +{String(hidden)}
        </span>
      ) : null}
      {props.fields.showAssignees && ticket.assignees.length > 0 ? (
        <AssigneeMeta assignees={ticket.assignees} showRole={showRoles} />
      ) : null}
      {props.fields.showAuthor && ticket.author !== null ? (
        <AuthorMeta author={ticket.author} showRole={showRoles} />
      ) : null}
      <TimeMeta
        createdAt={ticket.createdAt}
        updatedAt={ticket.updatedAt}
        now={props.now}
        fields={props.fields}
        authorShown={props.fields.showAuthor && ticket.author !== null}
      />
    </span>
  )
}

/** 分配人区：头像 + 名字，最多两个，其余折成 `+N`；没有头像时退回首字母色块。 */
function AssigneeMeta(props: {
  readonly assignees: readonly TicketAuthor[]
  /** 创建人也在同一行时，标出这一组是分配人。 */
  readonly showRole: boolean
}): React.ReactElement {
  const { t } = useI18n()
  const separator = t('row.assigneesSeparator')
  const all = props.assignees.map((author) => authorName(author)).join(separator)
  const shown = props.assignees.slice(0, MAX_ROW_ASSIGNEES)
  const hidden = props.assignees.length - shown.length

  return (
    <span
      role="group"
      data-testid="ticket-assignees"
      aria-label={t('row.assigneesA11y', { names: all })}
      title={t('row.assigneesTitle', { names: all })}
      style={ASSIGNEE_GROUP_STYLE}
    >
      {props.showRole ? (
        <span data-testid="ticket-assignees-role" aria-hidden="true" style={ROLE_LABEL_STYLE}>
          {t('row.showAssignees')}
        </span>
      ) : null}
      {shown.map((author) => (
        <span key={author.login} style={ASSIGNEE_PERSON_STYLE}>
          <TicketAvatar author={author} role="assignee" testId="ticket-assignee-avatar" />
          <span data-testid="ticket-assignee" style={ASSIGNEE_NAME_STYLE}>
            {authorName(author)}
          </span>
        </span>
      ))}
      {hidden > 0 ? (
        <span
          data-testid="ticket-assignee-more"
          title={t('row.assigneesMoreTitle', { count: hidden, names: all })}
          style={ASSIGNEE_MORE_STYLE}
        >
          +{String(hidden)}
        </span>
      ) : null}
    </span>
  )
}

/** 创建人：头像与用户名锁成一组；时间区独立，没有创建人的行也能显示更新时间。 */
function AuthorMeta(props: {
  readonly author: TicketAuthor
  /** 分配人也在同一行时，标出这一组是创建人。 */
  readonly showRole: boolean
}): React.ReactElement {
  const { t } = useI18n()
  const { author } = props
  const name = authorName(author)
  const full = authorTitle(author, t)

  return (
    <span data-testid="ticket-author-group" style={AUTHOR_GROUP_STYLE}>
      {props.showRole ? (
        <span data-testid="ticket-author-role" aria-hidden="true" style={ROLE_LABEL_STYLE}>
          {t('row.showAuthor')}
        </span>
      ) : null}
      <TicketAvatar author={author} />
      <span data-testid="ticket-author" title={full} style={AUTHOR_NAME_STYLE}>
        {name}
      </span>
    </span>
  )
}

/**
 * 行内时间区：创建与更新两段各自受开关控制，都关掉时不渲染。
 * 创建人就在同一行且只显示创建时间时，保持加入开关前的裸相对时间；
 * 与更新时间同排、创建人被藏起来或这一行没有创建人时，加「创建」前缀点明含义。
 * 任一时间无法解析时省略对应段。
 */
function TimeMeta(props: {
  readonly createdAt: string
  readonly updatedAt: string
  readonly now: number
  readonly fields: RowFields
  /** 这一行当前是否真的渲染了创建人。 */
  readonly authorShown: boolean
}): React.ReactElement | null {
  const { t } = useI18n()
  const createdAge = props.fields.showCreatedAt
    ? formatRelativeTime(props.createdAt, props.now, t)
    : ''
  const updatedAge = props.fields.showUpdatedAt
    ? formatRelativeTime(props.updatedAt, props.now, t)
    : ''
  const segments: string[] = []

  if (createdAge.length > 0) {
    const bare = !props.fields.showUpdatedAt && props.authorShown
    segments.push(bare ? createdAge : t('row.time.created', { age: createdAge }))
  }
  if (updatedAge.length > 0) segments.push(t('row.time.updated', { age: updatedAge }))
  if (segments.length === 0) return null

  return (
    <span
      data-testid="ticket-age"
      title={t('tickets.age.title', { created: props.createdAt, updated: props.updatedAt })}
      style={ROW_AGE_STYLE}
    >
      {segments.join(t('row.time.separator'))}
    </span>
  )
}

/**
 * 从分类之外的标签里挑出行内要显示的几个：状态标签先占位，其余按后端顺序补到上限。
 * 显示的标签仍按后端返回的顺序排列；上限与 `+N` 的收敛规则不变，只是被折掉的不会是状态标签。
 * @param labels - 分类之外的标签，保持后端返回的顺序。
 * @param limit - 行内最多显示几个标签。
 * @returns 要显示的标签（仍按后端顺序）与折叠掉的个数。
 */
function pickRowLabels(
  labels: readonly string[],
  limit: number,
): { readonly shown: readonly string[]; readonly hidden: number } {
  const isTriageLabel = (label: string): boolean => TRIAGE_LABELS.includes(label)
  const chosen = new Set<number>()
  // 两轮：先给状态标签占位，再用其余标签补齐剩下的位置。
  const fill = (accept: (label: string) => boolean): void => {
    for (const [index, label] of labels.entries()) {
      if (chosen.size >= limit) return
      if (accept(label)) chosen.add(index)
    }
  }
  fill(isTriageLabel)
  fill((label) => !isTriageLabel(label))

  const shown = labels.filter((_, index) => chosen.has(index))
  return { shown, hidden: labels.length - shown.length }
}
