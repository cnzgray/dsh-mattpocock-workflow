import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import * as React from 'react'

import { FLOW_COMMANDS, MANUAL_SKILL_IDS, MANUAL_SKILLS } from '../protocol/flow.ts'
import { HELP_DIAGRAMS } from './help-flow.ts'
import { builtinZhTranslate } from './i18n-runtime.ts'
import { panelProps, rowRefs } from './task-panel-test-support.ts'
import { TaskPanel } from './task-panel.tsx'

afterEach(() => {
  cleanup()
  localStorage.clear()
})

async function openHelp(): Promise<void> {
  fireEvent.click(screen.getByTestId('tips'))
  await screen.findByTestId('help-view')
}

describe('流程帮助视图', () => {
  it('点 tips 进入帮助视图，返回后列表的筛选偏好还在', async () => {
    render(<TaskPanel {...panelProps()} />)
    await screen.findAllByTestId('ticket-row')

    fireEvent.click(screen.getByTestId('filter-closed'))
    expect(rowRefs()).toEqual(['#3'])

    await openHelp()
    expect(screen.queryByTestId('tickets-view')).toBeNull()

    fireEvent.click(screen.getByTestId('help-back'))
    await screen.findAllByTestId('ticket-row')
    expect(screen.queryByTestId('help-view')).toBeNull()
    expect(screen.getByTestId('filter-closed').getAttribute('aria-pressed')).toBe('true')
    expect(rowRefs()).toEqual(['#3'])
  })

  it('从环境检查进帮助，返回时回到环境检查', async () => {
    render(<TaskPanel {...panelProps()} />)
    await screen.findAllByTestId('ticket-row')

    fireEvent.click(screen.getByTestId('view-env'))
    await screen.findByTestId('env-check-view')

    await openHelp()
    fireEvent.click(screen.getByTestId('help-back'))

    expect(await screen.findByTestId('env-check-view')).toBeTruthy()
    expect(screen.queryByTestId('help-view')).toBeNull()
  })

  it('命令节点正好覆盖流程定义里的全部命令，图例区分归属', async () => {
    render(<TaskPanel {...panelProps()} />)
    await screen.findAllByTestId('ticket-row')
    await openHelp()

    const drawn = new Set<string | null>()
    for (const diagram of HELP_DIAGRAMS) {
      fireEvent.click(screen.getByTestId(`flow-tab-${diagram.id}`))
      for (const node of screen.getByTestId('flow-diagrams').querySelectorAll('[data-command]')) {
        drawn.add(node.getAttribute('data-command'))
      }
    }
    const defined = Object.values(FLOW_COMMANDS).map((command) => command.name)
    expect([...drawn].sort()).toEqual([...defined].sort())

    expect(screen.getByTestId('legend-plugin').textContent).toContain('插件命令')
    expect(screen.getByTestId('legend-matt').textContent).toContain('matt 技能')
    expect(screen.getByTestId('legend-stop').textContent).toContain('等你发下一条命令')
  })

  it('按场景分页签，一次只显示一张图，默认是第一个场景', async () => {
    render(<TaskPanel {...panelProps()} />)
    await screen.findAllByTestId('ticket-row')
    await openHelp()

    const first = HELP_DIAGRAMS[0]
    const last = HELP_DIAGRAMS.at(-1)
    if (first === undefined || last === undefined) throw new Error('缺少流程图')

    expect(screen.getAllByRole('tab')).toHaveLength(HELP_DIAGRAMS.length)
    expect(screen.getByTestId(`flow-tab-${first.id}`).getAttribute('aria-selected')).toBe('true')
    const svgs = (): NodeListOf<Element> =>
      screen.getByTestId('flow-diagrams').querySelectorAll('svg[role="img"]')
    expect(svgs()).toHaveLength(1)
    expect(svgs()[0]?.getAttribute('aria-label')).toBe(builtinZhTranslate(first.titleKey))

    fireEvent.click(screen.getByTestId(`flow-tab-${last.id}`))
    expect(svgs()).toHaveLength(1)
    expect(svgs()[0]?.getAttribute('aria-label')).toBe(builtinZhTranslate(last.titleKey))
    expect(screen.getByTestId(`flow-tab-${first.id}`).getAttribute('aria-selected')).toBe('false')
  })

  it('图不可点击', async () => {
    render(<TaskPanel {...panelProps()} />)
    await screen.findAllByTestId('ticket-row')
    await openHelp()

    expect(
      screen
        .getByTestId('flow-diagrams')
        .querySelectorAll('button, a, [tabindex], [role="button"], [onclick]'),
    ).toHaveLength(0)
  })
})

