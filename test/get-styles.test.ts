import { describe, expect, it } from 'vitest'
import { connect, textOf } from './server.test.js'

const STYLES_META = {
  meta: {
    styles: [
      { key: 'k1', node_id: '10:1', style_type: 'FILL', name: 'Primary/500' },
      { key: 'k2', node_id: '10:2', style_type: 'TEXT', name: 'Heading/H1' },
      { key: 'k3', node_id: '10:3', style_type: 'EFFECT', name: 'Shadow/Card' },
      { key: 'k4', node_id: '10:4', style_type: 'FILL', name: 'Gradient/Multi' },
    ],
  },
}

const STYLE_NODES = {
  name: 'AIM Design',
  nodes: {
    '10:1': { document: { id: '10:1', name: 'Primary/500', type: 'RECTANGLE', fills: [{ type: 'SOLID', color: { r: 0.2, g: 0.4, b: 1, a: 1 } }] } },
    '10:2': { document: { id: '10:2', name: 'Heading/H1', type: 'TEXT', characters: 'Ag', style: { fontFamily: 'Pretendard', fontSize: 24, fontWeight: 700, lineHeightPx: 32 } } },
    '10:3': { document: { id: '10:3', name: 'Shadow/Card', type: 'RECTANGLE', effects: [{ type: 'DROP_SHADOW', visible: true }] } },
    '10:4': { document: { id: '10:4', name: 'Gradient/Multi', type: 'RECTANGLE', fills: [{ type: 'SOLID', color: { r: 0.2, g: 0.4, b: 1, a: 1 } }, { type: 'SOLID', color: { r: 0.8, g: 0.2, b: 0.4, a: 1 } }] } },
  },
}

describe('get_styles', () => {
  it('published 스타일을 디자인 토큰 형태로 반환한다', async () => {
    const client = await connect({
      cwd: '/tmp',
      client: {
        request: async (path: string) => {
          if (path === '/v1/files/FILEKEY123ABC/styles') return STYLES_META as any
          if (path === '/v1/files/FILEKEY123ABC/nodes') return STYLE_NODES as any
          throw new Error(`unexpected path: ${path}`)
        },
        download: async () => new ArrayBuffer(0),
      },
    })

    const result = await client.callTool({ name: 'get_styles', arguments: { url: 'FILEKEY123ABC' } })
    const data = JSON.parse(textOf(result))
    expect(data.colors['Primary/500']).toBe('#3366ff')
    expect(data.colors['Gradient/Multi']).toEqual(['#3366ff', '#cc3366'])
    expect(data.typography['Heading/H1']).toMatchObject({ fontFamily: 'Pretendard', fontSize: 24 })
    expect(data.effects['Shadow/Card']).toEqual(['drop_shadow'])
    expect(data.hint).toContain('토큰')
  })

  it('published 스타일이 없으면 빈 결과와 안내를 반환한다', async () => {
    const client = await connect({
      cwd: '/tmp',
      client: {
        request: async () => ({ meta: { styles: [] } }) as any,
        download: async () => new ArrayBuffer(0),
      },
    })
    const result = await client.callTool({ name: 'get_styles', arguments: { url: 'FILEKEY123ABC' } })
    const data = JSON.parse(textOf(result))
    expect(data.colors).toEqual({})
    expect(data.typography).toEqual({})
    expect(data.effects).toEqual({})
    expect(data.hint).toContain('publish')
  })
})
