import { describe, expect, it } from 'vitest'
import { connect, textOf } from './server.test.js'

const FILE_RESPONSE = {
  name: 'AIM Design',
  document: {
    id: '0:0',
    type: 'DOCUMENT',
    children: [
      {
        id: '1:1',
        name: 'App Screens',
        type: 'CANVAS',
        children: [
          { id: '1:273', name: 'Login', type: 'FRAME', absoluteBoundingBox: { x: 0, y: 0, width: 375, height: 812 } },
          { id: '1:500', name: 'Home', type: 'FRAME', absoluteBoundingBox: { x: 400, y: 0, width: 375, height: 812 } },
          { id: '1:900', name: 'scratch-rect', type: 'RECTANGLE' },
        ],
      },
      { id: '2:1', name: 'Archive', type: 'CANVAS', children: [] },
    ],
  },
}

const FILE_RESPONSE_WITH_SECTION = {
  name: 'AIM Design',
  document: {
    id: '0:0',
    type: 'DOCUMENT',
    children: [
      {
        id: '1:1',
        name: 'App Screens',
        type: 'CANVAS',
        children: [
          { id: '1:100', name: 'Splash', type: 'FRAME', absoluteBoundingBox: { x: 0, y: 0, width: 100, height: 200 } },
          { id: '1:200', name: '기획 보드', type: 'SECTION' },
        ],
      },
    ],
  },
}

const SECTION_NODES_RESPONSE = {
  name: 'AIM Design',
  nodes: {
    '1:200': {
      document: {
        id: '1:200',
        name: '기획 보드',
        type: 'SECTION',
        children: [
          { id: '1:201', name: 'HelpCenter', type: 'FRAME', absoluteBoundingBox: { x: 0, y: 0, width: 375, height: 812 } },
          { id: '1:202', name: 'Settings', type: 'FRAME', absoluteBoundingBox: { x: 400, y: 0, width: 375, height: 812 } },
          { id: '1:203', name: 'deco-vector', type: 'VECTOR' },
        ],
      },
    },
  },
}

describe('list_screens', () => {
  it('SECTION 내부 화면을 펼쳐서 나열한다 (직속 프레임 먼저, 섹션 화면 뒤)', async () => {
    const calls: any[] = []
    const client = await connect({
      cwd: '/tmp',
      client: {
        request: async (path: string, params?: any) => {
          calls.push([path, params])
          if (path.endsWith('/nodes')) return SECTION_NODES_RESPONSE as any
          return FILE_RESPONSE_WITH_SECTION as any
        },
        download: async () => new ArrayBuffer(0),
      },
    })

    const result = await client.callTool({
      name: 'list_screens',
      arguments: { url: 'https://www.figma.com/design/FILEKEY123/App' },
    })

    const data = JSON.parse(textOf(result))
    expect(data.pages).toHaveLength(1)
    const screens = data.pages[0].screens
    expect(screens.map((s: any) => s.name)).toEqual(['Splash', 'HelpCenter', 'Settings'])
    expect(screens[0].section).toBeUndefined()
    expect(screens[1]).toMatchObject({ name: 'HelpCenter', nodeId: '1:201', section: '기획 보드' })
    expect(screens[2]).toMatchObject({ name: 'Settings', nodeId: '1:202', section: '기획 보드' })

    const nodesCall = calls.find(([path]) => (path as string).endsWith('/nodes'))
    expect(nodesCall).toBeDefined()
    expect(nodesCall![0]).toBe('/v1/files/FILEKEY123/nodes')
    expect(nodesCall![1]).toEqual({ ids: '1:200', depth: 1 })
  })

  it('페이지별 최상위 프레임 목록을 반환한다 (FRAME 외 노드는 제외)', async () => {
    const calls: any[] = []
    const client = await connect({
      cwd: '/tmp',
      client: {
        request: async (path: string, params?: any) => {
          calls.push([path, params])
          return FILE_RESPONSE as any
        },
        download: async () => new ArrayBuffer(0),
      },
    })

    const result = await client.callTool({
      name: 'list_screens',
      arguments: { url: 'https://www.figma.com/design/FILEKEY123/App' },
    })

    expect(calls[0]).toEqual(['/v1/files/FILEKEY123', { depth: 2 }])
    const data = JSON.parse(textOf(result))
    expect(data.fileName).toBe('AIM Design')
    expect(data.hint).toContain('get_screen')
    expect(data.pages).toHaveLength(2)
    expect(data.pages[0].screens.map((s: any) => s.name)).toEqual(['Login', 'Home'])
    expect(data.pages[0].screens[0]).toMatchObject({ nodeId: '1:273', width: 375, height: 812 })
  })

  it('pageName 필터가 동작한다', async () => {
    const client = await connect({
      cwd: '/tmp',
      client: { request: async () => FILE_RESPONSE as any, download: async () => new ArrayBuffer(0) },
    })
    const result = await client.callTool({
      name: 'list_screens',
      arguments: { url: 'FILEKEY123ABC', pageName: 'Archive' },
    })
    const data = JSON.parse(textOf(result))
    expect(data.pages).toHaveLength(1)
    expect(data.pages[0].name).toBe('Archive')
  })
})