describe('实现之后场景', () => {
  it('先评审、再写 PR 正文，合并后判断能否关票，关闭是终态', async () => {
    render(<TaskPanel {...panelProps()} />)
    await screen.findAllByTestId('ticket-row')
    await openHelp()

    const diagram = HELP_DIAGRAMS.find((item) => item.id === 'after-implement')
    if (diagram === undefined) throw new Error('缺少“实现之后”场景')

    fireEvent.click(screen.getByTestId(`flow-tab-${diagram.id}`))
    const panel = screen.getByTestId('flow-diagrams')
    const svgs = panel.querySelectorAll('svg[role="img"]')
    expect(svgs).toHaveLength(1)
    expect(svgs[0]?.getAttribute('aria-label')).toBe('实现之后')

    const commands = [...panel.querySelectorAll('[data-command]')]
    expect(commands.map((node) => node.getAttribute('data-command'))).toEqual([
      'code-review',
      'pr',
      FLOW_COMMANDS.close.name,
    ])
    expect(commands.map((node) => node.getAttribute('data-owner'))).toEqual([
      'matt',
      'matt',
      'plugin',
    ])
    expect(commands.map((node) => node.getAttribute('data-stops'))).toEqual([
      'true',
      'true',
      'true',
    ])

    const nodes = [...panel.querySelectorAll('g[data-stops]')]
    const terminal = nodes.at(-1)
    expect(terminal?.getAttribute('data-command')).toBeNull()
    expect(terminal?.getAttribute('data-stops')).toBe('false')
    expect(terminal?.textContent).toContain('票已关闭')
    expect(panel.textContent).toContain('实现完成')
    expect(panel.textContent).toContain('评审意见已修完')
    expect(panel.textContent).toContain('已合并')
  })
})

describe('需求链场景', () => {
  it('规格之后分叉：规格够小直接实现，需要拆成多张票才走 to-tickets', async () => {
    render(<TaskPanel {...panelProps()} />)
    await screen.findAllByTestId('ticket-row')
    await openHelp()

    const diagram = HELP_DIAGRAMS.find((item) => item.id === 'feature-chain')
    if (diagram === undefined) throw new Error('缺少“需求链”场景')

    fireEvent.click(screen.getByTestId(`flow-tab-${diagram.id}`))
    const panel = screen.getByTestId('flow-diagrams')
    const svgs = panel.querySelectorAll('svg[role="img"]')
    expect(svgs).toHaveLength(1)
    expect(svgs[0]?.getAttribute('aria-label')).toBe('需求链')

    const nodes = [...panel.querySelectorAll('g[data-stops]')]
    const smallSpec = nodes.find((node) => node.textContent.includes('规格够小'))
    expect(smallSpec?.getAttribute('data-command')).toBeNull()
    expect(smallSpec?.getAttribute('data-stops')).toBe('false')
    expect(smallSpec?.textContent).toContain('不需要拆票')

    const toTickets = panel.querySelector('[data-command="to-tickets"]')
    expect(toTickets?.getAttribute('data-owner')).toBe('matt')
    expect(toTickets?.getAttribute('data-stops')).toBe('true')
    expect(toTickets?.textContent).toContain('需要拆成多张票时')

    expect(panel.querySelector('[data-command="implement"]')?.getAttribute('data-stops')).toBe(
      'false',
    )

    // 摘要直接说清两条路，不用细看节点也能选路。
    expect(panel.textContent).toContain('规格够小就直接实现')
    expect(panel.textContent).toContain('需要拆成多张票才走 to-tickets')
  })
})

