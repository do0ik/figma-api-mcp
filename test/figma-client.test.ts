import { afterEach, describe, expect, it, vi } from 'vitest'
import { FigmaClient, FigmaError } from '../src/figma-client.js'

function jsonResponse(status: number, body: unknown, headers: Record<string, string> = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', ...headers },
  })
}

afterEach(() => vi.unstubAllGlobals())

describe('FigmaClient', () => {
  it('X-Figma-Token 헤더와 쿼리 파라미터를 붙여 호출한다', async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse(200, { name: 'ok' }))
    vi.stubGlobal('fetch', fetchMock)

    const client = new FigmaClient({ token: 'figd_test' })
    const res = await client.request<{ name: string }>('/v1/files/KEY/nodes', {
      ids: '1:273',
      depth: undefined,
    })

    expect(res.name).toBe('ok')
    const [calledUrl, calledInit] = fetchMock.mock.calls[0]
    expect(String(calledUrl)).toBe('https://api.figma.com/v1/files/KEY/nodes?ids=1%3A273')
    expect(calledInit.headers['X-Figma-Token']).toBe('figd_test')
  })

  it('토큰 함수는 요청 시점에 평가된다 (지연 로딩)', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse(200, {})))
    const client = new FigmaClient({ token: () => { throw new Error('토큰 없음 안내') } })
    await expect(client.request('/v1/me')).rejects.toThrow('토큰 없음 안내')
  })

  it('429는 Retry-After 후 재시도한다', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse(429, {}, { 'retry-after': '1' }))
      .mockResolvedValueOnce(jsonResponse(200, { ok: true }))
    vi.stubGlobal('fetch', fetchMock)
    const sleep = vi.fn().mockResolvedValue(undefined)

    const client = new FigmaClient({ token: 't', sleep })
    const res = await client.request<{ ok: boolean }>('/v1/me')

    expect(res.ok).toBe(true)
    expect(sleep).toHaveBeenCalledWith(1000)
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('429 Retry-After가 상한(maxRetryAfterMs)을 초과하면 재시도 없이 즉시 FigmaError(429)를 던진다', async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse(429, {}, { 'retry-after': '397641' }))
    vi.stubGlobal('fetch', fetchMock)
    const sleep = vi.fn().mockResolvedValue(undefined)

    const client = new FigmaClient({ token: 't', sleep })
    const err = await client.request('/v1/me').catch((e: unknown) => e)

    expect(err).toBeInstanceOf(FigmaError)
    expect((err as FigmaError).status).toBe(429)
    expect((err as Error).message).toMatch(/한도/)
    expect(sleep).not.toHaveBeenCalled()
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('재시도 초과 시 FigmaError(429)', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse(429, {}, { 'retry-after': '1' })))
    const client = new FigmaClient({ token: 't', maxRetries: 2, sleep: async () => {} })
    await expect(client.request('/v1/me')).rejects.toMatchObject({ status: 429 })
  })

  it('403은 PAT 안내를 포함한 FigmaError', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse(403, { err: 'Invalid token' })))
    const client = new FigmaClient({ token: 'bad' })
    const err = await client.request('/v1/me').catch((e: unknown) => e)
    expect(err).toBeInstanceOf(FigmaError)
    expect((err as Error).message).toMatch(/PAT|토큰/)
  })

  it('path에 호스트 주입 시도가 있으면 fetch 호출 없이 FigmaError(400)을 던진다', async () => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)

    const client = new FigmaClient({ token: 'figd_test' })
    const err = await client.request('@evil.com/v1/me').catch((e: unknown) => e)

    expect(err).toBeInstanceOf(FigmaError)
    expect((err as FigmaError).status).toBe(400)
    expect(fetchMock).not.toHaveBeenCalled()
  })
})
