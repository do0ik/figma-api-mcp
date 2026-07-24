import { z } from 'zod'
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { parseFigmaRef } from '../url.js'
import { ok, fail } from './helpers.js'
import type { Deps } from './deps.js'

export function registerGetComponents(server: McpServer, deps: Deps): void {
  server.registerTool(
    'get_components',
    {
      title: '컴포넌트 목록 조회',
      description:
        '파일의 컴포넌트 목록(이름, node-id, 설명, 소속 컴포넌트셋)을 반환한다. 코드 컴포넌트 매핑이나 재사용 판단에 사용. published 컴포넌트가 없으면 파일 내 정의/사용 컴포넌트로 폴백.',
      inputSchema: { url: z.string().describe('Figma URL 또는 fileKey') },
    },
    async ({ url }) => {
      try {
        const ref = parseFigmaRef(url)
        const published = await deps.client.request<any>(`/v1/files/${ref.fileKey}/components`)
        const list: any[] = published.meta?.components ?? []

        if (list.length) {
          return ok({
            source: 'published',
            components: list.map((c) => ({
              name: c.name,
              nodeId: c.node_id,
              description: c.description || undefined,
              componentSetName: c.containing_frame?.containingComponentSet?.name,
            })),
            hint: '인스턴스의 componentId는 get_screen 결과에서 확인할 수 있습니다.',
          })
        }

        // 폴백: 파일 응답의 components 맵 (파일에 정의되거나 사용된 컴포넌트)
        const file = await deps.client.request<any>(`/v1/files/${ref.fileKey}`, { depth: 1 })
        const components = Object.entries(file.components ?? {}).map(([nodeId, c]: [string, any]) => ({
          name: c.name,
          nodeId,
          description: c.description || undefined,
        }))
        return ok({
          source: 'file',
          components,
          hint: components.length
            ? 'publish된 컴포넌트가 없어 파일 내 컴포넌트 맵을 반환했습니다.'
            : 'publish된 컴포넌트가 없고 파일 수준에서도 수집되지 않았습니다. 특정 화면의 컴포넌트는 get_screen 결과의 componentId/componentName에서 확인하세요.',
        })
      } catch (e) {
        return fail(e)
      }
    },
  )
}
