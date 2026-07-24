import { afterEach, describe, expect, it } from 'vitest'
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { loadPat } from '../src/config.js'

const dirs: string[] = []
function tempDir(): string {
  const d = mkdtempSync(join(tmpdir(), 'figma-mcp-test-'))
  dirs.push(d)
  return d
}

afterEach(() => {
  delete process.env.FIGMA_PAT
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true })
})

describe('loadPat', () => {
  it('환경변수 FIGMA_PAT를 최우선으로 사용한다', () => {
    process.env.FIGMA_PAT = 'figd_from_env'
    expect(loadPat(tempDir())).toBe('figd_from_env')
  })

  it('.env.mcp.local에서 읽는다 (따옴표/공백/주석 허용)', () => {
    const dir = tempDir()
    writeFileSync(join(dir, '.env.mcp.local'), '# comment\nOTHER=1\nFIGMA_PAT = "figd_from_file"\n')
    expect(loadPat(dir)).toBe('figd_from_file')
  })

  it('토큰이 없으면 발급 안내를 포함한 에러', () => {
    expect(() => loadPat(tempDir())).toThrow(/FIGMA_PAT/)
    expect(() => loadPat(tempDir())).toThrow(/\.env\.mcp\.local/)
  })
})
