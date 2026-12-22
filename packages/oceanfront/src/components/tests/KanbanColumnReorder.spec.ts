import { mount, type VueWrapper } from '@vue/test-utils'
import { nextTick } from 'vue'
import KanbanBoard from '../KanbanBoard/KanbanBoard.vue'
import type { IKanbanColumn } from '../KanbanBoard/types'

const columns = (): IKanbanColumn[] => [
  {
    id: 'a',
    title: 'Alpha',
    cards: [{ id: 'c1', title: 'One', order: 0 }]
  },
  { id: 'b', title: 'Beta', cards: [] },
  {
    id: 'c',
    title: 'Gamma',
    cards: [{ id: 'c2', title: 'Two', order: 0 }]
  }
]

const manyColumns = (count: number): IKanbanColumn[] =>
  Array.from({ length: count }, (_, index) => ({
    id: `c${index}`,
    title: `Column ${index}`,
    cards: []
  }))

const rect = (left: number, right: number, top = 0, bottom = 600): DOMRect =>
  ({
    left,
    right,
    top,
    bottom,
    width: right - left,
    height: bottom - top,
    x: left,
    y: top,
    toJSON() {
      return {}
    }
  }) as DOMRect

const layout = (
  wrapper: VueWrapper,
  boxes: { left: number; right: number }[],
  viewport = { left: 0, top: 0, width: 1400, height: 600 }
) => {
  const board = wrapper.get('.of-kanban-board').element as HTMLElement
  const columnsEl = wrapper.get('.of-kanban-columns').element as HTMLElement
  const columnEls = wrapper.findAll('.of-kanban-column')
  columnEls.forEach((column, index) => {
    const box = boxes[index]
    column.element.getBoundingClientRect = () =>
      rect(box.left, box.right, viewport.top, viewport.top + viewport.height)
  })
  const contentLeft = Math.min(...boxes.map((box) => box.left))
  const contentRight = Math.max(...boxes.map((box) => box.right))
  columnsEl.getBoundingClientRect = () =>
    rect(
      contentLeft,
      contentRight,
      viewport.top,
      viewport.top + viewport.height
    )
  board.getBoundingClientRect = () =>
    rect(
      viewport.left,
      viewport.left + viewport.width,
      viewport.top,
      viewport.top + viewport.height
    )
  return board
}

const spread = (count: number, width = 350, gap = 16, origin = 0) =>
  Array.from({ length: count }, (_, index) => {
    const left = origin + index * (width + gap)
    return { left, right: left + width }
  })

const pointer = (
  target: Element | Window,
  type: string,
  x: number,
  y: number,
  init: PointerEventInit = {}
) => {
  target.dispatchEvent(
    new PointerEvent(type, {
      bubbles: true,
      cancelable: true,
      clientX: x,
      clientY: y,
      pointerId: 1,
      pointerType: 'mouse',
      button: 0,
      isPrimary: true,
      ...init
    })
  )
}

const boardClick = (target: Element) => {
  const event = new MouseEvent('click', {
    bubbles: true,
    cancelable: true,
    clientX: 40,
    clientY: 80
  })
  target.dispatchEvent(event)
  return event
}

const mountBoard = (props: Record<string, unknown> = {}) =>
  mount(KanbanBoard, {
    props: {
      id: 'column-reorder-spec',
      columns: columns(),
      disableInternalFilters: true,
      columnsDraggable: true,
      ...props
    }
  })

const ids = (wrapper: VueWrapper) =>
  wrapper
    .findAll('.of-kanban-column')
    .map((column) => column.attributes('data-column-id'))

