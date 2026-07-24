import { readFileSync } from 'node:fs'
import { join } from 'node:path'

/**
 * .env 형식 파일 파서 (dotenv 미사용 이유: 최신 dotenv는 stdout에 배너를 출력해
 * stdio MCP 프로토콜을 깨뜨릴 수 있다).
 */
function parseEnvFile(content: string): Record<string, string> {
  const out: Record<string, string> = {}
  for (const line of content.split('\n')) {
    const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/)
    if (!m || m[1].startsWith('#')) continue
    let value = m[2].trim()
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1)
    }
    out[m[1]] = value
  }
  return out
}

export function loadPat(cwd = process.cwd()): string {
  if (process.env.FIGMA_PAT) return process.env.FIGMA_PAT

  try {
    const parsed = parseEnvFile(readFileSync(join(cwd, '.env.mcp.local'), 'utf8'))
    if (parsed.FIGMA_PAT) return parsed.FIGMA_PAT
  } catch {
    // 파일 없음 — 아래에서 안내 에러
  }

  throw new Error(
    [
      'FIGMA_PAT가 설정되지 않았습니다.',
      `프로젝트 루트(${cwd})의 .env.mcp.local 파일에 다음을 추가하세요:`,
      '  FIGMA_PAT=figd_xxxxxxxx',
      '토큰 발급: Figma > Settings > Security > Personal access tokens',
      '(필요 스코프: File content read-only, Comments read)',
    ].join('\n'),
  )
}
