/**
 * 手动技能：面板不从标签或阶段推导，只在帮助页列出适用场景，
 * 并在列表行与开放工单的详情头部给出手势入口，由用户按当前问题自己决定是否触发。
 *
 * 技能名来自流程定义，场景文案在词典里；帮助页目录与两个菜单入口共用同一份数据，
 * 避免多处对「哪个技能、什么时候用」各写一套。
 */
import * as React from 'react'
import type { CSSProperties } from 'react'

import { MANUAL_SKILL_IDS, MANUAL_SKILLS, type ManualSkillId } from '../protocol/flow.ts'
import { useI18n } from './i18n.tsx'
import { ChevronDownIcon, InsertDraftIcon, NewSessionIcon, SparklesIcon } from './icons.tsx'
import type { InjectionTarget, PromptInjection } from './injection.ts'
import type { MessageKey } from './messages.ts'
import { manualSkillPrompt } from './prompts.ts'
import { COLORS, MONO_FONT } from './task-panel-styles.ts'

/** 每个手动技能适合的场景；帮助页目录与菜单悬停说明共用。 */
const HINT_KEYS: Readonly<Record<ManualSkillId, MessageKey>> = {
  research: 'manualSkill.research',
  codebaseDesign: 'manualSkill.codebaseDesign',
  prototype: 'manualSkill.prototype',
  askMatt: 'manualSkill.askMatt',
}

const CARD_STYLE: CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: 8,
  padding: '12px 14px',
  border: `1px solid ${COLORS.border}`,
  borderRadius: 10,
}

const HEADING_STYLE: CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: 5,
  margin: 0,
  fontSize: 13,
  fontWeight: 600,
  color: COLORS.text,
}

const INTRO_STYLE: CSSProperties = {
  margin: 0,
  color: COLORS.secondary,
  fontSize: 12,
  lineHeight: 1.6,
}

const LIST_STYLE: CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: 8,
  margin: 0,
  padding: 0,
  listStyle: 'none',
}

const ITEM_STYLE: CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: 2,
}

const ITEM_SKILL_STYLE: CSSProperties = {
  fontFamily: MONO_FONT,
  fontSize: 12,
  color: COLORS.text,
}

const ITEM_HINT_STYLE: CSSProperties = {
  fontSize: 12,
  color: COLORS.secondary,
  lineHeight: 1.6,
}

/** 列表行里的手动技能入口：触发器与浮层共用定位上下文。 */
const MENU_WRAP_STYLE: CSSProperties = {
  position: 'relative',
  display: 'inline-flex',
}

/** 触发器与自动技能徽标同一形状：22px 高、6px 圆角、12px 字，底色由 currentColor 调出。 */
const MENU_TRIGGER_STYLE: CSSProperties = {
  display: 'inline-flex',
  alignItems: 'center',
  gap: 4,
  boxSizing: 'border-box',
  borderWidth: 1,
  borderStyle: 'solid',
  borderRadius: 6,
  height: 22,
  padding: '0 8px 0 5px',
  color: COLORS.secondary,
  cursor: 'pointer',
  fontSize: 12,
  fontWeight: 500,
  fontFamily: 'inherit',
  lineHeight: '20px',
  whiteSpace: 'nowrap',
}

/** 展开时用与悬停一致的底色，让触发器与浮层连成一组。 */
const MENU_TRIGGER_OPEN_STYLE: CSSProperties = {
  borderColor: 'color-mix(in srgb, currentColor 55%, transparent)',
  background: 'color-mix(in srgb, currentColor 20%, transparent)',
  color: COLORS.text,
}

const MENU_CHEVRON_STYLE: CSSProperties = {
  display: 'inline-flex',
  alignItems: 'center',
  flex: 'none',
  transition: 'transform 120ms cubic-bezier(0.2, 0.8, 0.2, 1)',
}

