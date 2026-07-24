import { afterEach, describe, expect, it } from 'vitest'
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { connect, textOf } from './server.test.js'

let dir: string
afterEach(() => {
  if (dir) rmSync(dir, { recursive: true, force: true })
})

describe('get_screenshot', () => {
  it('이미지를 렌더링해 로컬에 저장하고 경로를 반환한다', async () => {
    dir = mkdtempSync(join(tmpdir(), 'figma-mcp-shot-'))
    const client = await connect({
      cwd: dir,
      client: {
        request: async (path: string, params?: any) => {
          expect(path).toBe('/v1/images/FILEKEY123')
          expect(params).toMatchObject({ ids: '1:273', format: 'png', scale: 2 })
          return { err: null, images: { '1:273': 'https://s3.example.com/img.png' } } as any
        },
        download: async (url: string) => {
          expect(url).toBe('https://s3.example.com/img.png')
          return new TextEncoder().encode('PNGDATA').buffer as ArrayBuffer
        },
      },
    })

    const result = await client.callTool({
      name: 'get_screenshot',
      arguments: { url: 'https://www.figma.com/design/FILEKEY123/App?node-id=1-273' },
    })

    const data = JSON.parse(textOf(result))
    expect(data.format).toBe('png')
    expect(data.scale).toBe(2)
    expect(data.path).toBe(join(dir, '.figma-mcp', 'screenshots', 'FILEKEY123_1-273.png'))
    expect(existsSync(data.path)).toBe(true)
    expect(readFileSync(data.path, 'utf8')).toBe('PNGDATA')
  })

  it('렌더링 실패(images에 null) 시 에러', async () => {
    dir = mkdtempSync(join(tmpdir(), 'figma-mcp-shot-'))
    const client = await connect({
      cwd: dir,
      client: {
        request: async () => ({ err: null, images: { '1:273': null } }) as any,
        download: async () => new ArrayBuffer(0),
      },
    })
    const result = await client.callTool({
      name: 'get_screenshot',
      arguments: { url: 'FILEKEY123ABC', nodeId: '1:273' },
    })
    expect(result.isError).toBe(true)
  })
})
