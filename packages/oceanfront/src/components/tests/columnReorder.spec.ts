import {
  clampColumnIndicatorLeft,
  clampEdgeScrollLeft,
  columnIndicatorTrackWidth,
  getEdgeScrollDelta,
  moveListItem,
  resolveColumnDrop,
  resolveColumnDropToIndex,
  type ColumnBox
} from '../KanbanBoard/utils/columnReorder'

const box = (
  index: number,
  left: number,
  width: number,
  id = String(index)
): ColumnBox => ({
  index,
  id,
  left,
  right: left + width
})

const row = (count: number, width = 350, gap = 16): ColumnBox[] =>
  Array.from({ length: count }, (_, index) =>
    box(index, index * (width + gap), width, `c${index}`)
  )

const orderAfter = (count: number, from: number, to: number) =>
  moveListItem(
    Array.from({ length: count }, (_, index) => index),
    from,
    to
  )

describe('resolveColumnDrop', () => {
  test('moves across the midpoint and ignores a drop in the original slot', () => {
    const boxes = row(4)
    expect(resolveColumnDrop(10, boxes, 1)).toEqual({
      toIndex: 0,
      anchorX: boxes[0].left - 8
    })
    expect(resolveColumnDrop(boxes[0].right + 4, boxes, 1)).toBeNull()
    expect(
      resolveColumnDrop((boxes[2].left + boxes[2].right) / 2 + 1, boxes, 1)
        ?.toIndex
    ).toBe(2)
  })

  test('treats an exact midpoint as the following slot', () => {
    const boxes = row(3)
    const mid = (boxes[1].left + boxes[1].right) / 2
    expect(resolveColumnDrop(mid, boxes, 2)).toBeNull()
    expect(resolveColumnDrop(mid - 0.1, boxes, 2)?.toIndex).toBe(1)
  })

  test('moves the first column to the end and the last column to the start', () => {
    const boxes = row(30)
    const last = boxes[29]
    expect(resolveColumnDrop(last.right + 20, boxes, 0)?.toIndex).toBe(29)
    expect(orderAfter(30, 0, 29)[29]).toBe(0)
    expect(resolveColumnDrop(boxes[0].left + 1, boxes, 29)?.toIndex).toBe(0)
    expect(orderAfter(30, 29, 0)[0]).toBe(29)
  })

  test('uses the full box when only a sliver is inside the viewport', () => {
    const boxes = [
      box(0, -200, 350, 'partial'),
      box(1, 166, 350, 'next'),
      box(2, 532, 350, 'dragged')
    ]
    const visibleSliver = 100
    expect(visibleSliver).toBeGreaterThan(boxes[0].left)
    expect(visibleSliver).toBeLessThan(boxes[0].right)
    expect(resolveColumnDrop(visibleSliver, boxes, 2)?.toIndex).toBe(1)
    expect(resolveColumnDrop(-40, boxes, 2)?.toIndex).toBe(0)
  })

  test('hits a collapsed column by its narrow box', () => {
    const boxes = [
      box(0, 0, 350, 'open'),
      box(1, 366, 48, 'collapsed'),
      box(2, 430, 350, 'tail')
    ]
    const mid = (boxes[1].left + boxes[1].right) / 2
    expect(resolveColumnDrop(mid - 1, boxes, 2)?.toIndex).toBe(1)
    expect(resolveColumnDrop(mid + 1, boxes, 0)?.toIndex).toBe(1)
    expect(resolveColumnDrop(mid, boxes, 1)).toBeNull()
  })

  test('keeps a column wider than the viewport on the correct side of its midpoint', () => {
    const boxes = [box(0, 0, 350, 'wide'), box(1, 366, 350, 'offscreen')]
    expect(resolveColumnDrop(300, boxes, 0)).toBeNull()
    expect(resolveColumnDrop(20, boxes, 1)?.toIndex).toBe(0)
    expect(resolveColumnDrop(600, boxes, 0)?.toIndex).toBe(1)
  })

  test('reverses hit testing when index 0 is on the right', () => {
    const boxes = [
      box(0, 232, 100, 'a'),
      box(1, 116, 100, 'b'),
      box(2, 0, 100, 'c')
    ]
    expect(resolveColumnDrop(10, boxes, 0, true)?.toIndex).toBe(2)
    expect(orderAfter(3, 0, 2)).toEqual([1, 2, 0])
    expect(resolveColumnDrop(400, boxes, 2, true)?.toIndex).toBe(0)
    expect(orderAfter(3, 2, 0)).toEqual([2, 0, 1])
  })

  test('offsets the first and last drop lines by half the given gap', () => {
    const boxes = row(3, 350, 24)
    expect(resolveColumnDrop(10, boxes, 1, false, 24)).toEqual({
      toIndex: 0,
      anchorX: boxes[0].left - 12
    })
    expect(
      resolveColumnDrop(boxes[2].right + 20, boxes, 0, false, 24)?.anchorX
    ).toBe(boxes[2].right + 12)
    expect(resolveColumnDropToIndex(boxes, 2, 0, false, 24)?.anchorX).toBe(
      boxes[0].left - 12
    )
  })

  test('places the drop line at the same anchors as a pointer drop to that index', () => {
    const boxes = row(3)
    expect(resolveColumnDropToIndex(boxes, 0, 2)).toEqual(
      resolveColumnDrop(boxes[2].right + 20, boxes, 0)
    )
    expect(resolveColumnDropToIndex(boxes, 2, 0)).toEqual(
      resolveColumnDrop(boxes[0].left + 1, boxes, 2)
    )
    expect(resolveColumnDropToIndex(boxes, 1, 1)).toBeNull()
    const rtlBoxes = [
      box(0, 232, 100, 'a'),
      box(1, 116, 100, 'b'),
      box(2, 0, 100, 'c')
    ]
    expect(resolveColumnDropToIndex(rtlBoxes, 0, 2, true)).toEqual(
      resolveColumnDrop(10, rtlBoxes, 0, true)
    )
  })

  test('returns null for a single column, an empty board, and a bad pointer', () => {
    expect(resolveColumnDrop(10, row(1), 0)).toBeNull()
    expect(resolveColumnDrop(10, [], 0)).toBeNull()
    expect(resolveColumnDrop(Number.NaN, row(3), 0)).toBeNull()
    expect(resolveColumnDrop(10, row(3), -1)).toBeNull()
  })
})

