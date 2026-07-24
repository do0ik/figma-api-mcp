import { describe, it, expect } from 'vitest'
import { parseFigmaRef } from '../src/url.js'

describe('parseFigmaRef', () => {
  it('design URL에서 fileKey와 node-id를 추출한다', () => {
    const ref = parseFigmaRef(
      'https://www.figma.com/design/7uojx6Z3tpeCvuUWl1CAvg/%EC%A0%9C%EB%AA%A9-%EC%97%86%EC%9D%8C?node-id=1-273&t=A2JDzAGO8DOWqJAf-4',
    )
    expect(ref).toEqual({ fileKey: '7uojx6Z3tpeCvuUWl1CAvg', nodeId: '1:273' })
  })

  it('레거시 /file/ URL도 지원한다', () => {
    const ref = parseFigmaRef('https://www.figma.com/file/abcDEF123/My-App?node-id=12-34')
    expect(ref).toEqual({ fileKey: 'abcDEF123', nodeId: '12:34' })
  })

  it('proto URL도 지원한다', () => {
    const ref = parseFigmaRef('https://www.figma.com/proto/abcDEF123/App?node-id=5-6')
    expect(ref.fileKey).toBe('abcDEF123')
  })

  it('node-id가 없으면 nodeId는 undefined', () => {
    expect(parseFigmaRef('https://www.figma.com/design/abcDEF123/App')).toEqual({
      fileKey: 'abcDEF123',
      nodeId: undefined,
    })
  })

  it('raw fileKey 문자열을 그대로 받는다', () => {
    expect(parseFigmaRef('7uojx6Z3tpeCvuUWl1CAvg')).toEqual({
      fileKey: '7uojx6Z3tpeCvuUWl1CAvg',
      nodeId: undefined,
    })
  })

  it('Figma URL이 아니면 에러', () => {
    expect(() => parseFigmaRef('https://example.com/whatever')).toThrow(/Figma/)
  })

  it('Figma 도메인이 아니면 에러 (not-figma.example.com)', () => {
    expect(() => parseFigmaRef('https://not-figma.example.com/design/abcDEF1234567890')).toThrow(
      /Figma 도메인/,
    )
  })

  it('figma.com (www 없음) 도메인도 정상 파싱', () => {
    const ref = parseFigmaRef('https://figma.com/design/7uojx6Z3tpeCvuUWl1CAvg/Title')
    expect(ref).toEqual({ fileKey: '7uojx6Z3tpeCvuUWl1CAvg', nodeId: undefined })
  })
})
