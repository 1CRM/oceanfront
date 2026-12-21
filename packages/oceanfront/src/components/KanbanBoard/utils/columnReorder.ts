import type { ColumnMovedEvent } from '../types'

const COLUMN_DRAG_TOUCH_HOLD_MS = 200
const COLUMN_DRAG_TOUCH_CANCEL_PX = 14
const COLUMN_DRAG_MOUSE_SLOP_PX = 8
const COLUMN_DRAG_RELEASE_BUFFER_PX = 24
const COLUMN_DRAG_GHOST_OFFSET_PX = 12
const COLUMN_HEADER_SELECTOR = '.of-kanban-column-header'
const COLUMN_DRAG_BLOCKED_SELECTOR =
  'button, a, input, textarea, select, .of-button, .of-kanban-column-actions'

const cssVars = {
  ghostX: '--of-kanban-column-ghost-x',
  ghostY: '--of-kanban-column-ghost-y',
  indicatorX: '--of-kanban-column-indicator-x',
  indicatorVisible: '--of-kanban-column-indicator-visible'
} as const

export type ColumnBox = {
  index: number
  id: string
  left: number
  right: number
}

export type ColumnDropTarget = {
  toIndex: number
  anchorX: number
}

const clamp = (value: number, min: number, max: number) =>
  Math.min(max, Math.max(min, value))

/** Gap between columns: explicit value, otherwise the space between the first pair. */
function resolveColumnGap(boxes: readonly ColumnBox[], gap?: number): number {
  if (typeof gap === 'number' && Number.isFinite(gap)) return Math.max(0, gap)
  const visual = [...boxes].sort((a, b) => a.left - b.left || a.index - b.index)
  for (let i = 1; i < visual.length; i++) {
    const measured = visual[i].left - visual[i - 1].right
    if (measured > 0) return measured
  }
  return 0
}

/** Horizontal gap from the columns element's computed style. */
function readColumnGap(columnsEl: HTMLElement): number {
  const style = getComputedStyle(columnsEl)
  const gap = Number.parseFloat(style.columnGap || style.gap)
  return Number.isFinite(gap) ? Math.max(0, gap) : 0
}

/** `toIndex` is the index after the moved item has been removed. */
export function moveListItem<T>(
  items: readonly T[],
  fromIndex: number,
  toIndex: number
): T[] {
  if (
    fromIndex < 0 ||
    toIndex < 0 ||
    fromIndex >= items.length ||
    toIndex >= items.length ||
    fromIndex === toIndex
  ) {
    return items.slice()
  }
  const next = items.slice()
  const [item] = next.splice(fromIndex, 1)
  next.splice(toIndex, 0, item)
  return next
}

/**
 * Drop line for a known destination index after the moved column is removed.
 * RTL places index 0 on the right. `gap` is the space between columns.
 */
export function resolveColumnDropToIndex(
  boxes: readonly ColumnBox[],
  fromIndex: number,
  toIndex: number,
  rtl = false,
  gap?: number
): ColumnDropTarget | null {
  if (
    fromIndex < 0 ||
    toIndex < 0 ||
    fromIndex >= boxes.length ||
    toIndex >= boxes.length ||
    fromIndex === toIndex ||
    boxes.length < 2
  ) {
    return null
  }

  const visual = [...boxes].sort((a, b) => a.left - b.left || a.index - b.index)
  const others = visual.filter((box) => box.index !== fromIndex)
  if (!others.length) return null

  const slot = rtl ? others.length - toIndex : toIndex
  if (slot < 0 || slot > others.length) return null

  const columnGap = resolveColumnGap(boxes, gap)
  const anchorX =
    slot <= 0
      ? others[0].left - columnGap / 2
      : slot >= others.length
        ? others[others.length - 1].right + columnGap / 2
        : (others[slot - 1].right + others[slot].left) / 2

  return { toIndex, anchorX }
}

