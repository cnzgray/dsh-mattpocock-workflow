/**
 * 列表行的悬停卡：补上行内被折叠或省略的完整信息。
 *
 * 只消费列表快照，不发任何请求；卡片是视觉预览，不进入 Tab 顺序也不抢焦点：
 * 完整内容仍由点击行打开的详情负责。定位以面板矩形为边界，不会盖到主界面。
 */
import type { CSSProperties } from 'react'
import * as React from 'react'

import type { TicketAuthor, TicketSnapshot } from '../protocol/tracker.ts'
import { authorName } from './author-text.ts'
import {
  HOVER_CARD_MARGIN,
  HOVER_CARD_WIDTH,
  placeHoverCard,
  type HoverCardPlacement,
  type HoverRect,
} from './hover-card-position.ts'
import { useI18n } from './i18n.tsx'
import type { Translate } from './i18n-runtime.ts'
import { formatRelativeTime } from './relative-time.ts'
import { CATEGORY_BADGES } from './task-panel-styles.ts'
import { TicketAvatar } from './ticket-avatar.tsx'
import { blockerItems } from './ticket-blockers.tsx'
import {
  HOVER_CARD_EXCERPT_STYLE,
  HOVER_CARD_FOOTER_STYLE,
  HOVER_CARD_GRID_STYLE,
  HOVER_CARD_HEADER_STYLE,
  HOVER_CARD_LABEL_STYLE,
  HOVER_CARD_LABELS_STYLE,
  HOVER_CARD_LOGIN_STYLE,
  HOVER_CARD_PEOPLE_STYLE,
  HOVER_CARD_PERSON_NAME_STYLE,
  HOVER_CARD_PERSON_STYLE,
  HOVER_CARD_REF_STYLE,
  HOVER_CARD_STYLE,
  HOVER_CARD_TITLE_STYLE,
  HOVER_CARD_VALUE_STYLE,
} from './ticket-hover-card-styles.ts'
import { LABEL_BADGE_STYLE } from './ticket-row-styles.ts'
import { formatTime } from './ticket-timeline.tsx'
import { extraLabelsOf, TicketStatusBadge } from './ticket-visuals.tsx'

/** 悬停卡依赖。 */
export interface TicketHoverCardProps {
  readonly ticket: TicketSnapshot
  /** 当前列表里的全部票；用来判断父级是否也在列表里。 */
  readonly tickets: readonly TicketSnapshot[]
  /** 锚定行的视口矩形。 */
  readonly anchor: HoverRect
  /** 面板的视口矩形；卡片宽高与夹紧都以它为界。 */
  readonly bounds: HoverRect
  /** 当前时间（毫秒），用于相对时间。 */
  readonly now: number
  readonly onPointerEnter: () => void
  readonly onPointerLeave: () => void
}

/**
 * 渲染一张工单的悬停卡。
 * @param props - 工单、列表、锚点、面板边界与指针进出回调。
 * @returns 固定定位在面板内的卡片。
 */
export function TicketHoverCard(props: TicketHoverCardProps): React.ReactElement {
  const { t } = useI18n()
  const cardRef = React.useRef<HTMLDivElement>(null)
  const [position, setPosition] = React.useState<HoverCardPlacement | null>(null)
  const { ticket } = props
  const width = Math.max(0, Math.min(HOVER_CARD_WIDTH, props.bounds.width - HOVER_CARD_MARGIN * 2))
  const maxHeight = Math.max(0, props.bounds.height - HOVER_CARD_MARGIN * 2)

  React.useLayoutEffect(() => {
    const card = cardRef.current
    if (card === null) return
    const rect = card.getBoundingClientRect()
    setPosition(
      placeHoverCard(props.anchor, { width: rect.width, height: rect.height }, props.bounds),
    )
  }, [props.anchor, props.bounds, ticket.ref, ticket.updatedAt])

  return (
    <div
      ref={cardRef}
      data-testid="ticket-hover-card"
      aria-hidden="true"
      style={{
        ...HOVER_CARD_STYLE,
        width,
        maxHeight,
        top: position?.top ?? 0,
        left: position?.left ?? 0,
        visibility: position === null ? 'hidden' : 'visible',
      }}
      onPointerEnter={props.onPointerEnter}
      onPointerLeave={props.onPointerLeave}
      onPointerDown={(event) => {
        // 卡片内拖动滚动条或选中文本不应触发「卡片外按下」的收起。
        event.stopPropagation()
      }}
    >
      <HoverHeader ticket={ticket} />
      <div style={HOVER_CARD_TITLE_STYLE}>{ticket.title}</div>
      {ticket.excerpt === undefined ? null : (
        <div data-testid="hover-excerpt" style={HOVER_CARD_EXCERPT_STYLE}>
          {ticket.excerpt}
        </div>
      )}
      <HoverDetails ticket={ticket} tickets={props.tickets} now={props.now} />
      <div style={HOVER_CARD_FOOTER_STYLE}>{t('tickets.hover.openHint')}</div>
    </div>
  )
}

