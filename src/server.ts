import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import type { Deps } from './tools/deps.js'
import { loadEndpoints, type Endpoint } from './spec/endpoints.js'
import { registerGetScreen } from './tools/get-screen.js'
import { registerListScreens } from './tools/list-screens.js'
import { registerGetScreenshot } from './tools/get-screenshot.js'
import { registerGetStyles } from './tools/get-styles.js'
import { registerGetComponents } from './tools/get-components.js'
import { registerDownloadAssets } from './tools/download-assets.js'
import { registerGetComments } from './tools/get-comments.js'
import { registerFigmaApiCall } from './tools/figma-api-call.js'

export function createServer(deps: Deps, options?: { endpoints?: Endpoint[] }): McpServer {
  const server = new McpServer({ name: 'figma-api-mcp', version: '0.1.0' })
  registerGetScreen(server, deps)
  registerListScreens(server, deps)
  registerGetScreenshot(server, deps)
  registerGetStyles(server, deps)
  registerGetComponents(server, deps)
  registerDownloadAssets(server, deps)
  registerGetComments(server, deps)
  registerFigmaApiCall(server, deps, options?.endpoints ?? loadEndpoints())
  return server
}
