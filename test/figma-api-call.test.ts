import { describe, expect, it } from 'vitest'
import { connect, textOf } from './server.test.js'

describe('figma_api_call', () => {
  it('명세에 있는 경로는 호출하고 결과를 반환한다', async () => {
    const client = await connect({
      cwd: '/tmp',
      client: {
        request: async (path: string, params?: any, init?: any) => {
          expect(path).toBe('/v1/files/ABC123/versions')
          expect(init?.method).toBe('GET')
          return { versions: [{ id: 'v1' }] } as any
        },
        download: async () => new ArrayBuffer(0),
      },
    })

    const result = await client.callTool({
      name: 'figma_api_call',
      arguments: { method: 'GET', path: '/v1/files/ABC123/versions' },
    })
    const data = JSON.parse(textOf(result))
    expect(data.truncated).toBe(false)
    expect(data.data.versions).toHaveLength(1)
  })

  it('명세에 없는 경로는 후보 경로와 함께 거부한다', async () => {
    const client = await connect({
      cwd: '/tmp',
      client: { request: async () => ({}) as any, download: async () => new ArrayBuffer(0) },
    })
    const result = await client.callTool({
      name: 'figma_api_call',
      arguments: { method: 'GET', path: '/v1/no-such-endpoint' },
    })
    expect(result.isError).toBe(true)
    expect(textOf(result)).toContain('명세에 없는')
  })

  it('60,000자 초과 응답은 절삭한다', async () => {
    const bigResponse = { big: 'x'.repeat(100_000) }
    // note의 길이는 실제 전송 형태(ok()의 pretty-print, null, 2)로 측정된 값과 일치해야 한다
    const originalLength = JSON.stringify(bigResponse, null, 2).length

    const client = await connect({
      cwd: '/tmp',
      client: {
        request: async () => bigResponse as any,
        download: async () => new ArrayBuffer(0),
      },
    })
    const result = await client.callTool({
      name: 'figma_api_call',
      arguments: { method: 'GET', path: '/v1/files/ABC123/versions' },
    })
    const text = textOf(result)
    expect(text.length).toBeLessThan(70_000)
    expect(text).toContain('truncated')

    const data = JSON.parse(text)
    expect(data.truncated).toBe(true)
    expect(data.note).toContain(String(originalLength))
  })

  it('형식이 잘못된 path(호스트 주입 시도)는 endpoints 검증 이전에 거부한다', async () => {
    const client = await connect({
      cwd: '/tmp',
      client: {
        request: async () => {
          throw new Error('request()가 호출되면 안 된다')
        },
        download: async () => new ArrayBuffer(0),
      },
    })

    const result = await client.callTool({
      name: 'figma_api_call',
      arguments: { method: 'GET', path: '@evil.com/v1/me' },
    })

    expect(result.isError).toBe(true)
    expect(textOf(result)).toContain('형태')
  })
})
