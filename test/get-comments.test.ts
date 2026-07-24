import { describe, expect, it } from 'vitest'
import { connect, textOf } from './server.test.js'

const COMMENTS = {
  comments: [
    { id: 'c1', parent_id: '', message: '버튼 색 변경해주세요', user: { handle: 'designer-kim' }, created_at: '2026-07-01T00:00:00Z', resolved_at: null, client_meta: { node_id: '1:276', node_offset: { x: 0, y: 0 } } },
    { id: 'c2', parent_id: 'c1', message: '반영했습니다', user: { handle: 'dev-lee' }, created_at: '2026-07-02T00:00:00Z', resolved_at: null },
    { id: 'c3', parent_id: '', message: '해결된 코멘트', user: { handle: 'designer-kim' }, created_at: '2026-06-01T00:00:00Z', resolved_at: '2026-06-02T00:00:00Z' },
  ],
}

describe('get_comments', () => {
  it('스레드 구조로 반환하고 기본값으로 resolved를 제외한다', async () => {
    const client = await connect({
      cwd: '/tmp',
      client: { request: async () => COMMENTS as any, download: async () => new ArrayBuffer(0) },
    })

    const result = await client.callTool({ name: 'get_comments', arguments: { url: 'FILEKEY123ABC' } })
    const data = JSON.parse(textOf(result))

    expect(data.comments).toHaveLength(1)
    expect(data.comments[0]).toMatchObject({
      id: 'c1',
      author: 'designer-kim',
      text: '버튼 색 변경해주세요',
      nodeId: '1:276',
      resolved: false,
    })
    expect(data.comments[0].replies).toEqual([{ author: 'dev-lee', text: '반영했습니다' }])
    expect(data.comments[0].createdAt).toBe('2026-07-01T00:00:00Z')
    expect(data.comments[0].replies[0]).toHaveProperty('author')
    expect(data.comments[0].replies[0]).toHaveProperty('text')
  })

  it('includeResolved=true면 해결된 코멘트도 포함한다', async () => {
    const client = await connect({
      cwd: '/tmp',
      client: { request: async () => COMMENTS as any, download: async () => new ArrayBuffer(0) },
    })
    const result = await client.callTool({
      name: 'get_comments',
      arguments: { url: 'FILEKEY123ABC', includeResolved: true },
    })
    const data = JSON.parse(textOf(result))
    expect(data.comments).toHaveLength(2)
    expect(data.comments[1]).toMatchObject({
      id: 'c3',
      author: 'designer-kim',
      resolved: true,
    })
    expect(data.comments[1].replies).toEqual([])
    expect(data.comments[1].nodeId).toBeUndefined()
  })
})