/** 卡片头部：编号、状态与分类。 */
function HoverHeader(props: { readonly ticket: TicketSnapshot }): React.ReactElement {
  const { ticket } = props

  return (
    <div style={HOVER_CARD_HEADER_STYLE}>
      <span data-testid="hover-ref" style={HOVER_CARD_REF_STYLE}>
        {ticket.number === null ? ticket.ref : `#${String(ticket.number)}`}
      </span>
      <TicketStatusBadge status={ticket.status} />
      {ticket.category === null ? null : (
        <span style={CATEGORY_BADGES[ticket.category]}>{ticket.category}</span>
      )}
    </div>
  )
}

/** 元信息：全部标签、人员、时间、评论、阻塞与父级。 */
function HoverDetails(props: {
  readonly ticket: TicketSnapshot
  readonly tickets: readonly TicketSnapshot[]
  readonly now: number
}): React.ReactElement {
  const { t } = useI18n()
  const { ticket } = props
  const extraLabels = extraLabelsOf(ticket)
  const blockers = blockerItems(ticket, props.tickets)
  const parent = ticket.parent
  const parentOutside = parent !== undefined && !props.tickets.some((item) => item.ref === parent)

  return (
    <div style={HOVER_CARD_GRID_STYLE}>
      {extraLabels.length === 0 ? null : (
        <HoverField label={t('tickets.hover.labels')} valueStyle={HOVER_CARD_LABELS_STYLE}>
          {extraLabels.map((label) => (
            <span key={label} data-testid="hover-label" style={LABEL_BADGE_STYLE}>
              {label}
            </span>
          ))}
        </HoverField>
      )}
      {ticket.author === null ? null : (
        <HoverField label={t('tickets.hover.author')}>
          <PersonChip user={ticket.author} testId="hover-author-avatar" />
        </HoverField>
      )}
      {ticket.assignees.length === 0 ? null : (
        <HoverField label={t('tickets.hover.assignees')} valueStyle={HOVER_CARD_PEOPLE_STYLE}>
          {ticket.assignees.map((user) => (
            <PersonChip
              key={user.login}
              user={user}
              role="assignee"
              testId="hover-assignee-avatar"
            />
          ))}
        </HoverField>
      )}
      <HoverField label={t('tickets.hover.created')}>
        {timeText(ticket.createdAt, props.now, t)}
      </HoverField>
      <HoverField label={t('tickets.hover.updated')}>
        {timeText(ticket.updatedAt, props.now, t)}
      </HoverField>
      {ticket.commentCount === undefined ? null : (
        <HoverField label={t('tickets.hover.comments')}>
          <span data-testid="hover-comments">{String(ticket.commentCount)}</span>
        </HoverField>
      )}
      {ticket.openBlockers === 0 ? null : (
        <HoverField label={t('tickets.hover.blockedLabel')}>
          {blockers.length === 0
            ? t('tickets.hover.blocked', { count: ticket.openBlockers })
            : t('tickets.hover.blockedRefs', {
                count: blockers.length,
                refs: blockers.map((item) => item.ref).join(t('common.listSeparator')),
              })}
        </HoverField>
      )}
      {parent === undefined ? null : (
        <HoverField label={t('tickets.hover.parentLabel')}>
          {parentOutside ? t('tickets.hover.parentOutside', { parent }) : parent}
        </HoverField>
      )}
    </div>
  )
}

/** 元信息里的一行：左侧字段名，右侧字段值；值的排布由调用方决定。 */
function HoverField(props: {
  readonly label: string
  readonly children: React.ReactNode
  readonly valueStyle?: CSSProperties | undefined
}): React.ReactElement {
  return (
    <>
      <span style={HOVER_CARD_LABEL_STYLE}>{props.label}</span>
      <span style={props.valueStyle ?? HOVER_CARD_VALUE_STYLE}>{props.children}</span>
    </>
  )
}

/** 一个人的头像、展示名与登录名；没有展示名时名字本身就是登录名。 */
function PersonChip(props: {
  readonly user: TicketAuthor
  readonly role?: 'creator' | 'assignee' | undefined
  readonly testId: string
}): React.ReactElement {
  return (
    <span style={HOVER_CARD_PERSON_STYLE}>
      <TicketAvatar author={props.user} role={props.role} testId={props.testId} />
      <span style={HOVER_CARD_PERSON_NAME_STYLE}>{authorName(props.user)}</span>
      {props.user.displayName === null ? null : (
        <span style={HOVER_CARD_LOGIN_STYLE}>@{props.user.login}</span>
      )}
    </span>
  )
}

/** 绝对时刻加相对时间；相对时间解析失败时只留绝对时刻。 */
function timeText(value: string, now: number, t: Translate): string {
  const age = formatRelativeTime(value, now, t)
  const absolute = formatTime(value)
  return age.length === 0 ? absolute : `${absolute}${t('row.time.separator')}${age}`
}
