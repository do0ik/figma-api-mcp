import type { FigmaClient } from '../figma-client.js'

export type FigmaApi = Pick<FigmaClient, 'request' | 'download'>

export interface Deps {
  client: FigmaApi
  cwd: string
}
