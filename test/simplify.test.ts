import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { simplifyNode } from '../src/simplify.js'

const fixture = JSON.parse(
  readFileSync(new URL('./fixtures/frame-node.json', import.meta.url), 'utf8'),
)

describe('simplifyNode', () => {
  const result = simplifyNode(fixture, { '9:99': 'Button/Primary' })

  it('레이아웃과 오토레이아웃을 보존한다', () => {
    expect(result.layout).toEqual({ x: 0, y: 0, width: 375, height: 812 })
    expect(result.autoLayout).toEqual({
      direction: 'vertical',
      gap: 16,
      padding: [24, 20, 24, 20],
      align: 'CENTER',
      justify: 'SPACE_BETWEEN',
    })
    expect(result.cornerRadius).toBe(12)
  })

  it('SOLID fill을 hex로, 알파는 rgba로 변환한다', () => {
    expect(result.fills).toEqual(['#ffffff'])
    const title = result.children!.find((c) => c.id === '1:274')!
    expect(title.fills).toEqual(['#111111'])
    const button = result.children!.find((c) => c.id === '1:276')!
    expect(button.fills).toEqual(['rgba(51, 102, 255, 0.5)'])
  })

  it('텍스트 노드의 내용과 타이포그래피를 보존한다', () => {
    const title = result.children!.find((c) => c.id === '1:274')!
    expect(title.text).toBe('로그인')
    expect(title.typography).toMatchObject({ fontFamily: 'Pretendard', fontSize: 24, fontWeight: 700 })
    expect(title.typography!.letterSpacing).toBeUndefined()
    expect(title.typography!.textAutoResize).toBeUndefined()
  })

  it('벡터 geometry 필드를 제거한다', () => {
    expect(JSON.stringify(result)).not.toContain('fillGeometry')
    expect(JSON.stringify(result)).not.toContain('windingRule')
  })

  it('숨김 노드는 visible: false로 표시한다', () => {
    const hidden = result.children!.find((c) => c.id === '1:275')!
    expect(hidden.visible).toBe(false)
  })

  it('컴포넌트 인스턴스에 컴포넌트 이름을 붙인다', () => {
    const button = result.children!.find((c) => c.id === '1:276')!
    expect(button.componentId).toBe('9:99')
    expect(button.componentName).toBe('Button/Primary')
  })

  it('버튼 노드의 opacity, cornerRadius, effects를 보존한다', () => {
    const button = result.children!.find((c) => c.id === '1:276')!
    expect(button.opacity).toBe(0.8)
    expect(button.cornerRadius).toBe(8)
    expect(button.effects).toEqual([{ type: 'drop_shadow' }])
  })
})
