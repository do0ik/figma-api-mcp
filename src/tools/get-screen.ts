import { z } from 'zod'
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import type { GetFileNodesResponse } from '@figma/rest-api-spec'
import { parseFigmaRef } from '../url.js'
import { simplifyNode } from '../simplify.js'
import { ok, fail } from './helpers.js'
import type { Deps } from './deps.js'

export function registerGetScreen(server: McpServer, deps: Deps): void {
  server.registerTool(
    'get_screen',
    {
      title: '화면(노드) 구조 조회',
      description:
        'Figma "선택 항목 복사" URL의 화면(프레임/노드) 구조를 에이전트 친화적으로 축약한 JSON으로 반환한다. 레이아웃·색상·타이포·텍스트를 포함한다. 시각적 확인은 get_screenshot을 함께 사용할 것.',
      inputSchema: {
        url: z.string().describe('Figma URL(선택 항목 복사) 또는 fileKey'),
        nodeId: z.string().optional().describe('URL에 node-id가 없을 때 직접 지정 (예: 1:273 또는 1-273)'),
        depth: z.number().int().min(1).optional().describe('하위 트리 깊이 제한 (기본: 전체)'),
      },
    },
    async ({ url, nodeId, depth }) => {
      try {
        const ref = parseFigmaRef(url)
        const id = (nodeId ?? ref.nodeId)?.replace(/-/g, ':')
        if (!id) {
          return fail(
            'node-id가 없습니다. Figma에서 프레임 우클릭 > "선택 항목 링크 복사"로 URL을 얻거나, list_screens로 화면 목록을 조회하세요.',
          )
        }
        const res = await deps.client.request<GetFileNodesResponse>(
          `/v1/files/${ref.fileKey}/nodes`,
          { ids: id, depth },
        )
        const entry = res.nodes[id]
        if (!entry) return fail(`노드 ${id}를 파일 ${ref.fileKey}에서 찾을 수 없습니다.`)
        const componentNames = Object.fromEntries(
          Object.entries(entry.components ?? {}).map(([k, v]) => [k, (v as any).name as string]),
        )
        return ok({
          fileName: res.name,
          node: simplifyNode(entry.document, componentNames),
          hint: '시각적 확인이 필요하면 같은 URL로 get_screenshot을 호출하세요.',
        })
      } catch (e) {
        return fail(e)
      }
    },
  )
}
