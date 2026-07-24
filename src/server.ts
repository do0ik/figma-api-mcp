import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import type { Deps } from './tools/deps.js'
import { registerGetScreen } from './tools/get-screen.js'

export function createServer(deps: Deps): McpServer {
  const server = new McpServer({ name: 'figma-api-mcp', version: '0.1.0' })
  registerGetScreen(server, deps)
  return server
}
