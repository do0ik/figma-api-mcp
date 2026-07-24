import { z } from 'zod'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join, resolve, sep } from 'node:path'
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { parseFigmaRef } from '../url.js'
import { ok, fail } from './helpers.js'
import type { Deps } from './deps.js'

export function registerDownloadAssets(server: McpServer, deps: Deps): void {
  server.registerTool(
    'download_assets',
    {
      title: '에셋 일괄 다운로드',
      description:
        '아이콘·이미지 노드들을 SVG/PNG/JPG로 렌더링해 로컬 디렉터리에 저장한다. 아이콘은 svg, 사진류는 png/jpg 권장.',
      inputSchema: {
        url: z.string().describe('Figma URL 또는 fileKey'),
        nodeIds: z.array(z.string()).optional().describe('노드 ID 목록 (생략 시 URL의 node-id 사용)'),
        format: z.enum(['svg', 'png', 'jpg']).default('svg'),
        scale: z.number().min(0.01).max(4).default(2).describe('png/jpg 배율'),
        outDir: z.string().default('figma-assets').describe('저장 디렉터리 (cwd 기준 상대 경로)'),
      },
    },
    async ({ url, nodeIds, format, scale, outDir }) => {
      try {
        const ref = parseFigmaRef(url)
        const ids = (nodeIds?.length ? nodeIds : ref.nodeId ? [ref.nodeId] : []).map((id) =>
          id.replace(/-/g, ':'),
        )
        if (!ids.length) return fail('nodeIds 또는 URL의 node-id가 필요합니다.')

        const res = await deps.client.request<any>(`/v1/images/${ref.fileKey}`, {
          ids: ids.join(','),
          format,
          scale: format === 'svg' ? undefined : scale,
        })

        const dir = resolve(deps.cwd, outDir)
        const cwdResolved = resolve(deps.cwd)
        if (dir !== cwdResolved && !dir.startsWith(cwdResolved + sep)) {
          return fail(`outDir는 프로젝트 내부 상대 경로여야 합니다: ${outDir}`)
        }
        mkdirSync(dir, { recursive: true })

        const saved: Array<{ nodeId: string; path: string }> = []
        const failed: string[] = []
        for (const id of ids) {
          const imageUrl = res.images?.[id]
          if (!imageUrl) {
            failed.push(id)
            continue
          }
          try {
            const buf = await deps.client.download(imageUrl)
            const file = join(dir, `${id.replace(/[^A-Za-z0-9_-]/g, '-')}.${format}`)
            writeFileSync(file, Buffer.from(buf))
            saved.push({ nodeId: id, path: file })
          } catch (e) {
            failed.push(id)
          }
        }
        return ok({ saved, failed })
      } catch (e) {
        return fail(e)
      }
    },
  )
}