describe('Kanban column reorder', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
    document.body.style.userSelect = ''
  })

  test('is disabled unless columnsDraggable is set', async () => {
    const wrapper = mountBoard({ columnsDraggable: false })
    layout(wrapper, spread(3))
    expect(wrapper.find('.of--column-draggable').exists()).toBe(false)
    pointer(
      wrapper.get('.of-kanban-column-header').element,
      'pointerdown',
      40,
      80
    )
    pointer(window, 'pointermove', 700, 80)
    pointer(window, 'pointerup', 700, 80)
    await nextTick()
    expect(wrapper.emitted('column-moved')).toBeUndefined()
    expect(wrapper.emitted('update:columns')).toBeUndefined()
    wrapper.unmount()
  })

  test('does not emit card hover while a column drag is in progress', async () => {
    const wrapper = mountBoard({
      dependencies: {
        enabled: true,
        getEdges: () => [{ from: 'c1', to: 'c2' }]
      }
    })
    layout(wrapper, spread(3))
    const header = wrapper.findAll('.of-kanban-column-header')[0].element
    pointer(header, 'pointerdown', 40, 80)
    pointer(window, 'pointermove', 52, 80)
    await nextTick()

    expect(wrapper.get('.of-kanban-board').classes()).toContain(
      'of--is-reordering-columns'
    )
    const card = wrapper.get('.of-kanban-card').element
    card.dispatchEvent(
      new MouseEvent('mouseenter', { bubbles: true, cancelable: true })
    )
    await nextTick()

    expect(wrapper.find('.of--dependency-related').exists()).toBe(false)
    expect(wrapper.find('.of--dependency-dimmed').exists()).toBe(false)
    card.dispatchEvent(
      new MouseEvent('click', { bubbles: true, cancelable: true })
    )
    await nextTick()
    expect(wrapper.emitted('card-click')).toBeUndefined()

    pointer(window, 'pointerup', 52, 80)
    await nextTick()
    wrapper.unmount()
  })

  test('emits the completed move and shows the drop indicator while dragging', async () => {
    const source = columns()
    const wrapper = mountBoard({ columns: source })
    layout(wrapper, spread(3))
    const header = wrapper.findAll('.of-kanban-column-header')[0].element
    pointer(header, 'pointerdown', 40, 80)
    pointer(window, 'pointermove', 52, 80)
    pointer(window, 'pointermove', 600, 80)
    await nextTick()

    expect(wrapper.get('.of-kanban-board').classes()).toContain(
      'of--is-reordering-columns'
    )
    expect(wrapper.findAll('.of-kanban-column')[0].classes()).toContain(
      'of--is-dragging'
    )
    expect(wrapper.get('.of-kanban-column-drag-ghost').text()).toBe('Alpha')
    expect(
      (
        wrapper.get('.of-kanban-board').element as HTMLElement
      ).style.getPropertyValue('--of-kanban-column-indicator-visible')
    ).toBe('visible')
    expect(
      (
        wrapper.get('.of-kanban-board').element as HTMLElement
      ).style.getPropertyValue('--of-kanban-column-indicator-x')
    ).toBe('723px')

    pointer(window, 'pointermove', 1000, 80)
    pointer(window, 'pointerup', 1000, 80)
    await nextTick()

    expect(wrapper.emitted('column-moved')).toEqual([
      [
        {
          columnId: 'a',
          fromIndex: 0,
          toIndex: 2,
          order: ['b', 'c', 'a']
        }
      ]
    ])
    const updated = wrapper
      .emitted('update:columns')
      ?.at(-1)?.[0] as IKanbanColumn[]
    expect(updated.map((column) => column.id)).toEqual(['b', 'c', 'a'])
    expect(updated[2].cards?.[0].id).toBe('c1')
    expect(source.map((column) => column.id)).toEqual(['a', 'b', 'c'])
    expect(wrapper.emitted('card-moved')).toBeUndefined()
    expect(wrapper.find('.of--is-dragging').exists()).toBe(false)
    expect(ids(wrapper)).toEqual(['a', 'b', 'c'])
    wrapper.unmount()
  })

  test('keeps filtered-out cards when columns are reordered', async () => {
    const source: IKanbanColumn[] = [
      {
        id: 'a',
        title: 'Alpha',
        cards: [
          { id: 'c1', title: 'One', order: 0, tags: ['Bug'] },
          { id: 'hidden', title: 'Hidden', order: 1, tags: ['Feature'] }
        ]
      },
      { id: 'b', title: 'Beta', cards: [] },
      { id: 'c', title: 'Gamma', cards: [] }
    ]
    const wrapper = mountBoard({
      columns: source,
      disableInternalFilters: false
    })
    await wrapper.get('[aria-label="Filter by tag Bug"]').trigger('click')
    await nextTick()
    expect(wrapper.text()).not.toContain('Hidden')
    layout(wrapper, spread(3))
    const header = wrapper.findAll('.of-kanban-column-header')[0].element
    pointer(header, 'pointerdown', 40, 80)
    pointer(window, 'pointermove', 52, 80)
    pointer(window, 'pointermove', 1000, 80)
    pointer(window, 'pointerup', 1000, 80)
    await nextTick()
    const updated = wrapper
      .emitted('update:columns')
      ?.at(-1)?.[0] as IKanbanColumn[]
    expect(updated.map((column) => column.id)).toEqual(['b', 'c', 'a'])
    expect(updated[2].cards?.map((card) => card.id)).toEqual(['c1', 'hidden'])
    wrapper.unmount()
  })

  test('shows the drop line on the first column when inserting at the start', async () => {
    const wrapper = mountBoard()
    layout(wrapper, spread(3))
    const header = wrapper.findAll('.of-kanban-column-header')[2].element
    pointer(header, 'pointerdown', 800, 80)
    pointer(window, 'pointermove', 820, 80)
    pointer(window, 'pointermove', 10, 80)
    await nextTick()
    const board = wrapper.get('.of-kanban-board').element as HTMLElement
    expect(board.style.getPropertyValue('--of-kanban-column-indicator-x')).toBe(
      '1px'
    )
    expect(
      board.style.getPropertyValue('--of-kanban-column-indicator-visible')
    ).toBe('visible')
    pointer(window, 'pointerup', 10, 80)
    wrapper.unmount()
  })

  test('places the start drop line from the computed column gap', async () => {
    const wrapper = mount(KanbanBoard, {
      attachTo: document.body,
      props: {
        id: 'column-reorder-spec',
        columns: columns(),
        disableInternalFilters: true,
        columnsDraggable: true
      }
    })
    const boxes = spread(3, 350, 24, 40)
    layout(wrapper, boxes)
    const columnsEl = wrapper.get('.of-kanban-columns').element as HTMLElement
    columnsEl.style.columnGap = '24px'
    columnsEl.getBoundingClientRect = () => rect(0, 1138, 0, 600)
    const header = wrapper.findAll('.of-kanban-column-header')[2].element
    pointer(header, 'pointerdown', boxes[2].left + 40, 80)
    pointer(window, 'pointermove', boxes[2].left + 60, 80)
    pointer(window, 'pointermove', 10, 80)
    await nextTick()
    expect(
      (
        wrapper.get('.of-kanban-board').element as HTMLElement
      ).style.getPropertyValue('--of-kanban-column-indicator-x')
    ).toBe(`${boxes[0].left - 12 - 1}px`)
    pointer(window, 'pointerup', 10, 80)
    wrapper.unmount()
  })

  test('keeps the end drop line on the last column when columns overflow the box', async () => {
    const wrapper = mountBoard({ columns: manyColumns(5) })
    const scroll = 496
    const shifted = spread(5).map((box) => ({
      left: box.left - scroll,
      right: box.right - scroll
    }))
    const board = layout(wrapper, shifted, {
      left: 324,
      top: 0,
      width: 1026,
      height: 600
    })
    const columnsEl = wrapper.get('.of-kanban-columns').element as HTMLElement
    // Stretched columns box is only as wide as the viewport, while children overflow.
    columnsEl.getBoundingClientRect = () =>
      rect(324 - scroll, 324 - scroll + 1026, 0, 600)

    const header = wrapper.get('.of-kanban-column-header').element
    pointer(header, 'pointerdown', shifted[0].left + 40, 80)
    pointer(window, 'pointermove', shifted[0].left + 60, 80)
    pointer(window, 'pointermove', shifted[4].right + 30, 80)
    await nextTick()

    expect(board.style.getPropertyValue('--of-kanban-column-indicator-x')).toBe(
      `${shifted[4].right - (324 - scroll) - 1}px`
    )
    pointer(window, 'pointerup', shifted[4].right + 30, 80)
    wrapper.unmount()
  })

  test('does not emit when the column is released in its own slot', async () => {
    const wrapper = mountBoard()
    layout(wrapper, spread(3))
    const header = wrapper.get('.of-kanban-column-header').element
    pointer(header, 'pointerdown', 40, 80)
    pointer(window, 'pointermove', 80, 80)
    pointer(window, 'pointerup', 80, 80)
    await nextTick()
    expect(wrapper.emitted('column-moved')).toBeUndefined()
    expect(wrapper.emitted('update:columns')).toBeUndefined()
    wrapper.unmount()
  })

  test('does not start a reorder from a single column or an empty board', async () => {
    const single = mountBoard({
      columns: [{ id: 'only', title: 'Only', cards: [] }]
    })
    expect(single.find('.of--column-draggable').exists()).toBe(false)
    pointer(
      single.get('.of-kanban-column-header').element,
      'pointerdown',
      20,
      40
    )
    pointer(window, 'pointermove', 400, 40)
    pointer(window, 'pointerup', 400, 40)
    await nextTick()
    expect(single.emitted('column-moved')).toBeUndefined()
    single.unmount()

    const empty = mountBoard({ columns: [] })
    expect(empty.find('.of-kanban-column').exists()).toBe(false)
    empty.unmount()
  })

  test('cancels when the pointer is released outside the board or Escape is pressed', async () => {
    const outside = mountBoard()
    layout(outside, spread(3))
    pointer(
      outside.get('.of-kanban-column-header').element,
      'pointerdown',
      40,
      80
    )
    pointer(window, 'pointermove', 600, 80)
    pointer(window, 'pointerup', 600, 4000)
    await nextTick()
    expect(outside.emitted('column-moved')).toBeUndefined()
    expect(outside.find('.of--is-dragging').exists()).toBe(false)
    outside.unmount()

    const escaped = mountBoard()
    layout(escaped, spread(3))
    pointer(
      escaped.get('.of-kanban-column-header').element,
      'pointerdown',
      40,
      80
    )
    pointer(window, 'pointermove', 600, 80)
    window.dispatchEvent(
      new KeyboardEvent('keydown', {
        key: 'Escape',
        bubbles: true,
        cancelable: true
      })
    )
    await nextTick()
    expect(escaped.emitted('column-moved')).toBeUndefined()
    expect(escaped.find('.of--is-dragging').exists()).toBe(false)
    escaped.unmount()
  })

  test('ignores drags that start on column actions', async () => {
    const wrapper = mountBoard()
    layout(wrapper, spread(3))
    const button = wrapper.get('.of-kanban-column-actions button').element
    pointer(button, 'pointerdown', 300, 80)
    pointer(window, 'pointermove', 700, 80)
    pointer(window, 'pointerup', 700, 80)
    await nextTick()
    expect(wrapper.emitted('column-moved')).toBeUndefined()
    expect(wrapper.find('.of--is-dragging').exists()).toBe(false)
    wrapper.unmount()
  })

  test('reorders a collapsed column using its narrow box', async () => {
    localStorage.setItem(
      'kanban-collapsed-columns-column-reorder-spec',
      JSON.stringify(['b'])
    )
    const wrapper = mountBoard()
    await nextTick()
    expect(wrapper.findAll('.of-kanban-column')[1].classes()).toContain(
      'of-is-collapsed'
    )
    layout(wrapper, [
      { left: 0, right: 350 },
      { left: 366, right: 414 },
      { left: 430, right: 780 }
    ])
    const collapsedHeader = wrapper.findAll('.of-kanban-column-header')[1]
      .element
    pointer(collapsedHeader, 'pointerdown', 380, 80)
    pointer(window, 'pointermove', 392, 80)
    pointer(window, 'pointermove', 700, 80)
    pointer(window, 'pointerup', 700, 80)
    await nextTick()
    expect(wrapper.emitted('column-moved')?.[0]?.[0]).toMatchObject({
      columnId: 'b',
      fromIndex: 1,
      toIndex: 2,
      order: ['a', 'c', 'b']
    })
    wrapper.unmount()
  })

  test('drops on the visible half of a partially off-screen column', async () => {
    const wrapper = mountBoard()
    layout(
      wrapper,
      [
        { left: -200, right: 150 },
        { left: 166, right: 516 },
        { left: 532, right: 882 }
      ],
      { left: 0, top: 0, width: 400, height: 600 }
    )
    const header = wrapper.findAll('.of-kanban-column-header')[2].element
    pointer(header, 'pointerdown', 20, 80)
    pointer(window, 'pointermove', 40, 80)
    pointer(window, 'pointermove', 100, 80)
    pointer(window, 'pointerup', 100, 80)
    await nextTick()
    expect(wrapper.emitted('column-moved')?.[0]?.[0]).toMatchObject({
      columnId: 'c',
      fromIndex: 2,
      toIndex: 1,
      order: ['a', 'c', 'b']
    })
    wrapper.unmount()
  })

  test('swallows the release click and not the click after the drag ends', async () => {
    const wrapper = mountBoard()
    layout(wrapper, spread(3))
    const header = wrapper.get('.of-kanban-column-header').element
    pointer(header, 'pointerdown', 40, 80)
    pointer(window, 'pointermove', 80, 80)
    pointer(window, 'pointerup', 80, 80)
    expect(boardClick(header).defaultPrevented).toBe(true)
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(boardClick(header).defaultPrevented).toBe(false)
    wrapper.unmount()
  })

  test('clears the click-guard timer when the board unmounts', () => {
    const setSpy = vi.spyOn(window, 'setTimeout')
    const clearSpy = vi.spyOn(window, 'clearTimeout')
    const lastGuardTimer = () => {
      const index = setSpy.mock.calls.findLastIndex((call) => call[1] === 0)
      return index >= 0 ? setSpy.mock.results[index]?.value : undefined
    }

    const afterDrop = mountBoard()
    layout(afterDrop, spread(3))
    const dropHeader = afterDrop.get('.of-kanban-column-header').element
    pointer(dropHeader, 'pointerdown', 40, 80)
    pointer(window, 'pointermove', 80, 80)
    pointer(window, 'pointerup', 80, 80)
    const dropTimer = lastGuardTimer()
    expect(dropTimer).toBeDefined()
    afterDrop.unmount()
    expect(clearSpy).toHaveBeenCalledWith(dropTimer)

    const duringDrag = mountBoard()
    layout(duringDrag, spread(3))
    const dragHeader = duringDrag.get('.of-kanban-column-header').element
    pointer(dragHeader, 'pointerdown', 40, 80)
    pointer(window, 'pointermove', 80, 80)
    duringDrag.unmount()
    const dragTimer = lastGuardTimer()
    expect(dragTimer).toBeDefined()
    expect(clearSpy).toHaveBeenCalledWith(dragTimer)
  })

  test('does not cancel the next click after Escape, pointercancel, or an outside release', async () => {
    const release = async (end: (board: HTMLElement) => void) => {
      const wrapper = mountBoard()
      const board = layout(wrapper, spread(3))
      const header = wrapper.get('.of-kanban-column-header').element
      pointer(header, 'pointerdown', 40, 80)
      pointer(window, 'pointermove', 600, 80)
      end(board)
      await new Promise((resolve) => setTimeout(resolve, 0))
      const click = boardClick(header)
      wrapper.unmount()
      return click.defaultPrevented
    }

    expect(
      await release(() => {
        window.dispatchEvent(
          new KeyboardEvent('keydown', {
            key: 'Escape',
            bubbles: true,
            cancelable: true
          })
        )
      })
    ).toBe(false)
    expect(
      await release(() => {
        pointer(window, 'pointercancel', 600, 80)
      })
    ).toBe(false)
    expect(
      await release((board) => {
        const rect = board.getBoundingClientRect()
        pointer(window, 'pointerup', 600, rect.bottom + 10)
      })
    ).toBe(false)
    expect(
      await release(() => {
        pointer(window, 'pointerup', 600, 4000)
      })
    ).toBe(false)
  })

  test('does not cancel the next tap after a touch drag', async () => {
    vi.useFakeTimers()
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation(() => 1)
    const wrapper = mountBoard()
    layout(wrapper, spread(3))
    const header = wrapper.get('.of-kanban-column-header').element
    pointer(header, 'pointerdown', 40, 80, { pointerType: 'touch' })
    await vi.advanceTimersByTimeAsync(200)
    pointer(window, 'pointermove', 600, 80, { pointerType: 'touch' })
    pointer(window, 'pointerup', 600, 80, { pointerType: 'touch' })
    await vi.advanceTimersByTimeAsync(0)
    expect(boardClick(header).defaultPrevented).toBe(false)
    wrapper.unmount()
  })

  test('scrolls a narrow viewport while the pointer stays in the edge', async () => {
    const frames: FrameRequestCallback[] = []
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation((callback) => {
      frames.push(callback)
      return frames.length
    })
    vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => {})
    const wrapper = mountBoard()
    const board = layout(wrapper, spread(6), {
      left: 0,
      top: 0,
      width: 320,
      height: 600
    })
    Object.defineProperty(board, 'scrollWidth', {
      value: 2400,
      configurable: true
    })
    Object.defineProperty(board, 'clientWidth', {
      value: 320,
      configurable: true
    })
    Object.defineProperty(board, 'scrollLeft', {
      value: 0,
      writable: true,
      configurable: true
    })

    pointer(
      wrapper.get('.of-kanban-column-header').element,
      'pointerdown',
      40,
      80
    )
    pointer(window, 'pointermove', 52, 80)
    pointer(window, 'pointermove', 310, 80)
    expect(frames.length).toBeGreaterThan(0)
    const before = board.scrollLeft
    frames[0](0)
    expect(board.scrollLeft).toBeGreaterThan(before)
    pointer(window, 'pointerup', 310, 80)
    wrapper.unmount()
  })

  test('scrolls a right-to-left board toward the inline end', async () => {
    const frames: FrameRequestCallback[] = []
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation((callback) => {
      frames.push(callback)
      return frames.length
    })
    vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => {})
    const wrapper = mountBoard()
    const board = layout(wrapper, spread(6), {
      left: 0,
      top: 0,
      width: 320,
      height: 600
    })
    Object.defineProperty(board, 'scrollWidth', {
      value: 2400,
      configurable: true
    })
    Object.defineProperty(board, 'clientWidth', {
      value: 320,
      configurable: true
    })
    Object.defineProperty(board, 'scrollLeft', {
      value: -200,
      writable: true,
      configurable: true
    })
    const style = vi
      .spyOn(window, 'getComputedStyle')
      .mockImplementation(() => ({ direction: 'rtl' }) as CSSStyleDeclaration)

    pointer(
      wrapper.get('.of-kanban-column-header').element,
      'pointerdown',
      40,
      80
    )
    pointer(window, 'pointermove', 52, 80)
    pointer(window, 'pointermove', 4, 80)
    expect(frames.length).toBeGreaterThan(0)
    frames[0](0)
    expect(board.scrollLeft).toBeLessThan(-200)

    board.scrollLeft = -200
    pointer(window, 'pointermove', 310, 80)
    frames.at(-1)!(0)
    expect(board.scrollLeft).toBeGreaterThan(-200)
    expect(board.scrollLeft).toBeLessThan(0)

    pointer(window, 'pointerup', 310, 80)
    style.mockRestore()
    wrapper.unmount()
  })

  test('moves the first and last columns in a long board', async () => {
    const wrapper = mountBoard({ columns: manyColumns(8) })
    const boxes = spread(8)
    layout(wrapper, boxes, { left: 0, top: 0, width: 4000, height: 600 })
    pointer(
      wrapper.get('.of-kanban-column-header').element,
      'pointerdown',
      20,
      80
    )
    pointer(window, 'pointermove', 40, 80)
    pointer(window, 'pointermove', boxes[7].right + 30, 80)
    pointer(window, 'pointerup', boxes[7].right + 30, 80)
    await nextTick()
    expect(wrapper.emitted('column-moved')?.[0]?.[0]).toMatchObject({
      columnId: 'c0',
      fromIndex: 0,
      toIndex: 7
    })

    const lastHeader = wrapper
      .findAll('.of-kanban-column-header')
      .at(-1)!.element
    pointer(lastHeader, 'pointerdown', boxes[7].left + 20, 120)
    pointer(window, 'pointermove', boxes[7].left + 40, 120)
    pointer(window, 'pointermove', 10, 120)
    pointer(window, 'pointerup', 10, 120)
    await nextTick()
    expect(wrapper.emitted('column-moved')?.[1]?.[0]).toMatchObject({
      columnId: 'c7',
      fromIndex: 7,
      toIndex: 0
    })
    wrapper.unmount()
  })

  test('follows the visual order when columns run right to left', async () => {
    const style = vi
      .spyOn(window, 'getComputedStyle')
      .mockImplementation(() => ({ direction: 'rtl' }) as CSSStyleDeclaration)
    const wrapper = mountBoard()
    layout(wrapper, [
      { left: 232, right: 332 },
      { left: 116, right: 216 },
      { left: 0, right: 100 }
    ])
    pointer(
      wrapper.get('.of-kanban-column-header').element,
      'pointerdown',
      250,
      80
    )
    pointer(window, 'pointermove', 270, 80)
    pointer(window, 'pointermove', 10, 80)
    pointer(window, 'pointerup', 10, 80)
    await nextTick()
    expect(wrapper.emitted('column-moved')?.[0]?.[0]).toMatchObject({
      columnId: 'a',
      fromIndex: 0,
      toIndex: 2,
      order: ['b', 'c', 'a']
    })
    style.mockRestore()
    wrapper.unmount()
  })

  test('starts a touch reorder only after a hold, and a swipe scrolls instead', async () => {
    vi.useFakeTimers()
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation(() => 1)
    const held = mountBoard()
    layout(held, spread(3))
    pointer(
      held.get('.of-kanban-column-header').element,
      'pointerdown',
      40,
      80,
      {
        pointerType: 'touch'
      }
    )
    vi.advanceTimersByTime(200)
    await nextTick()
    expect(held.find('.of--is-dragging').exists()).toBe(true)
    pointer(window, 'pointermove', 600, 80, { pointerType: 'touch' })
    pointer(window, 'pointerup', 600, 80, { pointerType: 'touch' })
    await nextTick()
    expect(held.emitted('column-moved')?.[0]?.[0]).toMatchObject({
      columnId: 'a',
      toIndex: 1
    })
    held.unmount()

    const swiped = mountBoard()
    layout(swiped, spread(3))
    pointer(
      swiped.get('.of-kanban-column-header').element,
      'pointerdown',
      40,
      80,
      {
        pointerType: 'touch'
      }
    )
    pointer(window, 'pointermove', 70, 80, { pointerType: 'touch' })
    vi.advanceTimersByTime(250)
    pointer(window, 'pointerup', 70, 80, { pointerType: 'touch' })
    await nextTick()
    expect(swiped.emitted('column-moved')).toBeUndefined()
    expect(swiped.find('.of--is-dragging').exists()).toBe(false)
    swiped.unmount()
  })

  test('captures the pointer when a column drag begins and restores selection after release', async () => {
    const wrapper = mountBoard()
    layout(wrapper, spread(3))
    const columnsEl = wrapper.get('.of-kanban-columns').element as HTMLElement
    const captured = new Set<number>()
    columnsEl.setPointerCapture = (pointerId: number) => {
      captured.add(pointerId)
    }
    columnsEl.hasPointerCapture = (pointerId: number) => captured.has(pointerId)
    columnsEl.releasePointerCapture = (pointerId: number) => {
      captured.delete(pointerId)
    }

    const header = wrapper.get('.of-kanban-column-header').element
    pointer(header, 'pointerdown', 40, 80)
    expect([...captured]).toEqual([])
    pointer(window, 'pointermove', 52, 80)
    await nextTick()
    expect([...captured]).toEqual([1])
    expect(document.body.style.userSelect).toBe('none')
    expect(wrapper.find('.of--is-dragging').exists()).toBe(true)

    pointer(window, 'pointerup', 52, 80)
    await nextTick()
    expect([...captured]).toEqual([])
    expect(document.body.style.userSelect).toBe('')
    expect(wrapper.find('.of--is-dragging').exists()).toBe(false)
    wrapper.unmount()
  })

  test('clears the drag when pointer capture is lost without pointerup', async () => {
    const wrapper = mountBoard()
    layout(wrapper, spread(3))
    const columnsEl = wrapper.get('.of-kanban-columns').element as HTMLElement
    const captured = new Set<number>()
    columnsEl.setPointerCapture = (pointerId: number) => {
      captured.add(pointerId)
    }
    columnsEl.hasPointerCapture = (pointerId: number) => captured.has(pointerId)
    columnsEl.releasePointerCapture = (pointerId: number) => {
      captured.delete(pointerId)
    }

    pointer(
      wrapper.get('.of-kanban-column-header').element,
      'pointerdown',
      40,
      80
    )
    pointer(window, 'pointermove', 600, 80)
    await nextTick()
    expect(document.body.style.userSelect).toBe('none')
    expect(wrapper.find('.of--is-dragging').exists()).toBe(true)

    captured.delete(1)
    columnsEl.dispatchEvent(
      new PointerEvent('lostpointercapture', {
        bubbles: true,
        pointerId: 1
      })
    )
    await nextTick()
    expect(document.body.style.userSelect).toBe('')
    expect(wrapper.find('.of--is-dragging').exists()).toBe(false)
    expect(wrapper.emitted('column-moved')).toBeUndefined()

    pointer(window, 'pointermove', 700, 80)
    await nextTick()
    expect(wrapper.find('.of--is-dragging').exists()).toBe(false)
    wrapper.unmount()
  })

  test('drops the gesture when the column list changes mid-drag', async () => {
    const wrapper = mountBoard()
    layout(wrapper, spread(3))
    pointer(
      wrapper.get('.of-kanban-column-header').element,
      'pointerdown',
      40,
      80
    )
    pointer(window, 'pointermove', 600, 80)
    await wrapper.setProps({
      columns: [
        { id: 'a', title: 'Alpha', cards: [] },
        { id: 'z', title: 'Zed', cards: [] }
      ]
    })
    await nextTick()
    expect(wrapper.find('.of--is-dragging').exists()).toBe(false)
    expect(wrapper.emitted('column-moved')).toBeUndefined()
    wrapper.unmount()
  })

  test('still moves a card when column reorder is enabled', async () => {
    const wrapper = mountBoard()
    layout(wrapper, spread(3))
    const card = wrapper.get('.of-kanban-card').element
    const store = new Map<string, string>()
    const dataTransfer = {
      effectAllowed: 'move',
      dropEffect: 'move',
      types: [] as string[],
      setData(type: string, value: string) {
        store.set(type, value)
        if (!this.types.includes(type)) this.types.push(type)
      },
      getData(type: string) {
        return store.get(type) ?? ''
      },
      setDragImage() {}
    }
    const drag = (type: string, target: Element) => {
      const event = new Event(type, { bubbles: true, cancelable: true })
      Object.defineProperty(event, 'clientX', { value: 400 })
      Object.defineProperty(event, 'clientY', { value: 200 })
      Object.defineProperty(event, 'dataTransfer', { value: dataTransfer })
      target.dispatchEvent(event)
    }
    drag('dragstart', card)
    const target = wrapper.findAll('.of-kanban-column-content')[1].element
    drag('dragover', target)
    drag('drop', target)
    await nextTick()
    expect(wrapper.emitted('card-moved')?.[0]?.[0]).toMatchObject({
      cardId: 'c1',
      fromColumn: 'a',
      toColumn: 'b'
    })
    expect(wrapper.emitted('column-moved')).toBeUndefined()
    wrapper.unmount()
  })

  test('exposes a keyboard grab handle and does not use aria-grabbed', () => {
    const wrapper = mountBoard()
    const title = wrapper.get('.of-kanban-column-title h3')
    expect(title.attributes('tabindex')).toBe('0')
    expect(title.attributes('aria-roledescription')).toBe('Reorder column')
    expect(wrapper.find('[aria-grabbed]').exists()).toBe(false)
    const locked = mountBoard({ columnsDraggable: false })
    expect(
      locked.get('.of-kanban-column-title h3').attributes('tabindex')
    ).toBeUndefined()
    wrapper.unmount()
    locked.unmount()
  })

  test('reorders a column with Space and arrow keys', async () => {
    const wrapper = mount(KanbanBoard, {
      attachTo: document.body,
      props: {
        id: 'column-reorder-spec',
        columns: columns(),
        disableInternalFilters: true,
        columnsDraggable: true
      }
    })
    layout(wrapper, spread(3))
    const title = wrapper.findAll('.of-kanban-column-title h3')[0]
    await title.trigger('keydown', { key: ' ' })
    await nextTick()
    expect(wrapper.get('.of-kanban-board').classes()).toContain(
      'of--is-keyboard-reordering-columns'
    )
    expect(wrapper.findAll('.of-kanban-column')[0].classes()).toContain(
      'of--is-dragging'
    )
    await title.trigger('keydown', { key: 'ArrowRight' })
    await title.trigger('keydown', { key: 'ArrowRight' })
    await nextTick()
    expect(
      (
        wrapper.get('.of-kanban-board').element as HTMLElement
      ).style.getPropertyValue('--of-kanban-column-indicator-visible')
    ).toBe('visible')
    await title.trigger('keydown', { key: ' ' })
    await nextTick()
    expect(wrapper.emitted('column-moved')?.[0]?.[0]).toMatchObject({
      columnId: 'a',
      fromIndex: 0,
      toIndex: 2,
      order: ['b', 'c', 'a']
    })
    expect(wrapper.find('.of--is-dragging').exists()).toBe(false)
    wrapper.unmount()
  })

  test('cancels a keyboard reorder with Escape and ignores a drop in place', async () => {
    const escaped = mountBoard()
    layout(escaped, spread(3))
    const title = escaped.findAll('.of-kanban-column-title h3')[0]
    await title.trigger('keydown', { key: 'Enter' })
    await title.trigger('keydown', { key: 'ArrowRight' })
    window.dispatchEvent(
      new KeyboardEvent('keydown', {
        key: 'Escape',
        bubbles: true,
        cancelable: true
      })
    )
    await nextTick()
    expect(escaped.emitted('column-moved')).toBeUndefined()
    expect(escaped.find('.of--is-dragging').exists()).toBe(false)
    escaped.unmount()

    const inplace = mountBoard()
    layout(inplace, spread(3))
    const same = inplace.findAll('.of-kanban-column-title h3')[0]
    await same.trigger('keydown', { key: ' ' })
    await same.trigger('keydown', { key: ' ' })
    await nextTick()
    expect(inplace.emitted('column-moved')).toBeUndefined()
    expect(inplace.emitted('update:columns')).toBeUndefined()
    inplace.unmount()
  })
})
