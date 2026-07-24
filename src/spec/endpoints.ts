import { readFileSync } from 'node:fs'

export interface Endpoint {
  method: string
  path: string
  summary: string
}

/** 빌드 시 extract-spec.mjs가 생성한 endpoints.json 로드 (dist/spec/에서 실행됨) */
export function loadEndpoints(): Endpoint[] {
  try {
    const url = new URL('./endpoints.json', import.meta.url)
    return JSON.parse(readFileSync(url, 'utf8')) as Endpoint[]
  } catch {
    console.error('[figma-api-mcp] endpoints.json 없음 — figma_api_call 명세 검증이 비활성화됩니다.')
    return []
  }
}

export function matchEndpoint(
  endpoints: Endpoint[],
  method: string,
  path: string,
): Endpoint | undefined {
  const segments = path.split('?')[0].split('/').filter(Boolean)
  return endpoints.find((e) => {
    if (e.method !== method.toUpperCase()) return false
    const template = e.path.split('/').filter(Boolean)
    if (template.length !== segments.length) return false
    return template.every((t, i) => t.startsWith('{') || t === segments[i])
  })
}
