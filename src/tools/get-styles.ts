import { z } from 'zod'
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { parseFigmaRef } from '../url.js'
import { paints } from '../simplify.js'
import { ok, fail } from './helpers.js'
import type { Deps } from './deps.js'

export function registerGetStyles(server: McpServer, deps: Deps): void {
  server.registerTool(
    'get_styles',
    {
      title: '디자인 토큰(스타일) 추출',
      description:
        '파일에 게시(publish)된 색상/텍스트/이펙트 스타일을 디자인 토큰 형태로 추출한다. 화면 구현 전에 한 번 호출해 하드코딩 대신 공통 토큰을 참조할 것. (Variables API는 Enterprise 전용이라 Styles 기반)',
      inputSchema: { url: z.string().describe('Figma URL 또는 fileKey') },
    },
    async ({ url }) => {
      try {
        const ref = parseFigmaRef(url)
        const meta = await deps.client.request<any>(`/v1/files/${ref.fileKey}/styles`)
        const styles: any[] = meta.meta?.styles ?? []

        const colors: Record<string, string | string[]> = {}
        const typography: Record<string, unknown> = {}
        const effects: Record<string, string[]> = {}

        if (styles.length) {
          const ids = styles.map((s) => s.node_id).join(',')
          const nodes = await deps.client.request<any>(`/v1/files/${ref.fileKey}/nodes`, { ids })
          for (const s of styles) {
            const doc = nodes.nodes?.[s.node_id]?.document
            if (!doc) continue
            if (s.style_type === 'FILL') {
              const fills = paints(doc.fills)
              if (fills?.length) colors[s.name] = fills.length === 1 ? fills[0] : fills
            } else if (s.style_type === 'TEXT') {
              const st = doc.style ?? {}
              typography[s.name] = {
                fontFamily: st.fontFamily,
                fontSize: st.fontSize,
                fontWeight: st.fontWeight,
                lineHeight: st.lineHeightPx,
                letterSpacing: st.letterSpacing || undefined,
              }
            } else if (s.style_type === 'EFFECT') {
              effects[s.name] = (doc.effects ?? []).map((e: any) => String(e.type).toLowerCase())
            }
          }
        }

        return ok({
          colors,
          typography,
          effects,
          hint: styles.length
            ? '토큰 파일(예: tokens.css, tailwind config)로 저장해 화면 구현 시 참조하세요.'
            : '이 파일에는 publish된 스타일이 없습니다. 디자이너에게 스타일 게시를 요청하거나, get_screen 결과의 색상값을 직접 사용하세요.',
        })
      } catch (e) {
        return fail(e)
      }
    },
  )
}
