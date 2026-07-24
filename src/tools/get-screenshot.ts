import { z } from 'zod'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { parseFigmaRef } from '../url.js'
import { ok, fail } from './helpers.js'
import type { Deps } from './deps.js'

export function registerGetScreenshot(server: McpServer, deps: Deps): void {
  server.registerTool(
    'get_screenshot',
    {
      title: '화면 스크린샷 렌더링',
      description:
        '노드를 PNG/SVG로 렌더링해 로컬(.figma-mcp/screenshots/)에 저장하고 파일 경로를 반환한다. 반환된 경로를 Read 도구로 열어 시안을 눈으로 확인할 것.',
      inputSchema: {
        url: z.string().describe('Figma URL 또는 fileKey'),
        nodeId: z.string().optional(),
        format: z.enum(['png', 'svg']).default('png'),
        scale: z.number().min(0.01).max(4).default(2).describe('png 배율 (기본 2x)'),
      },
    },
    async ({ url, nodeId, format, scale }) => {
      try {
        const ref = parseFigmaRef(url)
        const id = (nodeId ?? ref.nodeId)?.replace(/-/g, ':')
        if (!id) return fail('node-id가 없습니다. URL에 node-id를 포함하거나 nodeId 인자를 지정하세요.')

        const res = await deps.client.request<any>(`/v1/images/${ref.fileKey}`, {
          ids: id,
          format,
          scale,
        })
        const imageUrl = res.images?.[id]
        if (!imageUrl) {
          return fail(`노드 ${id} 렌더링에 실패했습니다. (err: ${res.err ?? '알 수 없음'})`)
        }

        const buf = await deps.client.download(imageUrl)
        const outDir = join(deps.cwd, '.figma-mcp', 'screenshots')
        mkdirSync(outDir, { recursive: true })
        const file = join(outDir, `${ref.fileKey}_${id.replace(/[^A-Za-z0-9_-]/g, '-')}.${format}`)
        writeFileSync(file, Buffer.from(buf))
        return ok({ path: file, format, scale })
      } catch (e) {
        return fail(e)
      }
    },
  )
}
