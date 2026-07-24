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
      justify: 'CENTER',
    })
  })

  it('SOLID fill을 hex로, 알파는 rgba로 변환한다', () => {
    expect(result.fills).toEqual(['#ffffff'])
    const button = result.children!.find((c) => c.id === '1:276')!
    expect(button.fills).toEqual(['rgba(51, 102, 255, 0.5)'])
  })

  it('텍스트 노드의 내용과 타이포그래피를 보존한다', () => {
    const title = result.children!.find((c) => c.id === '1:274')!
    expect(title.text).toBe('로그인')
    expect(title.typography).toMatchObject({ fontFamily: 'Pretendard', fontSize: 24, fontWeight: 700 })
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
})
