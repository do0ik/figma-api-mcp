import { describe, expect, it } from 'vitest'
import { existsSync, readFileSync } from 'node:fs'
import { HANDLED, IGNORED } from '../src/property-classification.js'

const specPath = new URL('../dist/spec/node-properties.json', import.meta.url)

describe('node-properties 감사', () => {
  it('모든 노드 속성이 HANDLED 또는 IGNORED로 분류돼 있다', () => {
    if (!existsSync(specPath)) {
      throw new Error('dist/spec/node-properties.json 없음 — 먼저 `npm run build`를 실행하세요.')
    }
    const properties = JSON.parse(readFileSync(specPath, 'utf8')) as { property: string }[]
    const unclassified = properties.map((p) => p.property).filter((n) => !HANDLED.has(n) && !(n in IGNORED))
    expect(unclassified, `미분류 속성: ${unclassified.join(', ')}`).toEqual([])
  })
})