/** 浮层最大高度；与展开方向判断共用，避免向下展开后被滚动区裁掉。 */
const MENU_MAX_HEIGHT = 480

/** 浮层：贴着触发器展开；宽面板两栏、窄面板单列，行靠近底边时改向上。 */
const MENU_PANEL_STYLE: CSSProperties = {
  position: 'absolute',
  right: 0,
  zIndex: 20,
  display: 'flex',
  flexDirection: 'column',
  gap: 4,
  width: 252,
  maxHeight: `min(70vh, ${String(MENU_MAX_HEIGHT)}px)`,
  // 只纵向滚动；横轴必须显式关掉，否则 overflow-y:auto 会把横轴也算成 auto。
  overflowX: 'hidden',
  overflowY: 'auto',
  padding: 6,
  border: `1px solid ${COLORS.border}`,
  borderRadius: 10,
  background: COLORS.surfaceRaised,
  boxShadow: '0 12px 28px rgba(0, 0, 0, 0.18), 0 0 0 0.5px rgba(0, 0, 0, 0.06)',
}

/** 浮层顶部的短说明：为什么这些技能不在自动推荐里。 */
const MENU_HEADING_STYLE: CSSProperties = {
  margin: 0,
  padding: '2px 6px 2px',
  color: COLORS.tertiary,
  fontSize: 11,
  lineHeight: 1.4,
}

/** 每个手势是一组分裂动作：左段填当前会话，右段用同一段提示词开新会话。 */
const MENU_ITEM_GROUP_STYLE: CSSProperties = {
  display: 'flex',
  alignItems: 'stretch',
  boxSizing: 'border-box',
  width: '100%',
  border: `1px solid var(--manual-skill-item-border, ${COLORS.border})`,
  borderRadius: 8,
  background: 'var(--manual-skill-item-bg, transparent)',
}

const MENU_ITEM_ACTION_STYLE: CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: 8,
  flex: 1,
  minWidth: 0,
  padding: '7px 9px',
  color: COLORS.text,
  background: 'transparent',
  border: 0,
  cursor: 'pointer',
  font: 'inherit',
  textAlign: 'left',
}

const MENU_ITEM_NEW_STYLE: CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  flex: 'none',
  width: 34,
  padding: 0,
  color: COLORS.text,
  background: 'transparent',
  border: 0,
  borderLeft: `1px solid var(--manual-skill-item-border, ${COLORS.border})`,
  cursor: 'pointer',
}

const MENU_ITEM_TEXT_STYLE: CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: 2,
  flex: 1,
  minWidth: 0,
}

const MENU_SKILL_STYLE: CSSProperties = {
  fontFamily: MONO_FONT,
  fontSize: 12,
  fontWeight: 500,
  whiteSpace: 'nowrap',
}

const MENU_HINT_STYLE: CSSProperties = {
  color: COLORS.secondary,
  fontSize: 11,
  lineHeight: 1.45,
}

const MENU_ITEM_ICON_STYLE: CSSProperties = {
  display: 'inline-flex',
  flex: 'none',
  color: `var(--manual-skill-item-icon, ${COLORS.tertiary})`,
  transform: 'var(--manual-skill-item-icon-transform, none)',
}

const MENU_FOOTER_STYLE: CSSProperties = {
  margin: '2px 0 0',
  padding: '5px 7px 2px',
  borderTop: `1px solid ${COLORS.border}`,
  color: COLORS.tertiary,
  fontSize: 11,
  lineHeight: 1.45,
}

/**
 * 帮助页上的手动技能目录：每个技能的手势与适用场景，说明为什么不在自动推荐里。
 * @returns 一张只读的目录卡片。
 */
