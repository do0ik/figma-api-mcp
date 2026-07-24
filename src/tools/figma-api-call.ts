import { z } from 'zod'
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { matchEndpoint, type Endpoint } from '../spec/endpoints.js'
import { ok, fail } from './helpers.js'
import type { Deps } from './deps.js'

const MAX_CHARS = 60_000

export function registerFigmaApiCall(server: McpServer, deps: Deps, endpoints: Endpoint[]): void {
  server.registerTool(
    'figma_api_call',
    {
      title: 'Figma REST API 직접 호출 (범용)',
      description:
        '전용 도구가 없는 Figma REST API 엔드포인트를 직접 호출한다. 경로는 공식 OpenAPI 명세로 검증된다. 예: GET /v1/files/{file_key}/versions',
      inputSchema: {
        method: z.enum(['GET', 'POST', 'PUT', 'DELETE']),
        path: z.string().describe('/v1/... 형태의 API 경로 (실제 값 치환된 상태)'),
        params: z.record(z.string()).optional().describe('쿼리 파라미터'),
        body: z.record(z.unknown()).optional().describe('요청 본문 (POST/PUT)'),
      },
    },
    async ({ method, path, params, body }) => {
      try {
        if (!/^\/v\d+\//.test(path)) {
          return fail(`path는 /v1/... 형태의 API 경로여야 합니다: ${path}`)
        }

        if (endpoints.length) {
          const matched = matchEndpoint(endpoints, method, path)
          if (!matched) {
            const candidates = endpoints
              .filter((e) => e.method === method)
              .slice(0, 15)
              .map((e) => `  ${e.method} ${e.path} — ${e.summary}`)
              .join('\n')
            return fail(
              `공식 OpenAPI 명세에 없는 경로입니다: ${method} ${path}\n같은 메서드의 사용 가능한 경로 예시:\n${candidates}`,
            )
          }
        }

        const data = await deps.client.request<unknown>(path, params, { method, body })
        const text = JSON.stringify(data, null, 2) // 실제 전송 형태(ok()의 pretty-print)와 동일한 직렬화로 측정
        if (text.length > MAX_CHARS) {
          return ok({
            truncated: true,
            note: `응답이 ${text.length}자라 ${MAX_CHARS}자로 절삭했습니다. 더 좁은 조회(depth, ids 등)를 사용하세요.`,
            preview: text.slice(0, MAX_CHARS),
          })
        }
        return ok({ truncated: false, data })
      } catch (e) {
        return fail(e)
      }
    },
  )
}
