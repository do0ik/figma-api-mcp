#!/usr/bin/env node
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'
import { loadPat } from './config.js'
import { FigmaClient } from './figma-client.js'
import { createServer } from './server.js'

async function main(): Promise<void> {
  // 토큰은 지연 로딩: 서버는 항상 뜨고, 토큰 문제는 도구 호출 시 안내 에러로 전달된다.
  const client = new FigmaClient({ token: () => loadPat() })
  const server = createServer({ client, cwd: process.cwd() })
  await server.connect(new StdioServerTransport())
  console.error('[figma-api-mcp] MCP 서버 시작됨 (stdio)')
}

main().catch((e) => {
  console.error('[figma-api-mcp] 시작 실패:', e)
  process.exit(1)
})