export function ManualSkillsHelp(): React.ReactElement {
  const { t } = useI18n()
  return (
    <section data-testid="manual-skills-help" style={CARD_STYLE}>
      <h3 style={HEADING_STYLE}>
        <SparklesIcon />
        {t('manualSkill.title')}
      </h3>
      <p style={INTRO_STYLE}>{t('manualSkill.help.intro')}</p>
      <ul style={LIST_STYLE}>
        {MANUAL_SKILL_IDS.map((id) => (
          <li key={id} data-manual-skill={MANUAL_SKILLS[id].name} style={ITEM_STYLE}>
            <code style={ITEM_SKILL_STYLE}>/{MANUAL_SKILLS[id].name}</code>
            <span style={ITEM_HINT_STYLE}>{t(HINT_KEYS[id])}</span>
          </li>
        ))}
      </ul>
    </section>
  )
}

/** 下方放不下且上方更宽时向上展开，避免被滚动区裁掉。 */
function menuOpensUp(rect: DOMRect): boolean {
  const needed = Math.min(window.innerHeight * 0.7, MENU_MAX_HEIGHT) + 8
  const below = window.innerHeight - rect.bottom
  return below < needed && rect.top > below
}

/** 列表行里的手动技能菜单依赖。 */
export interface ManualSkillsMenuProps {
  readonly refText: string
  readonly injection: PromptInjection
  readonly onInject: (text: string, target: InjectionTarget) => void
}

/**
 * 列表行的手动技能入口：触发器只占一行小字，浮层展开四个手势与各自的适用场景。
 * 点击任一项把「手势 + 引用」填进当前会话；没有可用会话时菜单仍可打开，但条目禁用并说明原因。
 * 触发器与浮层的点击都不冒泡，避免顺带打开工单详情。
 * @param props - 工单引用、注入端口与注入回调。
 * @returns 手动技能触发器与按需展开的浮层。
 */
export function ManualSkillsMenu(props: ManualSkillsMenuProps): React.ReactElement {
  const { t } = useI18n()
  const [open, setOpen] = React.useState(false)
  const [up, setUp] = React.useState(false)
  const wrapRef = React.useRef<HTMLDivElement>(null)
  const triggerRef = React.useRef<HTMLButtonElement>(null)
  const menuId = React.useId()
  useMenuDismiss(open, wrapRef, triggerRef, setOpen)

  return (
    <div
      ref={wrapRef}
      data-testid="manual-skills-menu"
      onClick={(event) => {
        event.stopPropagation()
      }}
      style={MENU_WRAP_STYLE}
    >
      <button
        ref={triggerRef}
        type="button"
        data-testid="manual-skills-trigger"
        data-ref={props.refText}
        data-manual-skill-trigger=""
        data-hover="action"
        aria-label={t('manualSkill.label')}
        title={t('manualSkill.triggerHint')}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={() => {
          if (!open) {
            const rect = triggerRef.current?.getBoundingClientRect()
            if (rect !== undefined) setUp(menuOpensUp(rect))
          }
          setOpen((value) => !value)
        }}
        style={{ ...MENU_TRIGGER_STYLE, ...(open ? MENU_TRIGGER_OPEN_STYLE : undefined) }}
      >
        <SparklesIcon />
        {t('manualSkill.label')}
        <span
          data-manual-skill-chevron=""
          style={{ ...MENU_CHEVRON_STYLE, transform: open ? 'rotate(180deg)' : undefined }}
        >
          <ChevronDownIcon />
        </span>
      </button>
      {open ? (
        <div
          id={menuId}
          role="menu"
          aria-label={t('manualSkill.label')}
          data-manual-skill-menu=""
          data-side={up ? 'up' : 'down'}
          style={{
            ...MENU_PANEL_STYLE,
            ...(up ? { bottom: 'calc(100% + 6px)' } : { top: 'calc(100% + 6px)' }),
          }}
        >
          <p style={MENU_HEADING_STYLE}>{t('manualSkill.menuHint')}</p>
          {MANUAL_SKILL_IDS.map((id) => (
            <ManualSkillMenuItem
              key={id}
              id={id}
              refText={props.refText}
              canInsertCurrent={props.injection.canInjectCurrent}
              canStartNewSession={props.injection.canStartNewSession}
              onPick={(prompt, target) => {
                setOpen(false)
                props.onInject(prompt, target)
              }}
            />
          ))}
          <ManualSkillsFooter injection={props.injection} />
        </div>
      ) : null}
    </div>
  )
}

