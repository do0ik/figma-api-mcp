import { afterEach, describe, expect, it } from 'vitest'
import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { connect, textOf } from './server.test.js'

let dir: string
afterEach(() => {
  if (dir) rmSync(dir, { recursive: true, force: true })
})

describe('download_assets', () => {
  it('여러 노드를 SVG로 다운로드하고 실패 노드를 보고한다', async () => {
    dir = mkdtempSync(join(tmpdir(), 'figma-mcp-assets-'))
    const client = await connect({
      cwd: dir,
      client: {
        request: async (path: string, params?: any) => {
          expect(path).toBe('/v1/images/FILEKEY123')
          expect(params).toMatchObject({ ids: '3:1,3:2', format: 'svg' })
          // SVG should NOT include scale param
          expect(params.scale).toBeUndefined()
          return {
            err: null,
            images: { '3:1': 'https://s3.example.com/icon1.svg', '3:2': null },
          } as any
        },
        download: async () => new TextEncoder().encode('<svg/>').buffer as ArrayBuffer,
      },
    })

    const result = await client.callTool({
      name: 'download_assets',
      arguments: { url: 'FILEKEY123', nodeIds: ['3-1', '3:2'], format: 'svg' },
    })

    const data = JSON.parse(textOf(result))
    expect(data.saved).toEqual([{ nodeId: '3:1', path: join(dir, 'figma-assets', '3-1.svg') }])
    expect(existsSync(data.saved[0].path)).toBe(true)
    expect(data.failed).toEqual(['3:2'])
  })

  it('PNG 형식으로 다운로드할 때 scale 파라미터를 전달하고 .png 확장자를 사용한다', async () => {
    dir = mkdtempSync(join(tmpdir(), 'figma-mcp-assets-'))
    const client = await connect({
      cwd: dir,
      client: {
        request: async (path: string, params?: any) => {
          expect(path).toBe('/v1/images/FILEKEY456')
          expect(params).toMatchObject({ ids: '5:10', format: 'png' })
          // PNG should include scale param
          expect(params.scale).toBe(3)
          return {
            err: null,
            images: { '5:10': 'https://s3.example.com/icon1.png' },
          } as any
        },
        download: async () => new TextEncoder().encode('png-data').buffer as ArrayBuffer,
      },
    })

    const result = await client.callTool({
      name: 'download_assets',
      arguments: { url: 'FILEKEY456', nodeIds: ['5:10'], format: 'png', scale: 3 },
    })

    const data = JSON.parse(textOf(result))
    expect(data.saved).toHaveLength(1)
    expect(data.saved[0]).toMatchObject({ nodeId: '5:10' })
    expect(data.saved[0].path).toMatch(/\.png$/)
    expect(existsSync(data.saved[0].path)).toBe(true)
    expect(data.failed).toEqual([])
  })

  it('outDir이 프로젝트 외부 경로면 에러를 반환한다', async () => {
    dir = mkdtempSync(join(tmpdir(), 'figma-mcp-assets-'))
    const client = await connect({
      cwd: dir,
      client: {
        request: async () => ({
          err: null,
          images: { '1:1': 'https://s3.example.com/img.svg' },
        } as any),
        download: async () => new TextEncoder().encode('<svg/>').buffer as ArrayBuffer,
      },
    })

    const result = await client.callTool({
      name: 'download_assets',
      arguments: { url: 'FILEKEY789', nodeIds: ['1:1'], outDir: '../evil', format: 'svg' },
    })

    expect(result.isError).toBe(true)
    expect(textOf(result)).toContain('내부')
  })

  it('노드 중 download 실패 시 해당 노드만 failed에 추가하고 계속 진행한다', async () => {
    dir = mkdtempSync(join(tmpdir(), 'figma-mcp-assets-'))
    const client = await connect({
      cwd: dir,
      client: {
        request: async () => ({
          err: null,
          images: {
            '2:1': 'https://s3.example.com/icon1.svg',
            '2:2': 'https://s3.example.com/icon2.svg',
          },
        } as any),
        download: async (url: string) => {
          if (url.includes('icon2')) {
            throw new Error('Download failed')
          }
          return new TextEncoder().encode('<svg/>').buffer as ArrayBuffer
        },
      },
    })

    const result = await client.callTool({
      name: 'download_assets',
      arguments: { url: 'FILEKEY999', nodeIds: ['2:1', '2:2'], format: 'svg' },
    })

    const data = JSON.parse(textOf(result))
    expect(data.saved).toHaveLength(1)
    expect(data.saved[0]).toMatchObject({ nodeId: '2:1' })
    expect(data.failed).toEqual(['2:2'])
  })
})