describe('直达规格场景', () => {
  it('需求已明确时单独一张图，画出从需求描述经规格到实现的直达路径，拆票按需', async () => {
    render(<TaskPanel {...panelProps()} />)
    await screen.findAllByTestId('ticket-row')
    await openHelp()

    const diagram = HELP_DIAGRAMS.find((item) => item.id === 'direct-spec')
    if (diagram === undefined) throw new Error('缺少“需求已明确”场景')

    fireEvent.click(screen.getByTestId(`flow-tab-${diagram.id}`))
    const panel = screen.getByTestId('flow-diagrams')
    const svgs = panel.querySelectorAll('svg[role="img"]')
    expect(svgs).toHaveLength(1)
    expect(svgs[0]?.getAttribute('aria-label')).toBe('需求已明确')

    // 直达入口不先入池：图里只有 to-spec 起点，没有 mattwf- 命令。
    expect(panel.querySelectorAll('[data-command="to-spec"]')).toHaveLength(1)
    expect(panel.querySelector('[data-command="to-tickets"]')).toBeTruthy()
    expect(panel.querySelector('[data-command="implement"]')).toBeTruthy()
    expect(panel.querySelector('[data-command^="mattwf-"]')).toBeNull()
    expect(panel.textContent).toContain('ready-for-agent')

    const nodes = [...panel.querySelectorAll('g[data-stops]')]
    const smallSpec = nodes.find((node) => node.textContent.includes('规格够小'))
    expect(smallSpec?.getAttribute('data-command')).toBeNull()
    expect(smallSpec?.getAttribute('data-stops')).toBe('false')
    expect(smallSpec?.textContent).toContain('不需要拆票')
    expect(panel.querySelector('[data-command="to-tickets"]')?.getAttribute('data-stops')).toBe(
      'true',
    )
    expect(panel.querySelector('[data-command="implement"]')?.getAttribute('data-stops')).toBe(
      'false',
    )

    expect(panel.textContent).toContain('规格够小就直接实现')
    expect(panel.textContent).toContain('需要拆成多张票才走 to-tickets')
  })
})

describe('手动技能目录', () => {
  const HINT_KEYS = {
    research: 'manualSkill.research',
    codebaseDesign: 'manualSkill.codebaseDesign',
    prototype: 'manualSkill.prototype',
    askMatt: 'manualSkill.askMatt',
  } as const

  it('列出手面板不自动推荐、由用户自己判断的技能与各自的适用场景', async () => {
    render(<TaskPanel {...panelProps()} />)
    await screen.findAllByTestId('ticket-row')
    await openHelp()

    const catalog = screen.getByTestId('manual-skills-help')
    const rows = [...catalog.querySelectorAll('[data-manual-skill]')]
    expect(rows.map((row) => row.getAttribute('data-manual-skill'))).toEqual([
      'research',
      'codebase-design',
      'prototype',
      'ask-matt',
    ])

    for (const id of MANUAL_SKILL_IDS) {
      const row = catalog.querySelector(`[data-manual-skill="${MANUAL_SKILLS[id].name}"]`)
      expect(row?.textContent).toContain(`/${MANUAL_SKILLS[id].name}`)
      expect(row?.textContent).toContain(builtinZhTranslate(HINT_KEYS[id]))
    }

    const askMatt = catalog.querySelector('[data-manual-skill="ask-matt"]')
    expect(askMatt?.textContent).toContain('说不清该用哪个技能')
    expect(askMatt?.textContent).toContain('不代为执行推荐的技能')

    // 说明为什么这些技能不在自动推荐里，以及在哪里触发。
    expect(catalog.textContent).toContain('标签或阶段')
    expect(catalog.textContent).toContain('工单详情')
  })
})