/** 浮层里的一项：左段填当前会话，右段用同一段提示词开新会话。 */
function ManualSkillMenuItem(props: {
  readonly id: ManualSkillId
  readonly refText: string
  readonly canInsertCurrent: boolean
  readonly canStartNewSession: boolean
  readonly onPick: (prompt: string, target: InjectionTarget) => void
}): React.ReactElement {
  const { t } = useI18n()
  const prompt = manualSkillPrompt(props.id, props.refText)
  const currentTitle = `${t(HINT_KEYS[props.id])}${t('common.hintSeparator')}${t('manualSkill.fill', { prompt })}`
  const newSessionTitle = t('manualSkill.newSession', { prompt })
  const newTitle = props.canStartNewSession
    ? newSessionTitle
    : t('injection.disabledHint', { title: newSessionTitle, reason: t('injection.noNewSession') })

  return (
    <div data-manual-skill-item="" style={MENU_ITEM_GROUP_STYLE}>
      <button
        type="button"
        role="menuitem"
        data-testid={`row-manual-skill-${MANUAL_SKILLS[props.id].name}`}
        data-ref={props.refText}
        disabled={!props.canInsertCurrent}
        title={currentTitle}
        aria-label={currentTitle}
        onClick={() => {
          props.onPick(prompt, 'current-session')
        }}
        style={MENU_ITEM_ACTION_STYLE}
      >
        <span style={MENU_ITEM_TEXT_STYLE}>
          <span style={MENU_SKILL_STYLE}>/{MANUAL_SKILLS[props.id].name}</span>
          <span style={MENU_HINT_STYLE}>{t(HINT_KEYS[props.id])}</span>
        </span>
        <span style={MENU_ITEM_ICON_STYLE}>
          <InsertDraftIcon />
        </span>
      </button>
      <button
        type="button"
        role="menuitem"
        data-testid={`row-manual-skill-${MANUAL_SKILLS[props.id].name}-new-session`}
        data-ref={props.refText}
        disabled={!props.canStartNewSession}
        title={newTitle}
        aria-label={newTitle}
        onClick={() => {
          props.onPick(prompt, 'new-session')
        }}
        style={MENU_ITEM_NEW_STYLE}
      >
        <span style={MENU_ITEM_ICON_STYLE}>
          <NewSessionIcon />
        </span>
      </button>
    </div>
  )
}

/** 当前会话不可写时在菜单底部说明；新会话仍可用时提示右段。 */
function ManualSkillsFooter(props: {
  readonly injection: PromptInjection
}): React.ReactElement | null {
  const { t } = useI18n()
  if (props.injection.canInjectCurrent) return null
  return (
    <p style={MENU_FOOTER_STYLE}>
      {props.injection.canStartNewSession
        ? t('injection.footerNewSession')
        : t('injection.noSessionShort')}
    </p>
  )
}

/** 点浮层外收起；Esc 收起并把焦点还给触发器。 */
function useMenuDismiss(
  open: boolean,
  wrapRef: React.RefObject<HTMLDivElement | null>,
  triggerRef: React.RefObject<HTMLButtonElement | null>,
  setOpen: (open: boolean) => void,
): void {
  React.useEffect(() => {
    if (!open) return undefined
    const onPointerDown = (event: PointerEvent): void => {
      if (wrapRef.current?.contains(event.target as Node) === true) return
      setOpen(false)
    }
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key !== 'Escape') return
      setOpen(false)
      triggerRef.current?.focus()
    }
    document.addEventListener('pointerdown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [open, wrapRef, triggerRef, setOpen])
}