/** Null while the pointer stays in the dragged column. RTL places index 0 on the right. */
export function resolveColumnDrop(
  clientX: number,
  boxes: readonly ColumnBox[],
  fromIndex: number,
  rtl = false,
  gap?: number
): ColumnDropTarget | null {
  if (
    !Number.isFinite(clientX) ||
    fromIndex < 0 ||
    fromIndex >= boxes.length ||
    boxes.length < 2
  ) {
    return null
  }

  const visual = [...boxes].sort((a, b) => a.left - b.left || a.index - b.index)
  const others = visual.filter((box) => box.index !== fromIndex)
  if (!others.length) return null

  let slot = others.length
  for (let i = 0; i < others.length; i++) {
    const mid = (others[i].left + others[i].right) / 2
    if (clientX < mid) {
      slot = i
      break
    }
  }

  const toIndex = rtl ? others.length - slot : slot
  if (toIndex === fromIndex || toIndex < 0 || toIndex > others.length) {
    return null
  }

  const columnGap = resolveColumnGap(boxes, gap)
  const anchorX =
    slot <= 0
      ? others[0].left - columnGap / 2
      : slot >= others.length
        ? others[others.length - 1].right + columnGap / 2
        : (others[slot - 1].right + others[slot].left) / 2

  return { toIndex, anchorX }
}

/**
 * Track width for the drop line. Prefer the column boxes when they overflow a
 * stretched columns element whose client width is only the viewport.
 */
export function columnIndicatorTrackWidth(
  columnsLeft: number,
  columnsWidth: number,
  boxes: readonly Pick<ColumnBox, 'right'>[]
): number {
  const width = Number.isFinite(columnsWidth) ? columnsWidth : 0
  if (!Number.isFinite(columnsLeft) || !boxes.length) return Math.max(0, width)
  const extentRight = boxes.reduce(
    (right, box) => Math.max(right, box.right),
    columnsLeft
  )
  return Math.max(width, extentRight - columnsLeft)
}

/** Drop-line `left`, pinned inside the columns track and the visible board. */
export function clampColumnIndicatorLeft(
  anchorClientX: number,
  columnsLeft: number,
  columnsWidth: number,
  viewportLeft: number,
  viewportRight: number
): number {
  const inset = 1
  if (!Number.isFinite(anchorClientX) || !Number.isFinite(columnsLeft)) {
    return inset
  }

  const width = Number.isFinite(columnsWidth) ? columnsWidth : 0
  const hasWidth = width > inset * 2
  let min = hasWidth ? inset : Number.NEGATIVE_INFINITY
  let max = hasWidth ? width - inset : Number.POSITIVE_INFINITY

  if (
    Number.isFinite(viewportLeft) &&
    Number.isFinite(viewportRight) &&
    viewportRight > viewportLeft
  ) {
    min = Math.max(min, viewportLeft - columnsLeft + inset)
    max = Math.min(max, viewportRight - columnsLeft - inset)
  }

  if (!Number.isFinite(min) && !Number.isFinite(max)) return inset
  if (!Number.isFinite(min)) min = max
  if (!Number.isFinite(max)) max = min
  if (max < min) return inset

  return clamp(anchorClientX - columnsLeft - inset, min, max)
}

/** Clamps one edge-scroll step. RTL `scrollLeft` is in `[-maxScroll, 0]`. */
export function clampEdgeScrollLeft(
  scrollLeft: number,
  delta: number,
  maxScroll: number,
  rtl = false
): number {
  if (!delta || !(maxScroll > 0) || !Number.isFinite(scrollLeft)) {
    return scrollLeft
  }
  return clamp(scrollLeft + delta, rtl ? -maxScroll : 0, rtl ? 0 : maxScroll)
}

/** Edge auto-scroll speed. Negative moves toward the start. */
export function getEdgeScrollDelta(
  clientX: number,
  viewportLeft: number,
  viewportRight: number,
  maxSpeed = 22
): number {
  const width = viewportRight - viewportLeft
  if (!(width > 0) || !Number.isFinite(clientX)) return 0
  const edge = Math.min(56, Math.max(28, width * 0.14))
  if (clientX < viewportLeft + edge) {
    const ratio = Math.min(1, (viewportLeft + edge - clientX) / edge)
    return -Math.max(1, Math.round(maxSpeed * ratio))
  }
  if (clientX > viewportRight - edge) {
    const ratio = Math.min(1, (clientX - (viewportRight - edge)) / edge)
    return Math.max(1, Math.round(maxSpeed * ratio))
  }
  return 0
}

type ColumnDrop = {
  columnId: string
  fromIndex: number
  toIndex: number
  localLeft: number
}

type ColumnReorderColumn = {
  id: string
  title: string
}

