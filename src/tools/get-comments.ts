import { z } from 'zod'
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { parseFigmaRef } from '../url.js'
import { ok, fail } from './helpers.js'
import type { Deps } from './deps.js'

export function registerGetComments(server: McpServer, deps: Deps): void {
  server.registerTool(
    'get_comments',
    {
      title: '디자이너 코멘트 조회',
      description:
        '파일의 코멘트를 스레드 구조로 반환한다. 시안에 남긴 주석·지시사항을 구현에 반영할 때 사용. nodeId가 있으면 해당 노드에 달린 코멘트다.',
      inputSchema: {
        url: z.string().describe('Figma URL 또는 fileKey'),
        includeResolved: z.boolean().default(false).describe('해결된 코멘트 포함 여부'),
      },
    },
    async ({ url, includeResolved }) => {
      try {
        const ref = parseFigmaRef(url)
        const res = await deps.client.request<any>(`/v1/files/${ref.fileKey}/comments`)
        const all: any[] = res.comments ?? []

        const replies = new Map<string, any[]>()
        for (const c of all) {
          if (c.parent_id) {
            const list = replies.get(c.parent_id) ?? []
            list.push(c)
            replies.set(c.parent_id, list)
          }
        }

        const comments = all
          .filter((c) => !c.parent_id)
          .filter((c) => includeResolved || !c.resolved_at)
          .map((c) => ({
            id: c.id,
            author: c.user?.handle,
            text: c.message,
            createdAt: c.created_at,
            resolved: Boolean(c.resolved_at),
            nodeId: c.client_meta?.node_id ?? undefined,
            replies: (replies.get(c.id) ?? []).map((r) => ({
              author: r.user?.handle,
              text: r.message,
            })),
          }))

        return ok({ comments })
      } catch (e) {
        return fail(e)
      }
    },
  )
}
