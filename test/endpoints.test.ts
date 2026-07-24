import { describe, expect, it } from 'vitest'
import { matchEndpoint, type Endpoint } from '../src/spec/endpoints.js'

const ENDPOINTS: Endpoint[] = [
  { method: 'GET', path: '/v1/files/{file_key}', summary: 'Get file' },
  { method: 'GET', path: '/v1/files/{file_key}/nodes', summary: 'Get file nodes' },
  { method: 'POST', path: '/v1/files/{file_key}/comments', summary: 'Post comment' },
]

describe('matchEndpoint', () => {
  it('경로 파라미터를 템플릿에 매칭한다', () => {
    expect(matchEndpoint(ENDPOINTS, 'GET', '/v1/files/ABC123/nodes')?.summary).toBe('Get file nodes')
    expect(matchEndpoint(ENDPOINTS, 'GET', '/v1/files/ABC123')?.summary).toBe('Get file')
  })

  it('쿼리스트링은 무시하고 매칭한다', () => {
    expect(matchEndpoint(ENDPOINTS, 'GET', '/v1/files/ABC123/nodes?ids=1:2')).toBeDefined()
  })

  it('메서드가 다르면 매칭하지 않는다', () => {
    expect(matchEndpoint(ENDPOINTS, 'DELETE', '/v1/files/ABC123/comments')).toBeUndefined()
  })

  it('없는 경로는 undefined', () => {
    expect(matchEndpoint(ENDPOINTS, 'GET', '/v1/unknown')).toBeUndefined()
  })
})
