/**
 * 关键词搜索框：受控输入加一个清空按钮，排在列表头里。搜索是列表的第三个
 * 筛选维度，与状态、人员筛选叠加，只过滤已加载的窗口，不发任何请求。
 */
import * as React from 'react'

import { CloseIcon, SearchIcon } from './icons.tsx'
import { useI18n } from './i18n.tsx'
import {
  SEARCH_CLEAR_STYLE,
  SEARCH_ICON_STYLE,
  SEARCH_INPUT_STYLE,
  SEARCH_WRAP_FOCUSED_STYLE,
  SEARCH_WRAP_STYLE,
} from './search-control-styles.ts'

/** 搜索框依赖：当前搜索词、修改与关闭入口、外部聚焦用的输入节点。 */
export interface SearchControlProps {
  readonly query: string
  readonly onQuery: (query: string) => void
  readonly inputRef: React.RefObject<HTMLInputElement | null>
  readonly onClose: () => void
}

/** 列表头里的关键词搜索框。 */
export function SearchControl(props: SearchControlProps): React.ReactElement {
  const { t } = useI18n()
  const [focused, setFocused] = React.useState(false)

  return (
    <div
      style={{
        ...SEARCH_WRAP_STYLE,
        ...(focused ? SEARCH_WRAP_FOCUSED_STYLE : undefined),
      }}
    >
      <span style={SEARCH_ICON_STYLE}>
        <SearchIcon />
      </span>
      <input
        ref={props.inputRef}
        type="text"
        role="searchbox"
        data-testid="ticket-search"
        aria-label={t('search.label')}
        placeholder={t('search.placeholder')}
        title={t('search.scopeHint')}
        value={props.query}
        onChange={(event) => {
          props.onQuery(event.target.value)
        }}
        onFocus={() => {
          setFocused(true)
        }}
        onBlur={() => {
          setFocused(false)
        }}
        style={SEARCH_INPUT_STYLE}
      />
      <button
        type="button"
        data-testid="ticket-search-close"
        aria-label={t('search.close')}
        title={t('search.close')}
        data-hover="soft"
        onClick={() => {
          props.onClose()
        }}
        style={SEARCH_CLEAR_STYLE}
      >
        <CloseIcon />
      </button>
    </div>
  )
}
