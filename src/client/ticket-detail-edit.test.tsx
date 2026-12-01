import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'

import { clearDetailCache } from './detail-cache.ts'
import {
  DETAIL,
  detail,
  element,
  fakeBackend,
  renderView,
} from './ticket-detail-view-test-support.tsx'

afterEach(() => {
  cleanup()
  clearDetailCache()
})

function input(testId: string): HTMLInputElement {
  return screen.getByTestId<HTMLInputElement>(testId)
}

describe('工单详情的字段编辑', () => {
  it('保存标题后重新读取详情显示新标题', async () => {
    const backend = fakeBackend()
    renderView(backend.client)
    await screen.findByTestId('detail-title')

    fireEvent.click(element('detail-title-edit'))
    fireEvent.change(input('detail-title-input'), { target: { value: '新的标题' } })
    fireEvent.click(element('detail-edit-save'))

    await waitFor(() => {
      expect(backend.updateCalls).toEqual([['/repo', '#25', 25, { title: '新的标题' }]])
    })
    await waitFor(() => {
      expect(element('detail-title').textContent).toBe('新的标题')
    })
  })

  it('取消标题编辑只丢弃草稿，不发写请求', async () => {
    const backend = fakeBackend()
    renderView(backend.client)
    await screen.findByTestId('detail-title')

    fireEvent.click(element('detail-title-edit'))
    fireEvent.change(input('detail-title-input'), { target: { value: '改了一半' } })
    fireEvent.click(element('detail-edit-cancel'))

    expect(screen.queryByTestId('detail-title-input')).toBeNull()
    expect(element('detail-title').textContent).toBe('任务面板：工单详情视图')
    expect(backend.updateCalls).toEqual([])
  })

  it('保存正文把空正文作为清空值提交', async () => {
    const backend = fakeBackend()
    renderView(backend.client)
    await screen.findByTestId('detail-title')

    const edit = element('detail-body-edit')
    expect(edit.closest('header')).toBe(element('detail-body-section').querySelector('header'))
    expect(edit.previousElementSibling).toBe(element('detail-author'))
    fireEvent.click(edit)
    fireEvent.change(screen.getByTestId<HTMLTextAreaElement>('detail-body-input'), {
      target: { value: '' },
    })
    fireEvent.click(element('detail-edit-save'))

    await waitFor(() => {
      expect(backend.updateCalls).toEqual([['/repo', '#25', 25, { body: '' }]])
    })
    await screen.findByTestId('detail-no-body')
  })

  it('发表评论后清空输入框并显示新评论', async () => {
    const backend = fakeBackend()
    renderView(backend.client)
    await screen.findByTestId('detail-title')

    fireEvent.change(screen.getByTestId<HTMLTextAreaElement>('detail-comment-input'), {
      target: { value: '补充一条结论' },
    })
    fireEvent.click(element('detail-comment-submit'))

    await waitFor(() => {
      expect(backend.commentCalls).toEqual([['/repo', '#25', 25, '补充一条结论']])
    })
    await waitFor(() => {
      expect(screen.getByTestId<HTMLTextAreaElement>('detail-comment-input').value).toBe('')
    })
    const comments = screen.getAllByTestId('detail-comment')
    expect(comments).toHaveLength(3)
    expect(comments[2]?.textContent).toContain('补充一条结论')
  })

  it('能力位为 false 时不渲染标题、正文与评论控件', async () => {
    const readOnly = detail({
      capabilities: {
        ...DETAIL.capabilities,
        title: false,
        body: false,
        comment: false,
      },
    })
    renderView(fakeBackend(readOnly).client)
    await screen.findByTestId('detail-title')

    expect(screen.queryByTestId('detail-title-edit')).toBeNull()
    expect(screen.queryByTestId('detail-body-edit')).toBeNull()
    expect(screen.queryByTestId('detail-comment-composer')).toBeNull()
  })
})
