import { z } from 'zod'
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { parseFigmaRef } from '../url.js'
import { ok, fail } from './helpers.js'
import type { Deps } from './deps.js'

const SCREEN_TYPES = new Set(['FRAME', 'COMPONENT', 'COMPONENT_SET', 'SECTION'])

export function registerListScreens(server: McpServer, deps: Deps): void {
  server.registerTool(
    'list_screens',
    {
      title: '화면 목록 조회',
      description:
        '파일의 페이지별 최상위 프레임(화면) 목록을 name + node-id로 반환한다. 화면 레지스트리(figma-screens.yaml) 생성이나 "어떤 화면이 있지?" 탐색에 사용.',
      inputSchema: {
        url: z.string().describe('Figma URL 또는 fileKey'),
        pageName: z.string().optional().describe('특정 페이지만 조회'),
      },
    },
    async ({ url, pageName }) => {
      try {
        const ref = parseFigmaRef(url)
        const res = await deps.client.request<any>(`/v1/files/${ref.fileKey}`, { depth: 2 })
        const pages = (res.document?.children ?? [])
          .filter((p: any) => !pageName || p.name === pageName)
          .map((p: any) => ({
            name: p.name,
            id: p.id,
            screens: (p.children ?? [])
              .filter((c: any) => SCREEN_TYPES.has(c.type))
              .map((f: any) => ({
                name: f.name,
                nodeId: f.id,
                width: f.absoluteBoundingBox?.width,
                height: f.absoluteBoundingBox?.height,
              })),
          }))
        return ok({
          fileName: res.name,
          pages,
          hint: '특정 화면 구현 시 get_screen(nodeId)과 get_screenshot(nodeId)을 사용하세요.',
        })
      } catch (e) {
        return fail(e)
      }
    },
  )
}
