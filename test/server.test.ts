import { describe, expect, it } from 'vitest'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import { createServer } from '../src/server.js'
import type { Deps } from '../src/tools/deps.js'

/** figma_api_call 명세 검증 테스트용 최소 엔드포인트 목록 (loadEndpoints()의 실제 dist 산출물과 무관) */
const TEST_ENDPOINTS = [
  { method: 'GET', path: '/v1/files/{file_key}/versions', summary: 'Get versions' },
  { method: 'GET', path: '/v1/files/{file_key}', summary: 'Get file' },
]

/** 도구 테스트 공용: 서버-클라이언트를 InMemory로 연결해 Client를 돌려준다 */
export async function connect(deps: Deps): Promise<Client> {
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair()
  await createServer(deps, { endpoints: TEST_ENDPOINTS }).connect(serverTransport)
  const client = new Client({ name: 'test-client', version: '0.0.0' })
  await client.connect(clientTransport)
  return client
}

export function textOf(result: any): string {
  return result.content[0].text as string
}

const NODES_RESPONSE = {
  name: 'AIM Design',
  nodes: {
    '1:273': {
      document: {
        id: '1:273',
        name: 'Login Screen',
        type: 'FRAME',
        absoluteBoundingBox: { x: 0, y: 0, width: 375, height: 812 },
        fills: [{ type: 'SOLID', color: { r: 1, g: 1, b: 1, a: 1 } }],
      },
      components: { '9:99': { name: 'Button/Primary' } },
    },
  },
}

describe('get_screen', () => {
  it('URL을 파싱해 축약된 노드를 반환한다', async () => {
    const calls: string[] = []
    const client = await connect({
      cwd: '/tmp',
      client: {
        request: async (path: string, params?: any) => {
          calls.push(`${path}?ids=${params?.ids}`)
          return NODES_RESPONSE as any
        },
        download: async () => new ArrayBuffer(0),
      },
    })

    const result = await client.callTool({
      name: 'get_screen',
      arguments: { url: 'https://www.figma.com/design/FILEKEY123/App?node-id=1-273' },
    })

    expect(calls).toEqual(['/v1/files/FILEKEY123/nodes?ids=1:273'])
    const data = JSON.parse(textOf(result))
    expect(data.fileName).toBe('AIM Design')
    expect(data.node.name).toBe('Login Screen')
    expect(data.node.fills).toEqual(['#ffffff'])
    expect(data.origin).toEqual({ x: 0, y: 0 })
    expect(data.hint).toContain('get_screenshot')
    expect(data.hint).toContain('figma_api_call')
  })

  it('루트 원점이 (0,0)이 아니면 origin을 반환하고 하위 노드 좌표를 상대좌표로 변환한다', async () => {
    const client = await connect({
      cwd: '/tmp',
      client: {
        request: async () =>
          ({
            name: 'AIM Design',
            nodes: {
              '1:273': {
                document: {
                  id: '1:273',
                  name: 'Login Screen',
                  type: 'FRAME',
                  absoluteBoundingBox: { x: 100, y: 200, width: 375, height: 812 },
                  children: [
                    {
                      id: '1:274',
                      name: 'Title',
                      type: 'TEXT',
                      absoluteBoundingBox: { x: 110, y: 220, width: 335, height: 32 },
                    },
                  ],
                },
                components: {},
              },
            },
          }) as any,
        download: async () => new ArrayBuffer(0),
      },
    })

    const result = await client.callTool({
      name: 'get_screen',
      arguments: { url: 'https://www.figma.com/design/FILEKEY123/App?node-id=1-273' },
    })

    const data = JSON.parse(textOf(result))
    expect(data.origin).toEqual({ x: 100, y: 200 })
    expect(data.node.layout).toEqual({ x: 0, y: 0, width: 375, height: 812 })
    expect(data.node.children[0].layout).toEqual({ x: 10, y: 20, width: 335, height: 32 })
  })

  it('node-id가 없으면 list_screens를 안내하는 에러', async () => {
    const client = await connect({
      cwd: '/tmp',
      client: { request: async () => ({}) as any, download: async () => new ArrayBuffer(0) },
    })
    const result = await client.callTool({
      name: 'get_screen',
      arguments: { url: 'https://www.figma.com/design/FILEKEY123/App' },
    })
    expect(result.isError).toBe(true)
    expect(textOf(result)).toContain('list_screens')
  })
})
