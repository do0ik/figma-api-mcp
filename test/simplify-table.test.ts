import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { simplifyNode } from '../src/simplify.js'

const fixture = JSON.parse(
  readFileSync(new URL('./fixtures/table-node.json', import.meta.url), 'utf8'),
)

describe('simplifyNode - 면별 stroke, 상대좌표, 크기정책', () => {
  const result = simplifyNode(fixture, {}, { originX: -40, originY: -379 })

  it('루트: strokeWeights, strokeAlign, 상대좌표 layout, renderBounds를 노출한다', () => {
    expect(result.strokeWeights).toEqual({ top: 1, right: 0, bottom: 1, left: 0 })
    expect(result.strokeAlign).toBe('OUTSIDE')
    expect(result.layout).toEqual({ x: 0, y: 0, width: 327, height: 360 })
    expect(result.renderBounds).toEqual({ x: -1, y: -1, width: 329, height: 362 })
  })

  it('Row: absoluteBoundingBox와 absoluteRenderBounds가 같으면 renderBounds를 노출하지 않는다', () => {
    const row = result.children!.find((c) => c.id === '6497:13636')!
    expect(row.renderBounds).toBeUndefined()
  })

  it('Label Cell: strokeAlign은 INSIDE, strokeWeights는 노출되지만 FIXED/0인 크기정책은 생략된다', () => {
    const row = result.children!.find((c) => c.id === '6497:13636')!
    const labelCell = row.children!.find((c) => c.id === '6497:13637')!
    expect(labelCell.strokeAlign).toBe('INSIDE')
    expect(labelCell.strokeWeights).toEqual({ top: 1, right: 0, bottom: 0, left: 0 })
    expect(labelCell.layoutSizingHorizontal).toBeUndefined()
    expect(labelCell.layoutGrow).toBeUndefined()
  })

  it('Value Cell: layoutSizingHorizontal FILL, layoutGrow 1, 상대좌표 layout.x가 130이다', () => {
    const row = result.children!.find((c) => c.id === '6497:13636')!
    const valueCell = row.children!.find((c) => c.id === '6497:13638')!
    expect(valueCell.layoutSizingHorizontal).toBe('FILL')
    expect(valueCell.layoutGrow).toBe(1)
    expect(valueCell.layout!.x).toBe(130)
  })

  it('ctx를 생략하면 절대좌표를 그대로 반환한다 (하위호환)', () => {
    const withoutCtx = simplifyNode(fixture)
    expect(withoutCtx.layout!.x).toBe(-40)
  })
})
