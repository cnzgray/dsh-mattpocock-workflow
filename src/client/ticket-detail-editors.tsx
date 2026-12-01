/**
 * 详情里的字段级编辑器：标题、正文与评论。
 *
 * 三者都是「编辑 → 保存」的即时提交：保存发一次写请求，取消只丢弃本地草稿；
 * 不存在外层批量提交。写请求在途时控件禁用，避免重复提交；保存成功后编辑态关闭，
 * 显示值来自父组件重读后的详情，不做乐观更新。
 */
import * as React from 'react'

import type { TicketDetail, TicketPatch } from '../protocol/tracker.ts'
import { useI18n } from './i18n.tsx'
import { STATUS_DOT_STYLE } from './task-panel-styles.ts'
import {
  STATE_PILL_STYLES,
  TITLE_META_NAME_STYLE,
  TITLE_META_ROW_STYLE,
} from './ticket-timeline-styles.ts'
import { formatTime } from './format-time.ts'
import { MarkdownBody, type MarkdownAttachments } from './markdown-body.tsx'
import {
  DETAIL_BUTTON_STYLE,
  DETAIL_EDIT_ROW_STYLE,
  DETAIL_INPUT_STYLE,
  DETAIL_SMALL_BUTTON_STYLE,
  DETAIL_STACK_STYLE,
  DETAIL_TEXTAREA_STYLE,
  DETAIL_TITLE_STYLE,
} from './ticket-detail-styles.ts'
import { TIMELINE_EMPTY_STYLE } from './ticket-timeline-styles.ts'

/** 标题：可写时出现编辑按钮；编辑态是单行输入框加保存 / 取消。 */
export function EditableTitle(props: {
  readonly title: string
  readonly editable: boolean
  readonly busy: boolean
  readonly onApply: (patch: TicketPatch) => Promise<boolean>
}): React.ReactElement {
  const { t } = useI18n()
  const [editing, setEditing] = React.useState(false)
  const [draft, setDraft] = React.useState(props.title)

  React.useEffect(() => {
    if (!editing) setDraft(props.title)
  }, [props.title, editing])

  if (!editing) {
    return (
      <div style={DETAIL_EDIT_ROW_STYLE}>
        <h2 data-testid="detail-title" title={props.title} style={DETAIL_TITLE_STYLE}>
          {props.title}
        </h2>
        {props.editable ? (
          <button
            type="button"
            data-testid="detail-title-edit"
            data-hover="soft"
            aria-label={t('detail.editTitle')}
            title={t('detail.editTitle')}
            disabled={props.busy}
            onClick={() => {
              setDraft(props.title)
              setEditing(true)
            }}
            style={DETAIL_SMALL_BUTTON_STYLE}
          >
            {t('detail.edit')}
          </button>
        ) : null}
      </div>
    )
  }

  const save = async (): Promise<void> => {
    if (draft.trim().length === 0) return
    if (await props.onApply({ title: draft })) setEditing(false)
  }

  return (
    <div style={DETAIL_EDIT_ROW_STYLE}>
      <input
        data-testid="detail-title-input"
        aria-label={t('detail.titleLabel')}
        value={draft}
        disabled={props.busy}
        onChange={(event) => {
          setDraft(event.target.value)
        }}
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            event.preventDefault()
            void save()
          }
          if (event.key === 'Escape') setEditing(false)
        }}
        style={DETAIL_INPUT_STYLE}
      />
      <EditButtons
        busy={props.busy}
        canSave={draft.trim().length > 0}
        onSave={save}
        onCancel={() => {
          setEditing(false)
          setDraft(props.title)
        }}
      />
    </div>
  )
}

/** 正文：可写时展开编辑区；正文允许清空。 */
export function EditableBody(props: {
  readonly body: string
  readonly editable: boolean
  readonly busy: boolean
  readonly attachments: MarkdownAttachments | null
  readonly onApply: (patch: TicketPatch) => Promise<boolean>
}): React.ReactElement {
  const { t } = useI18n()
  const [editing, setEditing] = React.useState(false)
  const [draft, setDraft] = React.useState(props.body)

  React.useEffect(() => {
    if (!editing) setDraft(props.body)
  }, [props.body, editing])

  if (!editing) {
    return (
      <>
        {props.body.trim().length === 0 ? (
          <div data-testid="detail-no-body" style={TIMELINE_EMPTY_STYLE}>
            {t('detail.noBody')}
          </div>
        ) : (
          <MarkdownBody testId="detail-body" source={props.body} attachments={props.attachments} />
        )}
        {props.editable ? (
          <button
            type="button"
            data-testid="detail-body-edit"
            data-hover="soft"
            aria-label={t('detail.editBody')}
            title={t('detail.editBody')}
            disabled={props.busy}
            onClick={() => {
              setDraft(props.body)
              setEditing(true)
            }}
            style={{ ...DETAIL_SMALL_BUTTON_STYLE, marginTop: 6 }}
          >
            {t('detail.edit')}
          </button>
        ) : null}
      </>
    )
  }

  const save = async (): Promise<void> => {
    if (await props.onApply({ body: draft })) setEditing(false)
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      <textarea
        data-testid="detail-body-input"
        aria-label={t('detail.bodyLabel')}
        value={draft}
        disabled={props.busy}
        onChange={(event) => {
          setDraft(event.target.value)
        }}
        style={DETAIL_TEXTAREA_STYLE}
      />
      <EditButtons
        busy={props.busy}
        canSave
        onSave={save}
        onCancel={() => {
          setEditing(false)
          setDraft(props.body)
        }}
      />
    </div>
  )
}

