/**
 * 详情头部的技能按钮：可开工时是自动技能徽标，被阻塞且有阻塞引用时换成「阻塞 N」disclosure。
 * 判定在 core、宿主把结果附在快照上，这里只展示快照里的技能动作与原因，不重新判定。
 */
import * as React from 'react'

import type { TicketSnapshot } from '../protocol/tracker.ts'
import { useI18n } from './i18n.tsx'
import type { InjectionTarget, PromptInjection } from './injection.ts'
import { SkillActionBadge } from './skill-action-badge.tsx'
import { actionBadgeLabel, actionHint } from './skill-action-text.ts'
import { BlockersToggle } from './ticket-blockers.tsx'

/** 详情头部动作的依赖。 */
export interface TicketHeaderActionProps {
  /** 当前快照里的那一行；按引用打开、快照里没有这张票时为 null。 */
  readonly ticket: TicketSnapshot | null
  readonly canExpandBlockers: boolean
  readonly expanded: boolean
  readonly onToggleBlockers: () => void
  readonly injected: string | null
  readonly injection: PromptInjection
  readonly onSkillAction: (ticket: TicketSnapshot, target: InjectionTarget) => void
}

/**
 * 头部的技能按钮，或被阻塞且有阻塞引用时的「阻塞 N」disclosure。
 * @param props - 快照行、阻塞展开状态与注入入口。
 * @returns 技能徽标或阻塞 disclosure；没有快照行时不渲染。
 */
export function TicketHeaderAction(props: TicketHeaderActionProps): React.ReactElement | null {
  const { t } = useI18n()
  const { ticket } = props
  if (ticket === null) return null

  if (props.canExpandBlockers) {
    return (
      <BlockersToggle
        label={actionBadgeLabel(ticket, t)}
        hint={actionHint(ticket, t)}
        expanded={props.expanded}
        onToggle={props.onToggleBlockers}
      />
    )
  }

  return (
    <SkillActionBadge
      ticket={ticket}
      injected={props.injected === ticket.ref && ticket.skillAction !== 'none'}
      injection={props.injection}
      onSkillAction={props.onSkillAction}
    />
  )
}
