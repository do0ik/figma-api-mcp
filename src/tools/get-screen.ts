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
        'Figma "선택 항목 복사" URL의 화면(프레임/노드) 구조를 에이전트 친화적으로 축약한 JSON으로 반환한다. 레이아웃·색상·타이포·텍스트를 포함한다. ' +
        'layout 좌표는 요청 루트 노드 기준 상대좌표이며(절대좌표 = layout + origin), 축약본이므로 정밀 구현이 필요하면 figma_api_call로 원본을 확인할 것. ' +
        '시각적 확인은 get_screenshot을 함께 사용할 것.',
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
        const box = (entry.document as any).absoluteBoundingBox
        const origin = { x: box?.x ?? 0, y: box?.y ?? 0 }
        return ok({
          fileName: res.name,
          origin,
          node: simplifyNode(entry.document, componentNames, { originX: origin.x, originY: origin.y }),
          hint:
            '시각적 확인이 필요하면 같은 URL로 get_screenshot을 호출하세요. ' +
            'layout 좌표는 origin 기준 상대좌표이며(절대좌표 = layout + origin), ' +
            '값이 없는 필드는 대부분 기본값을 의미합니다(예: layoutSizing 미표시=FIXED, layoutGrow 미표시=0, clipsContent 미표시=false). ' +
            '테두리 면별 두께/정렬(strokeWeights·strokeAlign), 그림자 offset·spread, 반응형 크기 정책, ' +
            '텍스트 세로정렬·오토리사이즈, 리사이즈 제약(constraints) 등 정밀 구현이 필요하면 ' +
            'figma_api_call로 GET /v1/files/{key}/nodes?ids=... 원본을 직접 확인하세요.',
        })
      } catch (e) {
        return fail(e)
      }
    },
  )
}