/** 评论发布区：发表成功才清空草稿；失败时保留内容供重试。 */
export function CommentComposer(props: {
  readonly busy: boolean
  readonly onSubmit: (body: string) => Promise<boolean>
}): React.ReactElement {
  const { t } = useI18n()
  const [draft, setDraft] = React.useState('')

  const submit = async (): Promise<void> => {
    if (draft.trim().length === 0) return
    if (await props.onSubmit(draft)) setDraft('')
  }

  return (
    <section
      data-testid="detail-comment-composer"
      aria-label={t('detail.commentComposer')}
      style={{ display: 'flex', flexDirection: 'column', gap: 6 }}
    >
      <textarea
        data-testid="detail-comment-input"
        aria-label={t('detail.commentComposer')}
        placeholder={t('detail.commentPlaceholder')}
        value={draft}
        disabled={props.busy}
        onChange={(event) => {
          setDraft(event.target.value)
        }}
        style={DETAIL_TEXTAREA_STYLE}
      />
      <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
        <button
          type="button"
          data-testid="detail-comment-submit"
          data-hover="secondary"
          disabled={props.busy || draft.trim().length === 0}
          onClick={() => {
            void submit()
          }}
          style={DETAIL_BUTTON_STYLE}
        >
          {t('detail.commentSubmit')}
        </button>
      </div>
    </section>
  )
}

function EditButtons(props: {
  readonly busy: boolean
  readonly canSave: boolean
  readonly onSave: () => Promise<void>
  readonly onCancel: () => void
}): React.ReactElement {
  const { t } = useI18n()
  return (
    <>
      <button
        type="button"
        data-testid="detail-edit-save"
        data-hover="secondary"
        disabled={props.busy || !props.canSave}
        onClick={() => {
          void props.onSave()
        }}
        style={DETAIL_SMALL_BUTTON_STYLE}
      >
        {t('detail.save')}
      </button>
      <button
        type="button"
        data-testid="detail-edit-cancel"
        data-hover="soft"
        disabled={props.busy}
        onClick={props.onCancel}
        style={DETAIL_SMALL_BUTTON_STYLE}
      >
        {t('detail.cancel')}
      </button>
    </>
  )
}

const NOWRAP_STYLE: React.CSSProperties = { whiteSpace: 'nowrap' }

/** 标题、实心状态徽标，以及“谁在何时创建、更新时间、几条评论”。 */
export function TitleBlock(props: {
  readonly detail: TicketDetail
  readonly busy: boolean
  readonly onApply: (patch: TicketPatch) => Promise<boolean>
}): React.ReactElement {
  const { t } = useI18n()
  const { detail } = props
  return (
    <div style={DETAIL_STACK_STYLE}>
      <EditableTitle
        title={detail.title}
        editable={detail.capabilities.title}
        busy={props.busy}
        onApply={props.onApply}
      />
      <div data-testid="detail-meta" style={TITLE_META_ROW_STYLE}>
        <span data-testid="detail-state" style={STATE_PILL_STYLES[detail.state]}>
          <span style={STATUS_DOT_STYLE} aria-hidden="true" />
          {t(detail.state === 'open' ? 'detail.state.open' : 'detail.state.closed')}
        </span>
        {/* 每段整体不断行，分隔点跟在上一段末尾，换行时新行不会以“·”开头。 */}
        <span style={NOWRAP_STYLE}>
          {detail.author === null ? null : (
            <span style={TITLE_META_NAME_STYLE}>{detail.author} </span>
          )}
          {t('detail.createdAt', { time: formatTime(detail.createdAt) })} ·
        </span>
        <span style={NOWRAP_STYLE}>
          {t('detail.updatedAt', { time: formatTime(detail.updatedAt) })} ·
        </span>
        <span style={NOWRAP_STYLE}>{t('detail.comments', { count: detail.comments.length })}</span>
      </div>
    </div>
  )
}