describe('columnIndicatorTrackWidth', () => {
  test('uses the column extent when boxes overflow a viewport-sized columns element', () => {
    const boxes = row(5)
    expect(columnIndicatorTrackWidth(0, 1026, boxes)).toBe(boxes[4].right)
    expect(
      columnIndicatorTrackWidth(
        -172,
        1026,
        boxes.map((box) => ({
          ...box,
          left: box.left - 172,
          right: box.right - 172
        }))
      )
    ).toBe(boxes[4].right)
  })

  test('keeps the stretched columns width when it is already wider than the boxes', () => {
    expect(columnIndicatorTrackWidth(0, 1400, row(3))).toBe(1400)
  })
})

describe('clampColumnIndicatorLeft', () => {
  test('pins the line that would sit before the first column', () => {
    expect(clampColumnIndicatorLeft(-8, 0, 1082, 0, 1400)).toBe(1)
  })

  test('pins the line that would sit after the last column', () => {
    expect(clampColumnIndicatorLeft(1090, 0, 1082, 0, 1400)).toBe(1081)
  })

  test('leaves a gap between columns where it is', () => {
    expect(clampColumnIndicatorLeft(724, 0, 1082, 0, 1400)).toBe(723)
  })

  test('pins a first-slot line onto the visible edge when that column is partly off screen', () => {
    expect(clampColumnIndicatorLeft(-28, -20, 900, 0, 400)).toBe(21)
  })

  test('keeps the end-slot line on the last column when the track is wider than the viewport box', () => {
    const boxes = [
      box(0, -172, 350, 'a'),
      box(1, 194, 350, 'b'),
      box(2, 560, 350, 'c'),
      box(3, 926, 350, 'd'),
      box(4, 1292, 48, 'e')
    ]
    const track = columnIndicatorTrackWidth(-172, 1026, boxes)
    const anchorX = boxes[4].right + 8
    expect(clampColumnIndicatorLeft(anchorX, -172, track, 324, 1350)).toBe(
      boxes[4].right - -172 - 1
    )
  })
})

describe('clampEdgeScrollLeft', () => {
  test('keeps LTR inside the positive range', () => {
    expect(clampEdgeScrollLeft(0, 22, 2080)).toBe(22)
    expect(clampEdgeScrollLeft(2070, 22, 2080)).toBe(2080)
    expect(clampEdgeScrollLeft(10, -22, 2080)).toBe(0)
  })

  test('scrolls RTL toward a negative end and does not snap back to zero', () => {
    expect(clampEdgeScrollLeft(0, -20, 2080, true)).toBe(-20)
    expect(clampEdgeScrollLeft(-200, -20, 2080, true)).toBe(-220)
    expect(clampEdgeScrollLeft(-200, 17, 2080, true)).toBe(-183)
    expect(clampEdgeScrollLeft(-2070, -20, 2080, true)).toBe(-2080)
    expect(clampEdgeScrollLeft(-20, 40, 2080, true)).toBe(0)
  })
})

describe('getEdgeScrollDelta', () => {
  test('stays still in the middle and speeds up toward the edge', () => {
    expect(getEdgeScrollDelta(500, 0, 1000)).toBe(0)
    expect(getEdgeScrollDelta(0, 0, 1000)).toBe(-22)
    expect(getEdgeScrollDelta(1000, 0, 1000)).toBe(22)
    expect(Math.abs(getEdgeScrollDelta(0, 0, 1000))).toBeGreaterThan(
      Math.abs(getEdgeScrollDelta(40, 0, 1000))
    )
  })

  test('uses a smaller edge on a narrow viewport and ignores a zero-width one', () => {
    expect(getEdgeScrollDelta(320, 0, 320)).toBe(22)
    expect(getEdgeScrollDelta(300, 0, 320)).toBe(12)
    expect(getEdgeScrollDelta(10, 0, 320)).toBeLessThan(0)
    expect(getEdgeScrollDelta(10, 0, 0)).toBe(0)
    expect(getEdgeScrollDelta(Number.NaN, 0, 320)).toBe(0)
  })
})

describe('moveListItem', () => {
  test('reorders without mutating the source', () => {
    const source = ['a', 'b', 'c', 'd']
    expect(moveListItem(source, 0, 3)).toEqual(['b', 'c', 'd', 'a'])
    expect(moveListItem(source, 3, 0)).toEqual(['d', 'a', 'b', 'c'])
    expect(moveListItem(source, 1, 1)).toEqual(source)
    expect(source).toEqual(['a', 'b', 'c', 'd'])
  })
})