type ColumnGesture = {
  pointerId: number
  pointerType: string
  columnId: string
  title: string
  startX: number
  startY: number
  x: number
  y: number
  active: boolean
  captureEl: HTMLElement | null
}

export type ColumnReorderControllerOptions<
  T extends ColumnReorderColumn = ColumnReorderColumn
> = {
  getBoard: () => HTMLElement | null
  getColumnsEl: () => HTMLElement | null
  getColumns: () => readonly T[]
  isEnabled: () => boolean
  isCardDragging: () => boolean
  onDraggingChange: (columnId: string | undefined, title: string) => void
  onMove: (columns: T[], event: ColumnMovedEvent) => void
}

export type ColumnReorderController = {
  onPointerDown: (event: PointerEvent) => void
  onClickCapture: (event: MouseEvent) => void
  isDragging: () => boolean
  isKeyboardDragging: () => boolean
  keyboardColumnId: () => string | undefined
  /** Starts a keyboard grab. Returns false when reorder is unavailable. */
  beginKeyboard: (columnId: string) => boolean
  /** Moves the keyboard drop index. Returns the new index, or null when idle. */
  nudgeKeyboard: (delta: number) => number | null
  /** Drops the keyboard-grabbed column. Returns the destination index. */
  commitKeyboard: () => number | null
  /** Ends the gesture without emitting a move. */
  cancel: () => void
}

/** Column boxes in DOM order, or null when they do not match `columns`. */
function readAlignedColumnBoxes(
  columnsEl: HTMLElement,
  columns: readonly { id: string }[]
): ColumnBox[] | null {
  const elements = [
    ...columnsEl.querySelectorAll<HTMLElement>(':scope > .of-kanban-column')
  ]
  if (elements.length !== columns.length) return null

  const boxes = elements.map((element, index) => {
    const rect = element.getBoundingClientRect()
    return {
      index,
      id: element.dataset.columnId ?? '',
      left: rect.left,
      right: rect.right
    }
  })
  if (boxes.some((box, index) => box.id !== String(columns[index]?.id ?? ''))) {
    return null
  }
  return boxes
}

function resolveDrop(
  clientX: number,
  columnId: string,
  columnsEl: HTMLElement,
  board: HTMLElement,
  columns: readonly { id: string }[]
): ColumnDrop | null {
  const boxes = readAlignedColumnBoxes(columnsEl, columns)
  if (!boxes) return null
  const fromIndex = boxes.findIndex((box) => box.id === columnId)
  if (fromIndex < 0) return null

  const rtl = getComputedStyle(columnsEl).direction === 'rtl'
  const target = resolveColumnDrop(
    clientX,
    boxes,
    fromIndex,
    rtl,
    readColumnGap(columnsEl)
  )
  if (!target) return null

  const columnsRect = columnsEl.getBoundingClientRect()
  const boardRect = board.getBoundingClientRect()
  const trackWidth = columnIndicatorTrackWidth(
    columnsRect.left,
    columnsRect.width,
    boxes
  )
  return {
    columnId,
    fromIndex,
    toIndex: target.toIndex,
    localLeft: clampColumnIndicatorLeft(
      target.anchorX,
      columnsRect.left,
      trackWidth,
      boardRect.left,
      boardRect.right
    )
  }
}

/** Header column id, or null for buttons and other header controls. */
function columnIdFromPointerTarget(target: EventTarget | null): string | null {
  const element = target as HTMLElement | null
  if (!element?.closest) return null
  if (element.closest(COLUMN_DRAG_BLOCKED_SELECTOR)) return null
  const header = element.closest(COLUMN_HEADER_SELECTOR) as HTMLElement | null
  if (!header) return null
  const columnEl = header.closest('.of-kanban-column') as HTMLElement | null
  return columnEl?.dataset.columnId || null
}

function isPointerInsideBoard(
  clientX: number,
  clientY: number,
  board: HTMLElement | null
): boolean {
  if (!board) return false
  const rect = board.getBoundingClientRect()
  const pad = COLUMN_DRAG_RELEASE_BUFFER_PX
  return (
    clientX >= rect.left - pad &&
    clientX <= rect.right + pad &&
    clientY >= rect.top - pad &&
    clientY <= rect.bottom + pad
  )
}

