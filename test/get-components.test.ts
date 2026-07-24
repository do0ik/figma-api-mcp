import { describe, expect, it } from 'vitest'
import { connect, textOf } from './server.test.js'

describe('get_components', () => {
  it('published 컴포넌트를 반환한다', async () => {
    const client = await connect({
      cwd: '/tmp',
      client: {
        request: async (path: string) => {
          if (path === '/v1/files/FILEKEY123ABC/components') {
            return {
              meta: {
                components: [
                  { key: 'ck1', node_id: '9:99', name: 'Button/Primary', description: '주 버튼', containing_frame: { containingComponentSet: { name: 'Button' } } },
                ],
              },
            } as any
          }
          throw new Error(`unexpected: ${path}`)
        },
        download: async () => new ArrayBuffer(0),
      },
    })

    const result = await client.callTool({ name: 'get_components', arguments: { url: 'FILEKEY123ABC' } })
    const data = JSON.parse(textOf(result))
    expect(data.source).toBe('published')
    expect(data.components[0]).toMatchObject({ name: 'Button/Primary', nodeId: '9:99' })
    expect(data.components[0].description).toBe('주 버튼')
    expect(data.components[0].componentSetName).toBe('Button')
    expect(data.hint).toContain('get_screen')
  })

  it('published가 없으면 파일 components 맵으로 폴백한다', async () => {
    const client = await connect({
      cwd: '/tmp',
      client: {
        request: async (path: string) => {
          if (path === '/v1/files/FILEKEY123ABC/components') return { meta: { components: [] } } as any
          if (path === '/v1/files/FILEKEY123ABC') {
            return {
              name: 'F',
              document: { children: [] },
              components: { '9:99': { name: 'Button/Primary', description: '' } },
            } as any
          }
          throw new Error(`unexpected: ${path}`)
        },
        download: async () => new ArrayBuffer(0),
      },
    })

    const result = await client.callTool({ name: 'get_components', arguments: { url: 'FILEKEY123ABC' } })
    const data = JSON.parse(textOf(result))
    expect(data.source).toBe('file')
    expect(data.components[0]).toMatchObject({ name: 'Button/Primary', nodeId: '9:99' })
    expect(data.components[0].description).toBeUndefined()
    expect(data.hint).toContain('파일 내 컴포넌트')
  })

  it('published도 파일 components 맵도 비어있으면 get_screen 안내 hint를 반환한다', async () => {
    const client = await connect({
      cwd: '/tmp',
      client: {
        request: async (path: string) => {
          if (path === '/v1/files/FILEKEY123ABC/components') return { meta: { components: [] } } as any
          if (path === '/v1/files/FILEKEY123ABC') {
            return { name: 'F', document: { children: [] }, components: {} } as any
          }
          throw new Error(`unexpected: ${path}`)
        },
        download: async () => new ArrayBuffer(0),
      },
    })

    const result = await client.callTool({ name: 'get_components', arguments: { url: 'FILEKEY123ABC' } })
    const data = JSON.parse(textOf(result))
    expect(data.source).toBe('file')
    expect(data.components).toEqual([])
    expect(data.hint).toContain('get_screen')
  })
})
