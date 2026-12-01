/**
 * 面板预设提示词。只填进输入框，不自动发送；用户可以改完再按发送。
 *
 * 「+ 新建需求」「+ bug」注入插件自带的入池命令加槽位：第一行是
 * `/mattwf-feature` 或 `/mattwf-bug`，DSH 按用户消息里空白边界的
 * `/技能名` 词元把命令正文注入这一轮。草稿不写阶段说明、边界和跟踪器行，
 * 这些都在命令正文里维护；槽位只是引导，用户删掉直接写一段话也可以。
 *
 * 技能徽标按工单的技能动作组装，只给技能手势和工单引用（`/implement #40`）。
 * 步骤由技能正文负责：DSH 发送时按手势加载技能，`implement` 会自己取票、复述标题、
 * 按 tdd 实现、跑检查、过 code-review 再提交。面板再写一遍是第二份规则，
 * 上游技能升级后就会和正文分叉。
 * 「to-spec 需求」走同一条约定：手势加一个「需求描述：」槽位，建票与打标签
 * 由 `to-spec` 正文负责，面板不预先假定建票成功。
 * 技能名取自 protocol 的面板技能常量，环境检查不会和这里脱节。
 */
import { SKILL_ACTION_SKILLS } from '../protocol/env-check.ts'
import {
  DIRECT_SPEC_ENTRY,
  FLOW_COMMANDS,
  INTAKE_COMMANDS,
  MANUAL_SKILLS,
  type ManualSkillId,
  type PromptEntry,
  type PromptSlotId,
} from '../protocol/flow.ts'
import type { TicketSkillAction } from '../protocol/labels.ts'
import type { Translate } from './i18n-runtime.ts'
import type { MessageKey } from './messages.ts'

/** 生成某张票的提示词所需的最小信息。 */
export interface TicketPromptTarget {
  /** 工单引用：远端后端是 `#15`，本地 Markdown 是相对工作区的文件路径。 */
  readonly ref: string
  readonly skillAction: TicketSkillAction
}

/**
 * 按工单的技能动作生成提示词。
 *
 * 技能必须写成 DSH 的 `/技能名` 手势：宿主只扫描用户消息里空白包围的 `/name`
 * 来加载技能，写成“使用 X 技能”只是普通文字，技能不会被加载。
 * 手势后面只跟工单引用，工作流由技能正文提供——`implement` 取票并复述标题，
 * `diagnosing-bugs` 先建反馈回路，`triage` 按状态机评估并在缺信息时追问。
 * @param ticket - 工单引用与技能动作。
 * @returns 填入输入框的提示词；不可开工的票返回 null。
 */
export function ticketPrompt(ticket: TicketPromptTarget): string | null {
  if (ticket.skillAction === 'none') return null
  return `/${SKILL_ACTION_SKILLS[ticket.skillAction]} ${ticket.ref}`
}

/**
 * 手动技能提示词：手势加这张票的引用。
 *
 * 与工单技能徽标同一条约定：只给手势和引用，步骤由技能正文负责。
 * 这类技能不由面板推导，用户按当前问题自己决定是否触发。
 * @param skill - 手动技能 id。
 * @param ref - 工单引用。
 * @returns 填入输入框的提示词。
 */
export function manualSkillPrompt(skill: ManualSkillId, ref: string): string {
  return `/${MANUAL_SKILLS[skill].name} ${ref}`
}

/** 槽位 id 到词典键：提示词只翻译引导标签，技能手势与命令名保持原样。 */
const SLOT_KEYS: Readonly<Record<PromptSlotId, MessageKey>> = {
  symptom: 'prompt.slot.symptom',
  steps: 'prompt.slot.steps',
  expected: 'prompt.slot.expected',
  feature: 'prompt.slot.feature',
  description: 'prompt.slot.description',
}

/**
 * 「+ 新建需求」填入的开场提示词：进入需求入池。
 * @param t - 翻译入口；省略时用内置中文。
 * @returns 以 mattwf-feature 手势开头、后面是槽位的注入文本。
 */
export function newFeaturePrompt(t: Translate): string {
  return slotPrompt(INTAKE_COMMANDS.feature, t)
}

/**
 * 「+ bug」填入的开场提示词：进入缺陷入池。
 * @param t - 翻译入口；省略时用内置中文。
 * @returns 以 mattwf-bug 手势开头、后面是槽位的注入文本。
 */
export function newBugPrompt(t: Translate): string {
  return slotPrompt(INTAKE_COMMANDS.bug, t)
}

/**
 * 「to-spec 需求」填入的开场提示词：需求已经明确时直接建带规格的需求票。
 * @param t - 翻译入口；省略时用内置中文。
 * @returns 以 to-spec 手势开头、后面是需求描述槽位的注入文本。
 */
export function newSpecPrompt(t: Translate): string {
  return slotPrompt(DIRECT_SPEC_ENTRY, t)
}

/** 手势开头、空行后是槽位：入池命令与直达规格入口共用这条拼装规则。 */
function slotPrompt(entry: PromptEntry, t: Translate): string {
  return [
    `/${FLOW_COMMANDS[entry.command].name}`,
    '',
    ...entry.slots.map((slot) => t(SLOT_KEYS[slot])),
  ].join('\n')
}