/** Column-reorder gesture. The host owns Vue state; this owns listeners and hit-testing. */
export function createColumnReorderController<T extends ColumnReorderColumn>(
  options: ColumnReorderControllerOptions<T>
): ColumnReorderController {
  let gesture: ColumnGesture | null = null
  let keyboard: {
    columnId: string
    fromIndex: number
    toIndex: number
  } | null = null
  let listeners: AbortController | null = null
  let holdTimer = 0
  let scrollFrame = 0
  let ignoreClick = false
  let ignoreClickTimer = 0
  let previousUserSelect: string | null = null

  const setCss = (name: string, value: string | null) => {
    const board = options.getBoard()
    if (!board) return
    if (value === null) board.style.removeProperty(name)
    else board.style.setProperty(name, value)
  }

  const clearCss = () => {
    for (const name of Object.values(cssVars)) setCss(name, null)
  }

  const dropAt = (clientX: number): ColumnDrop | null => {
    const columnsEl = options.getColumnsEl()
    const board = options.getBoard()
    if (!gesture || !columnsEl || !board) return null
    return resolveDrop(
      clientX,
      gesture.columnId,
      columnsEl,
      board,
      options.getColumns()
    )
  }

  const paint = (x: number, y: number) => {
    setCss(cssVars.ghostX, `${x + COLUMN_DRAG_GHOST_OFFSET_PX}px`)
    setCss(cssVars.ghostY, `${y + COLUMN_DRAG_GHOST_OFFSET_PX}px`)
    const drop = dropAt(x)
    if (!drop) {
      setCss(cssVars.indicatorVisible, 'hidden')
      return
    }
    setCss(cssVars.indicatorX, `${drop.localLeft}px`)
    setCss(cssVars.indicatorVisible, 'visible')
  }

  const stopScroll = () => {
    if (!scrollFrame) return
    cancelAnimationFrame(scrollFrame)
    scrollFrame = 0
  }

  const stepScroll = () => {
    scrollFrame = 0
    const board = options.getBoard()
    const drag = gesture
    if (!drag?.active || !board) return
    const rect = board.getBoundingClientRect()
    const delta = getEdgeScrollDelta(drag.x, rect.left, rect.right)
    if (!delta) return
    const max = board.scrollWidth - board.clientWidth
    if (max <= 0) return
    const rtl = getComputedStyle(board).direction === 'rtl'
    const next = clampEdgeScrollLeft(board.scrollLeft, delta, max, rtl)
    if (next === board.scrollLeft) return
    board.scrollLeft = next
    paint(drag.x, drag.y)
    scrollFrame = requestAnimationFrame(stepScroll)
  }

  const queueScroll = () => {
    if (scrollFrame || !gesture?.active) return
    scrollFrame = requestAnimationFrame(stepScroll)
  }

  const onScroll = () => {
    if (gesture?.active) paint(gesture.x, gesture.y)
  }

  const clearHold = () => {
    if (!holdTimer) return
    window.clearTimeout(holdTimer)
    holdTimer = 0
  }

  const clearIgnoreClick = () => {
    window.clearTimeout(ignoreClickTimer)
    ignoreClickTimer = 0
    ignoreClick = false
  }

  const unlockSelection = () => {
    if (previousUserSelect === null) return
    document.body.style.userSelect = previousUserSelect
    previousUserSelect = null
  }

  const paintKeyboard = () => {
    const columnsEl = options.getColumnsEl()
    const board = options.getBoard()
    if (!keyboard || !columnsEl || !board) return
    setCss(cssVars.ghostX, null)
    setCss(cssVars.ghostY, null)
    const boxes = readAlignedColumnBoxes(columnsEl, options.getColumns())
    if (!boxes) {
      setCss(cssVars.indicatorVisible, 'hidden')
      return
    }
    const rtl = getComputedStyle(columnsEl).direction === 'rtl'
    const target = resolveColumnDropToIndex(
      boxes,
      keyboard.fromIndex,
      keyboard.toIndex,
      rtl,
      readColumnGap(columnsEl)
    )
    if (!target) {
      setCss(cssVars.indicatorVisible, 'hidden')
      return
    }
    const columnsRect = columnsEl.getBoundingClientRect()
    const boardRect = board.getBoundingClientRect()
    const trackWidth = columnIndicatorTrackWidth(
      columnsRect.left,
      columnsRect.width,
      boxes
    )
    setCss(
      cssVars.indicatorX,
      `${clampColumnIndicatorLeft(
        target.anchorX,
        columnsRect.left,
        trackWidth,
        boardRect.left,
        boardRect.right
      )}px`
    )
    setCss(cssVars.indicatorVisible, 'visible')
  }

  const clearKeyboard = (notify: boolean) => {
    if (!keyboard) return
    keyboard = null
    clearCss()
    if (notify) options.onDraggingChange(undefined, '')
  }

  const releasePointer = (drag: ColumnGesture | null) => {
    const el = drag?.captureEl
    if (!drag || !el || typeof el.releasePointerCapture !== 'function') return
    if (
      typeof el.hasPointerCapture === 'function' &&
      !el.hasPointerCapture(drag.pointerId)
    ) {
      return
    }
    try {
      el.releasePointerCapture(drag.pointerId)
    } catch {
      return
    }
  }

  const reset = (wasActive: boolean) => {
    clearHold()
    clearIgnoreClick()
    stopScroll()
    listeners?.abort()
    listeners = null
    releasePointer(gesture)
    const board = options.getBoard()
    if (board) board.style.touchAction = ''
    clearCss()
    unlockSelection()
    gesture = null
    if (wasActive) options.onDraggingChange(undefined, '')
  }

  const capturePointer = (drag: ColumnGesture) => {
    const el = drag.captureEl
    if (!el || typeof el.setPointerCapture !== 'function' || !listeners) return
    try {
      el.setPointerCapture(drag.pointerId)
    } catch {
      return
    }
    el.addEventListener(
      'lostpointercapture',
      (event: PointerEvent) => {
        if (!gesture || event.pointerId !== gesture.pointerId) return
        finish(false)
      },
      { signal: listeners.signal }
    )
  }

  const begin = (x: number, y: number) => {
    const drag = gesture
    if (!drag || drag.active) return
    if (!options.isEnabled()) {
      reset(false)
      return
    }
    drag.active = true
    drag.x = x
    drag.y = y
    options.onDraggingChange(drag.columnId, drag.title)
    if (previousUserSelect === null) {
      previousUserSelect = document.body.style.userSelect
      document.body.style.userSelect = 'none'
    }
    const board = options.getBoard()
    if (board && listeners) {
      board.style.touchAction = 'none'
      board.addEventListener('scroll', onScroll, {
        passive: true,
        signal: listeners.signal
      })
    }
    paint(x, y)
    queueScroll()
    capturePointer(drag)
  }

  /** Suppresses the click from this pointerup. Clears next task if none is dispatched. */
  const armClickGuard = () => {
    ignoreClick = true
    window.clearTimeout(ignoreClickTimer)
    ignoreClickTimer = window.setTimeout(() => {
      ignoreClickTimer = 0
      ignoreClick = false
    }, 0)
  }

  const finish = (commit: boolean, clientX = gesture?.x ?? 0) => {
    const drop = commit && gesture?.active ? dropAt(clientX) : null
    const wasActive = !!gesture?.active
    reset(wasActive)
    if (wasActive) armClickGuard()
    if (!drop) return
    const next = moveListItem(
      options.getColumns(),
      drop.fromIndex,
      drop.toIndex
    )
    options.onMove(next, {
      columnId: drop.columnId,
      fromIndex: drop.fromIndex,
      toIndex: drop.toIndex,
      order: next.map((column) => column.id)
    })
  }

  const onPointerMove = (event: PointerEvent) => {
    const drag = gesture
    if (!drag || event.pointerId !== drag.pointerId) return
    drag.x = event.clientX
    drag.y = event.clientY
    if (!drag.active) {
      const distance = Math.hypot(
        event.clientX - drag.startX,
        event.clientY - drag.startY
      )
      if (drag.pointerType === 'touch') {
        if (distance > COLUMN_DRAG_TOUCH_CANCEL_PX) clearHold()
        return
      }
      if (distance < COLUMN_DRAG_MOUSE_SLOP_PX) return
      begin(event.clientX, event.clientY)
    }
    if (!gesture?.active) return
    event.preventDefault()
    paint(event.clientX, event.clientY)
    queueScroll()
  }

  const onPointerEnd = (event: PointerEvent) => {
    const drag = gesture
    if (!drag || event.pointerId !== drag.pointerId) return
    const commit =
      event.type !== 'pointercancel' &&
      drag.active &&
      isPointerInsideBoard(event.clientX, event.clientY, options.getBoard())
    finish(commit, event.clientX)
  }

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key !== 'Escape' || !gesture) return
    event.preventDefault()
    finish(false)
  }

  const beginKeyboard = (columnId: string): boolean => {
    if (
      !options.isEnabled() ||
      options.isCardDragging() ||
      gesture ||
      keyboard
    ) {
      return false
    }
    const columns = options.getColumns()
    const fromIndex = columns.findIndex(
      (column) => String(column.id) === String(columnId)
    )
    if (fromIndex < 0 || columns.length < 2) return false
    keyboard = { columnId, fromIndex, toIndex: fromIndex }
    options.onDraggingChange(columnId, columns[fromIndex].title)
    paintKeyboard()
    return true
  }

  const nudgeKeyboard = (delta: number): number | null => {
    if (!keyboard) return null
    if (delta) {
      const last = options.getColumns().length - 1
      keyboard.toIndex = clamp(keyboard.toIndex + delta, 0, last)
      paintKeyboard()
      const columnsEl = options.getColumnsEl()
      const columnEl = columnsEl?.querySelectorAll<HTMLElement>(
        ':scope > .of-kanban-column'
      )[keyboard.toIndex]
      if (typeof columnEl?.scrollIntoView === 'function') {
        columnEl.scrollIntoView({ inline: 'nearest', block: 'nearest' })
      }
    }
    return keyboard.toIndex
  }

  const commitKeyboard = (): number | null => {
    if (!keyboard) return null
    const { columnId, fromIndex, toIndex } = keyboard
    keyboard = null
    clearCss()
    options.onDraggingChange(undefined, '')
    if (fromIndex === toIndex) return toIndex
    const next = moveListItem(options.getColumns(), fromIndex, toIndex)
    options.onMove(next, {
      columnId,
      fromIndex,
      toIndex,
      order: next.map((column) => column.id)
    })
    return toIndex
  }

  const onPointerDown = (event: PointerEvent) => {
    if (keyboard) clearKeyboard(true)
    if (!options.isEnabled() || options.isCardDragging() || gesture) return
    if (event.button !== 0 || event.isPrimary === false) return
    const columnId = columnIdFromPointerTarget(event.target)
    if (!columnId) return
    const column = options.getColumns().find((item) => item.id === columnId)
    if (!column) return

    gesture = {
      pointerId: event.pointerId,
      pointerType: event.pointerType || 'mouse',
      columnId,
      title: column.title,
      startX: event.clientX,
      startY: event.clientY,
      x: event.clientX,
      y: event.clientY,
      active: false,
      captureEl:
        event.currentTarget instanceof HTMLElement
          ? event.currentTarget
          : options.getBoard()
    }
    listeners = new AbortController()
    const { signal } = listeners
    window.addEventListener('pointermove', onPointerMove, {
      passive: false,
      signal
    })
    window.addEventListener('pointerup', onPointerEnd, { signal })
    window.addEventListener('pointercancel', onPointerEnd, { signal })
    window.addEventListener('keydown', onKeyDown, { signal })

    if (gesture.pointerType === 'touch') {
      holdTimer = window.setTimeout(() => {
        holdTimer = 0
        if (gesture) begin(gesture.x, gesture.y)
      }, COLUMN_DRAG_TOUCH_HOLD_MS)
    }
  }

  const onClickCapture = (event: MouseEvent) => {
    if (!ignoreClick) return
    ignoreClick = false
    window.clearTimeout(ignoreClickTimer)
    ignoreClickTimer = 0
    event.preventDefault()
    event.stopPropagation()
  }

  return {
    onPointerDown,
    onClickCapture,
    isDragging: () => !!gesture?.active || !!keyboard,
    isKeyboardDragging: () => !!keyboard,
    keyboardColumnId: () => keyboard?.columnId,
    beginKeyboard,
    nudgeKeyboard,
    commitKeyboard,
    cancel: () => {
      if (keyboard) {
        clearKeyboard(true)
      } else {
        finish(false)
      }
      clearIgnoreClick()
    }
  }
}
