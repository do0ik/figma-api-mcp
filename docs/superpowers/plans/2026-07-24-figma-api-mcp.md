# Figma API MCP 서버 구현 계획

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Figma 공식 OpenAPI 명세 기반으로 REST API를 직접 호출하는 자체 MCP 서버(stdio)를 만들어, 에이전트가 시안(화면) 단위로 프론트엔드를 구현할 수 있게 한다.

**Architecture:** TypeScript stdio MCP 서버. 얇은 REST 클라이언트(인증·재시도) 위에 8개 도구(핵심 7 + 범용 1)를 올린다. 핵심 가치는 Figma의 거대한 노드 JSON을 에이전트 컨텍스트에 맞게 축약하는 `simplify` 계층. 명세 추적은 `@figma/rest-api-spec` 의존성 + Dependabot + CI 타입체크로 자동화한다.

**Tech Stack:** Node 20+, TypeScript(strict), `@modelcontextprotocol/sdk`, `@figma/rest-api-spec`, zod, yaml, vitest

## Global Constraints

- Node `>=20` (내장 `fetch` 사용, 추가 HTTP 라이브러리 금지)
- **stdout에 로그 출력 절대 금지** — stdio MCP 프로토콜이 stdout을 사용하므로 모든 로그는 `console.error`(stderr)로만. (같은 이유로 dotenv 패키지를 쓰지 않고 `.env.mcp.local` 파서를 직접 구현한다)
- PAT는 환경변수 `FIGMA_PAT` 우선, 없으면 실행 위치의 `.env.mcp.local`에서 읽는다. 토큰·`.env.mcp.local`은 절대 커밋 금지
- 파일 전체 조회(`GET /v1/files/:key`)는 `list_screens`(depth=2), `get_styles`/`get_components` 폴백 외에는 금지 — 항상 노드 단위 + depth 제한
- 모든 도구는 Figma URL을 그대로 받아 fileKey/node-id를 자동 파싱한다 (`1-273` → `1:273`)
- 도구 응답은 JSON 문자열(`JSON.stringify(data, null, 2)`) 하나의 text content
- 문서·에러 메시지는 한국어, 코드 식별자는 영어
- 커밋 메시지 끝에 항상: `Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>`
- 작업 디렉터리: `/Volumes/DYIexs/Projects/8around/figma-api-mcp` (모든 경로는 이 루트 기준 상대 경로)

---

### Task 1: 프로젝트 스캐폴딩

**Files:**
- Create: `package.json`, `tsconfig.json`, `.gitignore`, `.env.mcp.local.example`, `test/smoke.test.ts`

**Interfaces:**
- Consumes: 없음
- Produces: `npm test`(vitest), `npm run build`(tsc + 명세 추출 — 추출 스크립트는 Task 13에서 추가되므로 그 전까지는 tsc만), ESM(`"type": "module"`) 프로젝트 기반

- [ ] **Step 1: package.json 작성**

```json
{
  "name": "figma-api-mcp",
  "version": "0.1.0",
  "description": "Figma 공식 REST API 명세 기반 MCP 서버",
  "type": "module",
  "bin": { "figma-api-mcp": "dist/index.js" },
  "files": ["dist"],
  "engines": { "node": ">=20" },
  "scripts": {
    "build": "tsc -p tsconfig.json",
    "test": "vitest run",
    "typecheck": "tsc --noEmit -p tsconfig.json",
    "prepare": "npm run build"
  },
  "license": "UNLICENSED"
}
```

(`prepare` 스크립트 덕분에 `npx github:do0ik/figma-api-mcp` 설치 시 자동 빌드된다)

- [ ] **Step 2: 의존성 설치**

Run: `npm install @modelcontextprotocol/sdk @figma/rest-api-spec zod@^3 yaml && npm install -D typescript vitest @types/node`
Expected: `package.json`에 dependencies/devDependencies 추가, `package-lock.json` 생성

- [ ] **Step 3: tsconfig.json 작성**

```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "NodeNext",
    "moduleResolution": "NodeNext",
    "outDir": "dist",
    "rootDir": "src",
    "strict": true,
    "skipLibCheck": true,
    "resolveJsonModule": true,
    "sourceMap": false
  },
  "include": ["src"]
}
```

- [ ] **Step 4: .gitignore 및 .env.mcp.local.example 작성**

`.gitignore`:
```
node_modules/
dist/
.env.mcp.local
.figma-mcp/
figma-assets/
```

`.env.mcp.local.example`:
```
# Figma Personal Access Token
# 발급: Figma > 프로필 > Settings > Security > Personal access tokens
# 필요 스코프: File content (read-only), Comments (read), 필요 시 Library content (read)
# 이 파일을 .env.mcp.local 로 복사한 뒤 본인 토큰을 입력하세요. (.env.mcp.local은 gitignore 대상)
FIGMA_PAT=figd_xxxxxxxxxxxxxxxxxxxxxxxx
```

- [ ] **Step 5: 스모크 테스트 작성 및 실행**

`test/smoke.test.ts`:
```ts
import { describe, it, expect } from 'vitest'

describe('smoke', () => {
  it('vitest가 동작한다', () => {
    expect(1 + 1).toBe(2)
  })
})
```

Run: `npx vitest run`
Expected: 1 passed

- [ ] **Step 6: 커밋**

```bash
git add -A
git commit -m "chore: TypeScript/vitest 프로젝트 스캐폴딩

Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>"
```

---

### Task 2: Figma URL 파싱 (`src/url.ts`)

**Files:**
- Create: `src/url.ts`
- Test: `test/url.test.ts`

**Interfaces:**
- Consumes: 없음
- Produces: `interface FigmaRef { fileKey: string; nodeId?: string }`, `function parseFigmaRef(input: string): FigmaRef` (URL 또는 raw fileKey 입력, node-id의 `-`를 `:`로 변환, 실패 시 `Error` throw)

- [ ] **Step 1: 실패하는 테스트 작성**

`test/url.test.ts`:
```ts
import { describe, it, expect } from 'vitest'
import { parseFigmaRef } from '../src/url.js'

describe('parseFigmaRef', () => {
  it('design URL에서 fileKey와 node-id를 추출한다', () => {
    const ref = parseFigmaRef(
      'https://www.figma.com/design/7uojx6Z3tpeCvuUWl1CAvg/%EC%A0%9C%EB%AA%A9-%EC%97%86%EC%9D%8C?node-id=1-273&t=A2JDzAGO8DOWqJAf-4',
    )
    expect(ref).toEqual({ fileKey: '7uojx6Z3tpeCvuUWl1CAvg', nodeId: '1:273' })
  })

  it('레거시 /file/ URL도 지원한다', () => {
    const ref = parseFigmaRef('https://www.figma.com/file/abcDEF123/My-App?node-id=12-34')
    expect(ref).toEqual({ fileKey: 'abcDEF123', nodeId: '12:34' })
  })

  it('proto URL도 지원한다', () => {
    const ref = parseFigmaRef('https://www.figma.com/proto/abcDEF123/App?node-id=5-6')
    expect(ref.fileKey).toBe('abcDEF123')
  })

  it('node-id가 없으면 nodeId는 undefined', () => {
    expect(parseFigmaRef('https://www.figma.com/design/abcDEF123/App')).toEqual({
      fileKey: 'abcDEF123',
      nodeId: undefined,
    })
  })

  it('raw fileKey 문자열을 그대로 받는다', () => {
    expect(parseFigmaRef('7uojx6Z3tpeCvuUWl1CAvg')).toEqual({
      fileKey: '7uojx6Z3tpeCvuUWl1CAvg',
      nodeId: undefined,
    })
  })

  it('Figma URL이 아니면 에러', () => {
    expect(() => parseFigmaRef('https://example.com/whatever')).toThrow(/Figma/)
  })
})
```

- [ ] **Step 2: 실패 확인**

Run: `npx vitest run test/url.test.ts`
Expected: FAIL — `Cannot find module '../src/url.js'`

- [ ] **Step 3: 구현**

`src/url.ts`:
```ts
export interface FigmaRef {
  fileKey: string
  nodeId?: string
}

/** Figma URL 또는 raw fileKey에서 fileKey/nodeId를 추출한다. node-id는 URL 표기(1-273)를 API 표기(1:273)로 변환. */
export function parseFigmaRef(input: string): FigmaRef {
  const trimmed = input.trim()
  let url: URL | undefined
  try {
    url = new URL(trimmed)
  } catch {
    url = undefined
  }

  if (!url) {
    if (/^[A-Za-z0-9]{10,}$/.test(trimmed)) return { fileKey: trimmed, nodeId: undefined }
    throw new Error(`Figma URL 또는 fileKey가 아닙니다: ${input}`)
  }

  const m = url.pathname.match(/\/(?:file|design|proto|board)\/([A-Za-z0-9]+)/)
  if (!m) throw new Error(`Figma 파일 URL이 아닙니다 (file/design/proto 경로 없음): ${input}`)

  const rawNodeId = url.searchParams.get('node-id')
  return {
    fileKey: m[1],
    nodeId: rawNodeId ? rawNodeId.replace(/-/g, ':') : undefined,
  }
}
```

- [ ] **Step 4: 통과 확인**

Run: `npx vitest run test/url.test.ts`
Expected: 6 passed

- [ ] **Step 5: 커밋**

```bash
git add src/url.ts test/url.test.ts
git commit -m "feat: Figma URL/fileKey 파싱 (node-id 표기 변환 포함)

Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>"
```

---

### Task 3: PAT 로딩 (`src/config.ts`)

**Files:**
- Create: `src/config.ts`
- Test: `test/config.test.ts`

**Interfaces:**
- Consumes: 없음
- Produces: `function loadPat(cwd?: string): string` — `process.env.FIGMA_PAT` 우선, 없으면 `{cwd}/.env.mcp.local`에서 읽음. 없으면 발급 안내가 담긴 `Error` throw

- [ ] **Step 1: 실패하는 테스트 작성**

`test/config.test.ts`:
```ts
import { afterEach, describe, expect, it } from 'vitest'
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { loadPat } from '../src/config.js'

const dirs: string[] = []
function tempDir(): string {
  const d = mkdtempSync(join(tmpdir(), 'figma-mcp-test-'))
  dirs.push(d)
  return d
}

afterEach(() => {
  delete process.env.FIGMA_PAT
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true })
})

describe('loadPat', () => {
  it('환경변수 FIGMA_PAT를 최우선으로 사용한다', () => {
    process.env.FIGMA_PAT = 'figd_from_env'
    expect(loadPat(tempDir())).toBe('figd_from_env')
  })

  it('.env.mcp.local에서 읽는다 (따옴표/공백/주석 허용)', () => {
    const dir = tempDir()
    writeFileSync(join(dir, '.env.mcp.local'), '# comment\nOTHER=1\nFIGMA_PAT = "figd_from_file"\n')
    expect(loadPat(dir)).toBe('figd_from_file')
  })

  it('토큰이 없으면 발급 안내를 포함한 에러', () => {
    expect(() => loadPat(tempDir())).toThrow(/FIGMA_PAT/)
    expect(() => loadPat(tempDir())).toThrow(/\.env\.mcp\.local/)
  })
})
```

- [ ] **Step 2: 실패 확인**

Run: `npx vitest run test/config.test.ts`
Expected: FAIL — `Cannot find module '../src/config.js'`

- [ ] **Step 3: 구현**

`src/config.ts`:
```ts
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

/**
 * .env 형식 파일 파서 (dotenv 미사용 이유: 최신 dotenv는 stdout에 배너를 출력해
 * stdio MCP 프로토콜을 깨뜨릴 수 있다).
 */
function parseEnvFile(content: string): Record<string, string> {
  const out: Record<string, string> = {}
  for (const line of content.split('\n')) {
    const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/)
    if (!m || m[1].startsWith('#')) continue
    let value = m[2].trim()
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1)
    }
    out[m[1]] = value
  }
  return out
}

export function loadPat(cwd = process.cwd()): string {
  if (process.env.FIGMA_PAT) return process.env.FIGMA_PAT

  try {
    const parsed = parseEnvFile(readFileSync(join(cwd, '.env.mcp.local'), 'utf8'))
    if (parsed.FIGMA_PAT) return parsed.FIGMA_PAT
  } catch {
    // 파일 없음 — 아래에서 안내 에러
  }

  throw new Error(
    [
      'FIGMA_PAT가 설정되지 않았습니다.',
      `프로젝트 루트(${cwd})의 .env.mcp.local 파일에 다음을 추가하세요:`,
      '  FIGMA_PAT=figd_xxxxxxxx',
      '토큰 발급: Figma > Settings > Security > Personal access tokens',
      '(필요 스코프: File content read-only, Comments read)',
    ].join('\n'),
  )
}
```

- [ ] **Step 4: 통과 확인**

Run: `npx vitest run test/config.test.ts`
Expected: 3 passed

- [ ] **Step 5: 커밋**

```bash
git add src/config.ts test/config.test.ts
git commit -m "feat: FIGMA_PAT 로딩 (.env.mcp.local 자체 파서)

Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>"
```

---

### Task 4: Figma REST 클라이언트 (`src/figma-client.ts`)

**Files:**
- Create: `src/figma-client.ts`
- Test: `test/figma-client.test.ts`

**Interfaces:**
- Consumes: 없음 (토큰은 옵션으로 주입받음)
- Produces:
  - `class FigmaError extends Error { status: number }`
  - `interface FigmaClientOptions { token: string | (() => string); baseUrl?: string; maxRetries?: number; sleep?: (ms: number) => Promise<void> }`
  - `class FigmaClient`:
    - `request<T>(path: string, params?: Record<string, string | number | undefined>, init?: { method?: string; body?: unknown }): Promise<T>` — `X-Figma-Token` 인증, 429 재시도(Retry-After 존중), 401/403 시 PAT 안내
    - `download(url: string): Promise<ArrayBuffer>` — 인증 헤더 없이 서명된 이미지 URL 다운로드

- [ ] **Step 1: 실패하는 테스트 작성**

`test/figma-client.test.ts`:
```ts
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
})
```

- [ ] **Step 2: 실패 확인**

Run: `npx vitest run test/figma-client.test.ts`
Expected: FAIL — `Cannot find module '../src/figma-client.js'`

- [ ] **Step 3: 구현**

`src/figma-client.ts`:
```ts
export class FigmaError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message)
    this.name = 'FigmaError'
  }
}

export interface FigmaClientOptions {
  token: string | (() => string)
  baseUrl?: string
  maxRetries?: number
  sleep?: (ms: number) => Promise<void>
}

const defaultSleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms))

export class FigmaClient {
  private baseUrl: string
  private maxRetries: number
  private sleep: (ms: number) => Promise<void>

  constructor(private opts: FigmaClientOptions) {
    this.baseUrl = opts.baseUrl ?? 'https://api.figma.com'
    this.maxRetries = opts.maxRetries ?? 3
    this.sleep = opts.sleep ?? defaultSleep
  }

  async request<T>(
    path: string,
    params?: Record<string, string | number | undefined>,
    init?: { method?: string; body?: unknown },
  ): Promise<T> {
    const token = typeof this.opts.token === 'function' ? this.opts.token() : this.opts.token
    const url = new URL(this.baseUrl + path)
    for (const [k, v] of Object.entries(params ?? {})) {
      if (v !== undefined) url.searchParams.set(k, String(v))
    }

    for (let attempt = 0; ; attempt++) {
      const res = await fetch(url, {
        method: init?.method ?? 'GET',
        headers: {
          'X-Figma-Token': token,
          ...(init?.body !== undefined ? { 'content-type': 'application/json' } : {}),
        },
        body: init?.body !== undefined ? JSON.stringify(init.body) : undefined,
      })

      if (res.status === 429 && attempt < this.maxRetries) {
        const retryAfter = Number(res.headers.get('retry-after'))
        const waitMs = Number.isFinite(retryAfter) && retryAfter > 0
          ? retryAfter * 1000
          : 2 ** attempt * 1000
        await this.sleep(waitMs)
        continue
      }

      if (!res.ok) {
        const body = await res.text().catch(() => '')
        if (res.status === 401 || res.status === 403) {
          throw new FigmaError(
            res.status,
            `Figma 인증 실패(${res.status}). PAT 토큰이 유효한지, 파일 접근 권한과 스코프가 있는지 확인하세요. 응답: ${body}`,
          )
        }
        if (res.status === 429) {
          throw new FigmaError(429, 'Figma API rate limit 초과. 잠시 후 다시 시도하세요.')
        }
        throw new FigmaError(res.status, `Figma API 오류(${res.status}): ${body}`)
      }

      return (await res.json()) as T
    }
  }

  /** 서명된 이미지 URL(S3) 다운로드 — 인증 헤더를 붙이지 않는다. */
  async download(url: string): Promise<ArrayBuffer> {
    const res = await fetch(url)
    if (!res.ok) throw new FigmaError(res.status, `이미지 다운로드 실패(${res.status}): ${url}`)
    return res.arrayBuffer()
  }
}
```

- [ ] **Step 4: 통과 확인**

Run: `npx vitest run test/figma-client.test.ts`
Expected: 5 passed

- [ ] **Step 5: 커밋**

```bash
git add src/figma-client.ts test/figma-client.test.ts
git commit -m "feat: Figma REST 클라이언트 (인증, 429 재시도, 에러 매핑)

Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>"
```

---

### Task 5: 노드 트리 축약 (`src/simplify.ts`)

**Files:**
- Create: `src/simplify.ts`
- Test: `test/simplify.test.ts`, `test/fixtures/frame-node.json`

**Interfaces:**
- Consumes: 없음 (Figma raw 노드 JSON을 `any`로 받음 — REST 응답 원본)
- Produces:
  - `interface SimplifiedNode { id: string; name: string; type: string; visible?: false; text?: string; layout?: { x: number; y: number; width: number; height: number }; autoLayout?: { direction: 'horizontal' | 'vertical'; gap?: number; padding?: [number, number, number, number]; align?: string; justify?: string }; fills?: string[]; strokes?: string[]; strokeWeight?: number; cornerRadius?: number | number[]; opacity?: number; typography?: { fontFamily?: string; fontSize?: number; fontWeight?: number; lineHeight?: number; letterSpacing?: number; textAlign?: string }; effects?: string[]; componentId?: string; componentName?: string; children?: SimplifiedNode[] }`
  - `function simplifyNode(node: any, componentNames?: Record<string, string>): SimplifiedNode`
  - 색상은 `#rrggbb` 또는 알파 있으면 `rgba(r, g, b, a)` 문자열

- [ ] **Step 1: fixture 작성**

`test/fixtures/frame-node.json` (Figma `GET /v1/files/:key/nodes` 응답의 `document` 부분을 본뜬 최소 예시):
```json
{
  "id": "1:273",
  "name": "Login Screen",
  "type": "FRAME",
  "absoluteBoundingBox": { "x": 0, "y": 0, "width": 375, "height": 812 },
  "layoutMode": "VERTICAL",
  "itemSpacing": 16,
  "paddingTop": 24, "paddingRight": 20, "paddingBottom": 24, "paddingLeft": 20,
  "primaryAxisAlignItems": "CENTER",
  "counterAxisAlignItems": "CENTER",
  "fills": [{ "type": "SOLID", "color": { "r": 1, "g": 1, "b": 1, "a": 1 } }],
  "strokes": [],
  "cornerRadius": 12,
  "fillGeometry": [{ "path": "M0 0L375 0L375 812L0 812Z", "windingRule": "NONZERO" }],
  "strokeGeometry": [],
  "children": [
    {
      "id": "1:274",
      "name": "Title",
      "type": "TEXT",
      "characters": "로그인",
      "absoluteBoundingBox": { "x": 20, "y": 24, "width": 335, "height": 32 },
      "fills": [{ "type": "SOLID", "color": { "r": 0.06666, "g": 0.06666, "b": 0.06666, "a": 1 } }],
      "style": {
        "fontFamily": "Pretendard",
        "fontSize": 24,
        "fontWeight": 700,
        "lineHeightPx": 32,
        "letterSpacing": 0,
        "textAlignHorizontal": "LEFT"
      }
    },
    {
      "id": "1:275",
      "name": "Hidden Layer",
      "type": "RECTANGLE",
      "visible": false,
      "fills": []
    },
    {
      "id": "1:276",
      "name": "Login Button",
      "type": "INSTANCE",
      "componentId": "9:99",
      "absoluteBoundingBox": { "x": 20, "y": 700, "width": 335, "height": 48 },
      "fills": [{ "type": "SOLID", "color": { "r": 0.2, "g": 0.4, "b": 1, "a": 1 }, "opacity": 0.5 }]
    }
  ]
}
```

- [ ] **Step 2: 실패하는 테스트 작성**

`test/simplify.test.ts`:
```ts
import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { simplifyNode } from '../src/simplify.js'

const fixture = JSON.parse(
  readFileSync(new URL('./fixtures/frame-node.json', import.meta.url), 'utf8'),
)

describe('simplifyNode', () => {
  const result = simplifyNode(fixture, { '9:99': 'Button/Primary' })

  it('레이아웃과 오토레이아웃을 보존한다', () => {
    expect(result.layout).toEqual({ x: 0, y: 0, width: 375, height: 812 })
    expect(result.autoLayout).toEqual({
      direction: 'vertical',
      gap: 16,
      padding: [24, 20, 24, 20],
      align: 'CENTER',
      justify: 'CENTER',
    })
  })

  it('SOLID fill을 hex로, 알파는 rgba로 변환한다', () => {
    expect(result.fills).toEqual(['#ffffff'])
    const button = result.children!.find((c) => c.id === '1:276')!
    expect(button.fills).toEqual(['rgba(51, 102, 255, 0.5)'])
  })

  it('텍스트 노드의 내용과 타이포그래피를 보존한다', () => {
    const title = result.children!.find((c) => c.id === '1:274')!
    expect(title.text).toBe('로그인')
    expect(title.typography).toMatchObject({ fontFamily: 'Pretendard', fontSize: 24, fontWeight: 700 })
  })

  it('벡터 geometry 필드를 제거한다', () => {
    expect(JSON.stringify(result)).not.toContain('fillGeometry')
    expect(JSON.stringify(result)).not.toContain('windingRule')
  })

  it('숨김 노드는 visible: false로 표시한다', () => {
    const hidden = result.children!.find((c) => c.id === '1:275')!
    expect(hidden.visible).toBe(false)
  })

  it('컴포넌트 인스턴스에 컴포넌트 이름을 붙인다', () => {
    const button = result.children!.find((c) => c.id === '1:276')!
    expect(button.componentId).toBe('9:99')
    expect(button.componentName).toBe('Button/Primary')
  })
})
```

- [ ] **Step 3: 실패 확인**

Run: `npx vitest run test/simplify.test.ts`
Expected: FAIL — `Cannot find module '../src/simplify.js'`

- [ ] **Step 4: 구현**

`src/simplify.ts`:
```ts
export interface SimplifiedNode {
  id: string
  name: string
  type: string
  visible?: false
  text?: string
  layout?: { x: number; y: number; width: number; height: number }
  autoLayout?: {
    direction: 'horizontal' | 'vertical'
    gap?: number
    padding?: [number, number, number, number]
    align?: string
    justify?: string
  }
  fills?: string[]
  strokes?: string[]
  strokeWeight?: number
  cornerRadius?: number | number[]
  opacity?: number
  typography?: {
    fontFamily?: string
    fontSize?: number
    fontWeight?: number
    lineHeight?: number
    letterSpacing?: number
    textAlign?: string
  }
  effects?: string[]
  componentId?: string
  componentName?: string
  children?: SimplifiedNode[]
}

function channel(v: number): number {
  return Math.round(v * 255)
}

function toColor(c: { r: number; g: number; b: number; a?: number }, opacity = 1): string {
  const a = (c.a ?? 1) * opacity
  if (a >= 1) {
    const hex = (v: number) => channel(v).toString(16).padStart(2, '0')
    return `#${hex(c.r)}${hex(c.g)}${hex(c.b)}`
  }
  return `rgba(${channel(c.r)}, ${channel(c.g)}, ${channel(c.b)}, ${+a.toFixed(3)})`
}

function paints(list?: any[]): string[] | undefined {
  const out = (list ?? [])
    .filter((p) => p.visible !== false)
    .map((p) => {
      if (p.type === 'SOLID') return toColor(p.color, p.opacity ?? 1)
      if (typeof p.type === 'string' && p.type.startsWith('GRADIENT_')) {
        return `gradient(${p.type.slice('GRADIENT_'.length).toLowerCase()})`
      }
      if (p.type === 'IMAGE') return `image(${p.imageRef ?? ''})`
      return String(p.type ?? 'unknown').toLowerCase()
    })
  return out.length ? out : undefined
}

export function simplifyNode(
  node: any,
  componentNames: Record<string, string> = {},
): SimplifiedNode {
  const s: SimplifiedNode = { id: node.id, name: node.name, type: node.type }

  if (node.visible === false) s.visible = false

  if (node.absoluteBoundingBox) {
    const b = node.absoluteBoundingBox
    s.layout = { x: b.x, y: b.y, width: b.width, height: b.height }
  }

  if (node.layoutMode === 'HORIZONTAL' || node.layoutMode === 'VERTICAL') {
    s.autoLayout = {
      direction: node.layoutMode === 'HORIZONTAL' ? 'horizontal' : 'vertical',
      gap: node.itemSpacing,
      padding: [
        node.paddingTop ?? 0,
        node.paddingRight ?? 0,
        node.paddingBottom ?? 0,
        node.paddingLeft ?? 0,
      ],
      align: node.counterAxisAlignItems,
      justify: node.primaryAxisAlignItems,
    }
  }

  s.fills = paints(node.fills)
  s.strokes = paints(node.strokes)
  if (s.strokes && typeof node.strokeWeight === 'number') s.strokeWeight = node.strokeWeight
  if (node.rectangleCornerRadii) s.cornerRadius = node.rectangleCornerRadii
  else if (typeof node.cornerRadius === 'number' && node.cornerRadius > 0) {
    s.cornerRadius = node.cornerRadius
  }
  if (typeof node.opacity === 'number' && node.opacity < 1) s.opacity = node.opacity

  if (node.type === 'TEXT') {
    s.text = node.characters
    const st = node.style ?? {}
    s.typography = {
      fontFamily: st.fontFamily,
      fontSize: st.fontSize,
      fontWeight: st.fontWeight,
      lineHeight: st.lineHeightPx,
      letterSpacing: st.letterSpacing || undefined,
      textAlign: st.textAlignHorizontal,
    }
  }

  if (node.componentId) {
    s.componentId = node.componentId
    const name = componentNames[node.componentId]
    if (name) s.componentName = name
  }

  if (Array.isArray(node.effects) && node.effects.length) {
    const effects = node.effects
      .filter((e: any) => e.visible !== false)
      .map((e: any) => String(e.type).toLowerCase())
    if (effects.length) s.effects = effects
  }

  if (Array.isArray(node.children) && node.children.length) {
    s.children = node.children.map((c: any) => simplifyNode(c, componentNames))
  }

  return s
}
```

- [ ] **Step 5: 통과 확인**

Run: `npx vitest run test/simplify.test.ts`
Expected: 6 passed

- [ ] **Step 6: 커밋**

```bash
git add src/simplify.ts test/simplify.test.ts test/fixtures/frame-node.json
git commit -m "feat: Figma 노드 트리 축약 로직 (에이전트 컨텍스트 최적화)

Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>"
```

---

### Task 6: MCP 서버 골격 + `get_screen` 도구

**Files:**
- Create: `src/tools/helpers.ts`, `src/tools/deps.ts`, `src/tools/get-screen.ts`, `src/server.ts`, `src/index.ts`
- Test: `test/server.test.ts` (도구 통합 테스트 공용 헬퍼 포함)

**Interfaces:**
- Consumes: `parseFigmaRef`(Task 2), `FigmaClient`(Task 4), `simplifyNode`(Task 5)
- Produces:
  - `type FigmaApi = Pick<FigmaClient, 'request' | 'download'>`, `interface Deps { client: FigmaApi; cwd: string }` (`src/tools/deps.ts`)
  - `ok(data: unknown): CallToolResult`, `fail(e: unknown): CallToolResult` (`src/tools/helpers.ts`)
  - `createServer(deps: Deps): McpServer` (`src/server.ts`) — 이후 Task 7~13은 여기에 register 함수 한 줄씩 추가
  - `test/server.test.ts`의 `export async function connect(deps)` — InMemoryTransport로 연결된 MCP `Client` 반환 (이후 도구 테스트가 재사용)
  - MCP 도구 `get_screen(url, nodeId?, depth?)`

- [ ] **Step 1: 실패하는 테스트 작성**

`test/server.test.ts`:
```ts
import { describe, expect, it } from 'vitest'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import { createServer } from '../src/server.js'
import type { Deps } from '../src/tools/deps.js'

/** 도구 테스트 공용: 서버-클라이언트를 InMemory로 연결해 Client를 돌려준다 */
export async function connect(deps: Deps): Promise<Client> {
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair()
  await createServer(deps).connect(serverTransport)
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
    expect(data.hint).toContain('get_screenshot')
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
```

- [ ] **Step 2: 실패 확인**

Run: `npx vitest run test/server.test.ts`
Expected: FAIL — `Cannot find module '../src/server.js'`

- [ ] **Step 3: 구현**

`src/tools/deps.ts`:
```ts
import type { FigmaClient } from '../figma-client.js'

export type FigmaApi = Pick<FigmaClient, 'request' | 'download'>

export interface Deps {
  client: FigmaApi
  cwd: string
}
```

`src/tools/helpers.ts`:
```ts
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js'

export function ok(data: unknown): CallToolResult {
  return { content: [{ type: 'text', text: JSON.stringify(data, null, 2) }] }
}

export function fail(e: unknown): CallToolResult {
  const message = e instanceof Error ? e.message : String(e)
  return { isError: true, content: [{ type: 'text', text: message }] }
}
```

`src/tools/get-screen.ts`:
```ts
import { z } from 'zod'
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import type { GetFileNodesResponse } from '@figma/rest-api-spec'
import { parseFigmaRef } from '../url.js'
import { simplifyNode } from '../simplify.js'
import { ok, fail } from './helpers.js'
import type { Deps } from './deps.js'

export function registerGetScreen(server: McpServer, deps: Deps): void {
  server.registerTool(
    'get_screen',
    {
      title: '화면(노드) 구조 조회',
      description:
        'Figma "선택 항목 복사" URL의 화면(프레임/노드) 구조를 에이전트 친화적으로 축약한 JSON으로 반환한다. 레이아웃·색상·타이포·텍스트를 포함한다. 시각적 확인은 get_screenshot을 함께 사용할 것.',
      inputSchema: {
        url: z.string().describe('Figma URL(선택 항목 복사) 또는 fileKey'),
        nodeId: z.string().optional().describe('URL에 node-id가 없을 때 직접 지정 (예: 1:273 또는 1-273)'),
        depth: z.number().int().min(1).optional().describe('하위 트리 깊이 제한 (기본: 전체)'),
      },
    },
    async ({ url, nodeId, depth }) => {
      try {
        const ref = parseFigmaRef(url)
        const id = (nodeId ?? ref.nodeId)?.replace(/-/g, ':')
        if (!id) {
          return fail(
            'node-id가 없습니다. Figma에서 프레임 우클릭 > "선택 항목 링크 복사"로 URL을 얻거나, list_screens로 화면 목록을 조회하세요.',
          )
        }
        const res = await deps.client.request<GetFileNodesResponse>(
          `/v1/files/${ref.fileKey}/nodes`,
          { ids: id, depth },
        )
        const entry = res.nodes[id]
        if (!entry) return fail(`노드 ${id}를 파일 ${ref.fileKey}에서 찾을 수 없습니다.`)
        const componentNames = Object.fromEntries(
          Object.entries(entry.components ?? {}).map(([k, v]) => [k, (v as any).name as string]),
        )
        return ok({
          fileName: res.name,
          node: simplifyNode(entry.document, componentNames),
          hint: '시각적 확인이 필요하면 같은 URL로 get_screenshot을 호출하세요.',
        })
      } catch (e) {
        return fail(e)
      }
    },
  )
}
```

`src/server.ts`:
```ts
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import type { Deps } from './tools/deps.js'
import { registerGetScreen } from './tools/get-screen.js'

export function createServer(deps: Deps): McpServer {
  const server = new McpServer({ name: 'figma-api-mcp', version: '0.1.0' })
  registerGetScreen(server, deps)
  return server
}
```

`src/index.ts`:
```ts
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
```

- [ ] **Step 4: 통과 확인 + 타입체크**

Run: `npx vitest run test/server.test.ts && npm run typecheck`
Expected: 2 passed, tsc 에러 없음 (spec 타입명이 다르면 여기서 드러난다 — `node_modules/@figma/rest-api-spec/dist/api_types.d.ts`에서 실제 export 이름 확인 후 수정)

- [ ] **Step 5: 커밋**

```bash
git add src/tools src/server.ts src/index.ts test/server.test.ts
git commit -m "feat: MCP 서버 골격 및 get_screen 도구

Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>"
```

---

### Task 7: `list_screens` 도구

**Files:**
- Create: `src/tools/list-screens.ts`
- Modify: `src/server.ts` (register 한 줄 추가)
- Test: `test/list-screens.test.ts`

**Interfaces:**
- Consumes: `connect`/`textOf`(test/server.test.ts), `parseFigmaRef`, `Deps`, `ok`/`fail`
- Produces: MCP 도구 `list_screens(url, pageName?)` → `{ fileName, pages: [{ name, id, screens: [{ name, nodeId, width?, height? }] }], hint }`

- [ ] **Step 1: 실패하는 테스트 작성**

`test/list-screens.test.ts`:
```ts
import { describe, expect, it } from 'vitest'
import { connect, textOf } from './server.test.js'

const FILE_RESPONSE = {
  name: 'AIM Design',
  document: {
    id: '0:0',
    type: 'DOCUMENT',
    children: [
      {
        id: '1:1',
        name: 'App Screens',
        type: 'CANVAS',
        children: [
          { id: '1:273', name: 'Login', type: 'FRAME', absoluteBoundingBox: { x: 0, y: 0, width: 375, height: 812 } },
          { id: '1:500', name: 'Home', type: 'FRAME', absoluteBoundingBox: { x: 400, y: 0, width: 375, height: 812 } },
          { id: '1:900', name: 'scratch-rect', type: 'RECTANGLE' },
        ],
      },
      { id: '2:1', name: 'Archive', type: 'CANVAS', children: [] },
    ],
  },
}

describe('list_screens', () => {
  it('페이지별 최상위 프레임 목록을 반환한다 (FRAME 외 노드는 제외)', async () => {
    const calls: any[] = []
    const client = await connect({
      cwd: '/tmp',
      client: {
        request: async (path: string, params?: any) => {
          calls.push([path, params])
          return FILE_RESPONSE as any
        },
        download: async () => new ArrayBuffer(0),
      },
    })

    const result = await client.callTool({
      name: 'list_screens',
      arguments: { url: 'https://www.figma.com/design/FILEKEY123/App' },
    })

    expect(calls[0]).toEqual(['/v1/files/FILEKEY123', { depth: 2 }])
    const data = JSON.parse(textOf(result))
    expect(data.pages).toHaveLength(2)
    expect(data.pages[0].screens.map((s: any) => s.name)).toEqual(['Login', 'Home'])
    expect(data.pages[0].screens[0]).toMatchObject({ nodeId: '1:273', width: 375, height: 812 })
  })

  it('pageName 필터가 동작한다', async () => {
    const client = await connect({
      cwd: '/tmp',
      client: { request: async () => FILE_RESPONSE as any, download: async () => new ArrayBuffer(0) },
    })
    const result = await client.callTool({
      name: 'list_screens',
      arguments: { url: 'FILEKEY123ABC', pageName: 'Archive' },
    })
    const data = JSON.parse(textOf(result))
    expect(data.pages).toHaveLength(1)
    expect(data.pages[0].name).toBe('Archive')
  })
})
```

- [ ] **Step 2: 실패 확인**

Run: `npx vitest run test/list-screens.test.ts`
Expected: FAIL — `tool list_screens not found` 계열 에러

- [ ] **Step 3: 구현**

`src/tools/list-screens.ts`:
```ts
import { z } from 'zod'
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { parseFigmaRef } from '../url.js'
import { ok, fail } from './helpers.js'
import type { Deps } from './deps.js'

const SCREEN_TYPES = new Set(['FRAME', 'COMPONENT', 'COMPONENT_SET', 'SECTION'])

export function registerListScreens(server: McpServer, deps: Deps): void {
  server.registerTool(
    'list_screens',
    {
      title: '화면 목록 조회',
      description:
        '파일의 페이지별 최상위 프레임(화면) 목록을 name + node-id로 반환한다. 화면 레지스트리(figma-screens.yaml) 생성이나 "어떤 화면이 있지?" 탐색에 사용.',
      inputSchema: {
        url: z.string().describe('Figma URL 또는 fileKey'),
        pageName: z.string().optional().describe('특정 페이지만 조회'),
      },
    },
    async ({ url, pageName }) => {
      try {
        const ref = parseFigmaRef(url)
        const res = await deps.client.request<any>(`/v1/files/${ref.fileKey}`, { depth: 2 })
        const pages = (res.document?.children ?? [])
          .filter((p: any) => !pageName || p.name === pageName)
          .map((p: any) => ({
            name: p.name,
            id: p.id,
            screens: (p.children ?? [])
              .filter((c: any) => SCREEN_TYPES.has(c.type))
              .map((f: any) => ({
                name: f.name,
                nodeId: f.id,
                width: f.absoluteBoundingBox?.width,
                height: f.absoluteBoundingBox?.height,
              })),
          }))
        return ok({
          fileName: res.name,
          pages,
          hint: '특정 화면 구현 시 get_screen(nodeId)과 get_screenshot(nodeId)을 사용하세요.',
        })
      } catch (e) {
        return fail(e)
      }
    },
  )
}
```

`src/server.ts`에 추가:
```ts
import { registerListScreens } from './tools/list-screens.js'
// createServer 내부, registerGetScreen 다음 줄:
registerListScreens(server, deps)
```

- [ ] **Step 4: 통과 확인**

Run: `npx vitest run test/list-screens.test.ts && npm run typecheck`
Expected: 2 passed

- [ ] **Step 5: 커밋**

```bash
git add src/tools/list-screens.ts src/server.ts test/list-screens.test.ts
git commit -m "feat: list_screens 도구 (페이지별 화면 목록)

Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>"
```

---

### Task 8: `get_screenshot` 도구

**Files:**
- Create: `src/tools/get-screenshot.ts`
- Modify: `src/server.ts`
- Test: `test/get-screenshot.test.ts`

**Interfaces:**
- Consumes: `connect`/`textOf`, `parseFigmaRef`, `Deps`(client.download 사용), `ok`/`fail`
- Produces: MCP 도구 `get_screenshot(url, nodeId?, format?='png', scale?=2)` → 이미지를 `{cwd}/.figma-mcp/screenshots/{fileKey}_{nodeId(:→-)}.{format}`에 저장 후 `{ path, format, scale }` 반환

- [ ] **Step 1: 실패하는 테스트 작성**

`test/get-screenshot.test.ts`:
```ts
import { afterEach, describe, expect, it } from 'vitest'
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { connect, textOf } from './server.test.js'

let dir: string
afterEach(() => rmSync(dir, { recursive: true, force: true }))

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
```

- [ ] **Step 2: 실패 확인**

Run: `npx vitest run test/get-screenshot.test.ts`
Expected: FAIL — `tool get_screenshot not found` 계열

- [ ] **Step 3: 구현**

`src/tools/get-screenshot.ts`:
```ts
import { z } from 'zod'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { parseFigmaRef } from '../url.js'
import { ok, fail } from './helpers.js'
import type { Deps } from './deps.js'

export function registerGetScreenshot(server: McpServer, deps: Deps): void {
  server.registerTool(
    'get_screenshot',
    {
      title: '화면 스크린샷 렌더링',
      description:
        '노드를 PNG/SVG로 렌더링해 로컬(.figma-mcp/screenshots/)에 저장하고 파일 경로를 반환한다. 반환된 경로를 Read 도구로 열어 시안을 눈으로 확인할 것.',
      inputSchema: {
        url: z.string().describe('Figma URL 또는 fileKey'),
        nodeId: z.string().optional(),
        format: z.enum(['png', 'svg']).default('png'),
        scale: z.number().min(0.01).max(4).default(2).describe('png 배율 (기본 2x)'),
      },
    },
    async ({ url, nodeId, format, scale }) => {
      try {
        const ref = parseFigmaRef(url)
        const id = (nodeId ?? ref.nodeId)?.replace(/-/g, ':')
        if (!id) return fail('node-id가 없습니다. URL에 node-id를 포함하거나 nodeId 인자를 지정하세요.')

        const res = await deps.client.request<any>(`/v1/images/${ref.fileKey}`, {
          ids: id,
          format,
          scale,
        })
        const imageUrl = res.images?.[id]
        if (!imageUrl) {
          return fail(`노드 ${id} 렌더링에 실패했습니다. (err: ${res.err ?? '알 수 없음'})`)
        }

        const buf = await deps.client.download(imageUrl)
        const outDir = join(deps.cwd, '.figma-mcp', 'screenshots')
        mkdirSync(outDir, { recursive: true })
        const file = join(outDir, `${ref.fileKey}_${id.replace(/[:;]/g, '-')}.${format}`)
        writeFileSync(file, Buffer.from(buf))
        return ok({ path: file, format, scale })
      } catch (e) {
        return fail(e)
      }
    },
  )
}
```

`src/server.ts`에 `registerGetScreenshot(server, deps)` 추가 (import 포함).

- [ ] **Step 4: 통과 확인**

Run: `npx vitest run test/get-screenshot.test.ts && npm run typecheck`
Expected: 2 passed

- [ ] **Step 5: 커밋**

```bash
git add src/tools/get-screenshot.ts src/server.ts test/get-screenshot.test.ts
git commit -m "feat: get_screenshot 도구 (노드 이미지 렌더링·저장)

Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>"
```

---

### Task 9: `get_styles` 도구

**Files:**
- Create: `src/tools/get-styles.ts`
- Modify: `src/server.ts`
- Test: `test/get-styles.test.ts`

**Interfaces:**
- Consumes: `connect`/`textOf`, `parseFigmaRef`, `Deps`, `ok`/`fail`, `simplify.ts`의 색상 변환 로직 재사용을 위해 `paints`를 export로 승격
- Produces:
  - `src/simplify.ts`에 `export { paints }` 추가 (기존 내부 함수를 export로 변경)
  - MCP 도구 `get_styles(url)` → `{ colors: Record<name, string>, typography: Record<name, {...}>, effects: string[], hint }`
  - published 스타일 없으면 빈 결과 + 안내 hint

- [ ] **Step 1: 실패하는 테스트 작성**

`test/get-styles.test.ts`:
```ts
import { describe, expect, it } from 'vitest'
import { connect, textOf } from './server.test.js'

const STYLES_META = {
  meta: {
    styles: [
      { key: 'k1', node_id: '10:1', style_type: 'FILL', name: 'Primary/500' },
      { key: 'k2', node_id: '10:2', style_type: 'TEXT', name: 'Heading/H1' },
    ],
  },
}

const STYLE_NODES = {
  name: 'AIM Design',
  nodes: {
    '10:1': { document: { id: '10:1', name: 'Primary/500', type: 'RECTANGLE', fills: [{ type: 'SOLID', color: { r: 0.2, g: 0.4, b: 1, a: 1 } }] } },
    '10:2': { document: { id: '10:2', name: 'Heading/H1', type: 'TEXT', characters: 'Ag', style: { fontFamily: 'Pretendard', fontSize: 24, fontWeight: 700, lineHeightPx: 32 } } },
  },
}

describe('get_styles', () => {
  it('published 스타일을 디자인 토큰 형태로 반환한다', async () => {
    const client = await connect({
      cwd: '/tmp',
      client: {
        request: async (path: string) => {
          if (path === '/v1/files/FILEKEY123/styles') return STYLES_META as any
          if (path === '/v1/files/FILEKEY123/nodes') return STYLE_NODES as any
          throw new Error(`unexpected path: ${path}`)
        },
        download: async () => new ArrayBuffer(0),
      },
    })

    const result = await client.callTool({ name: 'get_styles', arguments: { url: 'FILEKEY123ABC' } })
    const data = JSON.parse(textOf(result))
    expect(data.colors['Primary/500']).toBe('#3366ff')
    expect(data.typography['Heading/H1']).toMatchObject({ fontFamily: 'Pretendard', fontSize: 24 })
  })

  it('published 스타일이 없으면 빈 결과와 안내를 반환한다', async () => {
    const client = await connect({
      cwd: '/tmp',
      client: {
        request: async () => ({ meta: { styles: [] } }) as any,
        download: async () => new ArrayBuffer(0),
      },
    })
    const result = await client.callTool({ name: 'get_styles', arguments: { url: 'FILEKEY123ABC' } })
    const data = JSON.parse(textOf(result))
    expect(data.colors).toEqual({})
    expect(data.hint).toContain('publish')
  })
})
```

- [ ] **Step 2: 실패 확인**

Run: `npx vitest run test/get-styles.test.ts`
Expected: FAIL — `tool get_styles not found` 계열

- [ ] **Step 3: 구현**

`src/simplify.ts` 수정 — `function paints(...)` 앞에 `export` 추가:
```ts
export function paints(list?: any[]): string[] | undefined {
```

`src/tools/get-styles.ts`:
```ts
import { z } from 'zod'
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { parseFigmaRef } from '../url.js'
import { paints } from '../simplify.js'
import { ok, fail } from './helpers.js'
import type { Deps } from './deps.js'

export function registerGetStyles(server: McpServer, deps: Deps): void {
  server.registerTool(
    'get_styles',
    {
      title: '디자인 토큰(스타일) 추출',
      description:
        '파일에 게시(publish)된 색상/텍스트/이펙트 스타일을 디자인 토큰 형태로 추출한다. 화면 구현 전에 한 번 호출해 하드코딩 대신 공통 토큰을 참조할 것. (Variables API는 Enterprise 전용이라 Styles 기반)',
      inputSchema: { url: z.string().describe('Figma URL 또는 fileKey') },
    },
    async ({ url }) => {
      try {
        const ref = parseFigmaRef(url)
        const meta = await deps.client.request<any>(`/v1/files/${ref.fileKey}/styles`)
        const styles: any[] = meta.meta?.styles ?? []

        const colors: Record<string, string> = {}
        const typography: Record<string, unknown> = {}
        const effects: Record<string, string[]> = {}

        if (styles.length) {
          const ids = styles.map((s) => s.node_id).join(',')
          const nodes = await deps.client.request<any>(`/v1/files/${ref.fileKey}/nodes`, { ids })
          for (const s of styles) {
            const doc = nodes.nodes?.[s.node_id]?.document
            if (!doc) continue
            if (s.style_type === 'FILL') {
              const fills = paints(doc.fills)
              if (fills?.length) colors[s.name] = fills.length === 1 ? fills[0] : (fills as any)
            } else if (s.style_type === 'TEXT') {
              const st = doc.style ?? {}
              typography[s.name] = {
                fontFamily: st.fontFamily,
                fontSize: st.fontSize,
                fontWeight: st.fontWeight,
                lineHeight: st.lineHeightPx,
                letterSpacing: st.letterSpacing || undefined,
              }
            } else if (s.style_type === 'EFFECT') {
              effects[s.name] = (doc.effects ?? []).map((e: any) => String(e.type).toLowerCase())
            }
          }
        }

        return ok({
          colors,
          typography,
          effects,
          hint: styles.length
            ? '토큰 파일(예: tokens.css, tailwind config)로 저장해 화면 구현 시 참조하세요.'
            : '이 파일에는 publish된 스타일이 없습니다. 디자이너에게 스타일 게시를 요청하거나, get_screen 결과의 색상값을 직접 사용하세요.',
        })
      } catch (e) {
        return fail(e)
      }
    },
  )
}
```

`src/server.ts`에 `registerGetStyles(server, deps)` 추가.

- [ ] **Step 4: 통과 확인 (simplify 기존 테스트 포함 전체 실행)**

Run: `npx vitest run && npm run typecheck`
Expected: 전체 passed (paints export 변경으로 인한 회귀 없음)

- [ ] **Step 5: 커밋**

```bash
git add src/tools/get-styles.ts src/simplify.ts src/server.ts test/get-styles.test.ts
git commit -m "feat: get_styles 도구 (published 스타일 → 디자인 토큰)

Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>"
```

---

### Task 10: `get_components` 도구

**Files:**
- Create: `src/tools/get-components.ts`
- Modify: `src/server.ts`
- Test: `test/get-components.test.ts`

**Interfaces:**
- Consumes: `connect`/`textOf`, `parseFigmaRef`, `Deps`, `ok`/`fail`
- Produces: MCP 도구 `get_components(url)` → published 컴포넌트 우선, 없으면 파일 응답의 components 맵 폴백. `{ source: 'published' | 'file', components: [{ name, nodeId, description?, componentSetName? }], hint }`

- [ ] **Step 1: 실패하는 테스트 작성**

`test/get-components.test.ts`:
```ts
import { describe, expect, it } from 'vitest'
import { connect, textOf } from './server.test.js'

describe('get_components', () => {
  it('published 컴포넌트를 반환한다', async () => {
    const client = await connect({
      cwd: '/tmp',
      client: {
        request: async (path: string) => {
          if (path === '/v1/files/FILEKEY123/components') {
            return {
              meta: {
                components: [
                  { key: 'ck1', node_id: '9:99', name: 'Button/Primary', description: '주 버튼', containing_frame: { containingComponentSet: { name: 'Button' } } },
                ],
              },
            } as any
          }
          throw new Error(`unexpected: ${path}`)
        },
        download: async () => new ArrayBuffer(0),
      },
    })

    const result = await client.callTool({ name: 'get_components', arguments: { url: 'FILEKEY123ABC' } })
    const data = JSON.parse(textOf(result))
    expect(data.source).toBe('published')
    expect(data.components[0]).toMatchObject({ name: 'Button/Primary', nodeId: '9:99' })
  })

  it('published가 없으면 파일 components 맵으로 폴백한다', async () => {
    const client = await connect({
      cwd: '/tmp',
      client: {
        request: async (path: string) => {
          if (path === '/v1/files/FILEKEY123/components') return { meta: { components: [] } } as any
          if (path === '/v1/files/FILEKEY123') {
            return {
              name: 'F',
              document: { children: [] },
              components: { '9:99': { name: 'Button/Primary', description: '' } },
            } as any
          }
          throw new Error(`unexpected: ${path}`)
        },
        download: async () => new ArrayBuffer(0),
      },
    })

    const result = await client.callTool({ name: 'get_components', arguments: { url: 'FILEKEY123ABC' } })
    const data = JSON.parse(textOf(result))
    expect(data.source).toBe('file')
    expect(data.components[0]).toMatchObject({ name: 'Button/Primary', nodeId: '9:99' })
  })
})
```

- [ ] **Step 2: 실패 확인**

Run: `npx vitest run test/get-components.test.ts`
Expected: FAIL — `tool get_components not found` 계열

- [ ] **Step 3: 구현**

`src/tools/get-components.ts`:
```ts
import { z } from 'zod'
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { parseFigmaRef } from '../url.js'
import { ok, fail } from './helpers.js'
import type { Deps } from './deps.js'

export function registerGetComponents(server: McpServer, deps: Deps): void {
  server.registerTool(
    'get_components',
    {
      title: '컴포넌트 목록 조회',
      description:
        '파일의 컴포넌트 목록(이름, node-id, 설명, 소속 컴포넌트셋)을 반환한다. 코드 컴포넌트 매핑이나 재사용 판단에 사용. published 컴포넌트가 없으면 파일 내 정의/사용 컴포넌트로 폴백.',
      inputSchema: { url: z.string().describe('Figma URL 또는 fileKey') },
    },
    async ({ url }) => {
      try {
        const ref = parseFigmaRef(url)
        const published = await deps.client.request<any>(`/v1/files/${ref.fileKey}/components`)
        const list: any[] = published.meta?.components ?? []

        if (list.length) {
          return ok({
            source: 'published',
            components: list.map((c) => ({
              name: c.name,
              nodeId: c.node_id,
              description: c.description || undefined,
              componentSetName: c.containing_frame?.containingComponentSet?.name,
            })),
            hint: '인스턴스의 componentId는 get_screen 결과에서 확인할 수 있습니다.',
          })
        }

        // 폴백: 파일 응답의 components 맵 (파일에 정의되거나 사용된 컴포넌트)
        const file = await deps.client.request<any>(`/v1/files/${ref.fileKey}`, { depth: 1 })
        const components = Object.entries(file.components ?? {}).map(([nodeId, c]: [string, any]) => ({
          name: c.name,
          nodeId,
          description: c.description || undefined,
        }))
        return ok({
          source: 'file',
          components,
          hint: 'publish된 컴포넌트가 없어 파일 내 컴포넌트 맵을 반환했습니다.',
        })
      } catch (e) {
        return fail(e)
      }
    },
  )
}
```

`src/server.ts`에 `registerGetComponents(server, deps)` 추가.

- [ ] **Step 4: 통과 확인**

Run: `npx vitest run test/get-components.test.ts && npm run typecheck`
Expected: 2 passed

- [ ] **Step 5: 커밋**

```bash
git add src/tools/get-components.ts src/server.ts test/get-components.test.ts
git commit -m "feat: get_components 도구 (published + 파일 폴백)

Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>"
```

---

### Task 11: `download_assets` 도구

**Files:**
- Create: `src/tools/download-assets.ts`
- Modify: `src/server.ts`
- Test: `test/download-assets.test.ts`

**Interfaces:**
- Consumes: `connect`/`textOf`, `parseFigmaRef`, `Deps`, `ok`/`fail`
- Produces: MCP 도구 `download_assets(url, nodeIds?, format?='svg', scale?=2, outDir?='figma-assets')` → 각 노드를 `{cwd}/{outDir}/{nodeId(:→-)}.{ext}`로 저장, `{ saved: [{ nodeId, path }], failed: string[] }` 반환

- [ ] **Step 1: 실패하는 테스트 작성**

`test/download-assets.test.ts`:
```ts
import { afterEach, describe, expect, it } from 'vitest'
import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { connect, textOf } from './server.test.js'

let dir: string
afterEach(() => rmSync(dir, { recursive: true, force: true }))

describe('download_assets', () => {
  it('여러 노드를 SVG로 다운로드하고 실패 노드를 보고한다', async () => {
    dir = mkdtempSync(join(tmpdir(), 'figma-mcp-assets-'))
    const client = await connect({
      cwd: dir,
      client: {
        request: async (path: string, params?: any) => {
          expect(path).toBe('/v1/images/FILEKEY123')
          expect(params).toMatchObject({ ids: '3:1,3:2', format: 'svg' })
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
      arguments: { url: 'FILEKEY123ABC', nodeIds: ['3-1', '3:2'], format: 'svg' },
    })

    const data = JSON.parse(textOf(result))
    expect(data.saved).toEqual([{ nodeId: '3:1', path: join(dir, 'figma-assets', '3-1.svg') }])
    expect(existsSync(data.saved[0].path)).toBe(true)
    expect(data.failed).toEqual(['3:2'])
  })
})
```

- [ ] **Step 2: 실패 확인**

Run: `npx vitest run test/download-assets.test.ts`
Expected: FAIL — `tool download_assets not found` 계열

- [ ] **Step 3: 구현**

`src/tools/download-assets.ts`:
```ts
import { z } from 'zod'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { parseFigmaRef } from '../url.js'
import { ok, fail } from './helpers.js'
import type { Deps } from './deps.js'

export function registerDownloadAssets(server: McpServer, deps: Deps): void {
  server.registerTool(
    'download_assets',
    {
      title: '에셋 일괄 다운로드',
      description:
        '아이콘·이미지 노드들을 SVG/PNG/JPG로 렌더링해 로컬 디렉터리에 저장한다. 아이콘은 svg, 사진류는 png/jpg 권장.',
      inputSchema: {
        url: z.string().describe('Figma URL 또는 fileKey'),
        nodeIds: z.array(z.string()).optional().describe('노드 ID 목록 (생략 시 URL의 node-id 사용)'),
        format: z.enum(['svg', 'png', 'jpg']).default('svg'),
        scale: z.number().min(0.01).max(4).default(2).describe('png/jpg 배율'),
        outDir: z.string().default('figma-assets').describe('저장 디렉터리 (cwd 기준 상대 경로)'),
      },
    },
    async ({ url, nodeIds, format, scale, outDir }) => {
      try {
        const ref = parseFigmaRef(url)
        const ids = (nodeIds?.length ? nodeIds : ref.nodeId ? [ref.nodeId] : []).map((id) =>
          id.replace(/-/g, ':'),
        )
        if (!ids.length) return fail('nodeIds 또는 URL의 node-id가 필요합니다.')

        const res = await deps.client.request<any>(`/v1/images/${ref.fileKey}`, {
          ids: ids.join(','),
          format,
          scale: format === 'svg' ? undefined : scale,
        })

        const dir = join(deps.cwd, outDir)
        mkdirSync(dir, { recursive: true })

        const saved: Array<{ nodeId: string; path: string }> = []
        const failed: string[] = []
        for (const id of ids) {
          const imageUrl = res.images?.[id]
          if (!imageUrl) {
            failed.push(id)
            continue
          }
          const buf = await deps.client.download(imageUrl)
          const file = join(dir, `${id.replace(/[:;]/g, '-')}.${format}`)
          writeFileSync(file, Buffer.from(buf))
          saved.push({ nodeId: id, path: file })
        }
        return ok({ saved, failed })
      } catch (e) {
        return fail(e)
      }
    },
  )
}
```

`src/server.ts`에 `registerDownloadAssets(server, deps)` 추가.

- [ ] **Step 4: 통과 확인**

Run: `npx vitest run test/download-assets.test.ts && npm run typecheck`
Expected: 1 passed

- [ ] **Step 5: 커밋**

```bash
git add src/tools/download-assets.ts src/server.ts test/download-assets.test.ts
git commit -m "feat: download_assets 도구 (에셋 일괄 다운로드)

Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>"
```

---

### Task 12: `get_comments` 도구

**Files:**
- Create: `src/tools/get-comments.ts`
- Modify: `src/server.ts`
- Test: `test/get-comments.test.ts`

**Interfaces:**
- Consumes: `connect`/`textOf`, `parseFigmaRef`, `Deps`, `ok`/`fail`
- Produces: MCP 도구 `get_comments(url, includeResolved?=false)` → 스레드 구조 `{ comments: [{ id, author, text, createdAt, resolved, nodeId?, replies: [{ author, text }] }] }`

- [ ] **Step 1: 실패하는 테스트 작성**

`test/get-comments.test.ts`:
```ts
import { describe, expect, it } from 'vitest'
import { connect, textOf } from './server.test.js'

const COMMENTS = {
  comments: [
    { id: 'c1', parent_id: '', message: '버튼 색 변경해주세요', user: { handle: 'designer-kim' }, created_at: '2026-07-01T00:00:00Z', resolved_at: null, client_meta: { node_id: '1:276', node_offset: { x: 0, y: 0 } } },
    { id: 'c2', parent_id: 'c1', message: '반영했습니다', user: { handle: 'dev-lee' }, created_at: '2026-07-02T00:00:00Z', resolved_at: null },
    { id: 'c3', parent_id: '', message: '해결된 코멘트', user: { handle: 'designer-kim' }, created_at: '2026-06-01T00:00:00Z', resolved_at: '2026-06-02T00:00:00Z' },
  ],
}

describe('get_comments', () => {
  it('스레드 구조로 반환하고 기본값으로 resolved를 제외한다', async () => {
    const client = await connect({
      cwd: '/tmp',
      client: { request: async () => COMMENTS as any, download: async () => new ArrayBuffer(0) },
    })

    const result = await client.callTool({ name: 'get_comments', arguments: { url: 'FILEKEY123ABC' } })
    const data = JSON.parse(textOf(result))

    expect(data.comments).toHaveLength(1)
    expect(data.comments[0]).toMatchObject({
      id: 'c1',
      author: 'designer-kim',
      text: '버튼 색 변경해주세요',
      nodeId: '1:276',
      resolved: false,
    })
    expect(data.comments[0].replies).toEqual([{ author: 'dev-lee', text: '반영했습니다' }])
  })

  it('includeResolved=true면 해결된 코멘트도 포함한다', async () => {
    const client = await connect({
      cwd: '/tmp',
      client: { request: async () => COMMENTS as any, download: async () => new ArrayBuffer(0) },
    })
    const result = await client.callTool({
      name: 'get_comments',
      arguments: { url: 'FILEKEY123ABC', includeResolved: true },
    })
    expect(JSON.parse(textOf(result)).comments).toHaveLength(2)
  })
})
```

- [ ] **Step 2: 실패 확인**

Run: `npx vitest run test/get-comments.test.ts`
Expected: FAIL — `tool get_comments not found` 계열

- [ ] **Step 3: 구현**

`src/tools/get-comments.ts`:
```ts
import { z } from 'zod'
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { parseFigmaRef } from '../url.js'
import { ok, fail } from './helpers.js'
import type { Deps } from './deps.js'

export function registerGetComments(server: McpServer, deps: Deps): void {
  server.registerTool(
    'get_comments',
    {
      title: '디자이너 코멘트 조회',
      description:
        '파일의 코멘트를 스레드 구조로 반환한다. 시안에 남긴 주석·지시사항을 구현에 반영할 때 사용. nodeId가 있으면 해당 노드에 달린 코멘트다.',
      inputSchema: {
        url: z.string().describe('Figma URL 또는 fileKey'),
        includeResolved: z.boolean().default(false).describe('해결된 코멘트 포함 여부'),
      },
    },
    async ({ url, includeResolved }) => {
      try {
        const ref = parseFigmaRef(url)
        const res = await deps.client.request<any>(`/v1/files/${ref.fileKey}/comments`)
        const all: any[] = res.comments ?? []

        const replies = new Map<string, any[]>()
        for (const c of all) {
          if (c.parent_id) {
            const list = replies.get(c.parent_id) ?? []
            list.push(c)
            replies.set(c.parent_id, list)
          }
        }

        const comments = all
          .filter((c) => !c.parent_id)
          .filter((c) => includeResolved || !c.resolved_at)
          .map((c) => ({
            id: c.id,
            author: c.user?.handle,
            text: c.message,
            createdAt: c.created_at,
            resolved: Boolean(c.resolved_at),
            nodeId: c.client_meta?.node_id ?? undefined,
            replies: (replies.get(c.id) ?? []).map((r) => ({
              author: r.user?.handle,
              text: r.message,
            })),
          }))

        return ok({ comments })
      } catch (e) {
        return fail(e)
      }
    },
  )
}
```

`src/server.ts`에 `registerGetComments(server, deps)` 추가.

- [ ] **Step 4: 통과 확인**

Run: `npx vitest run test/get-comments.test.ts && npm run typecheck`
Expected: 2 passed

- [ ] **Step 5: 커밋**

```bash
git add src/tools/get-comments.ts src/server.ts test/get-comments.test.ts
git commit -m "feat: get_comments 도구 (코멘트 스레드 조회)

Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>"
```

---

### Task 13: OpenAPI 명세 추출 + `figma_api_call` 도구

**Files:**
- Create: `scripts/extract-spec.mjs`, `src/spec/endpoints.ts`, `src/tools/figma-api-call.ts`
- Modify: `src/server.ts`, `package.json` (build 스크립트)
- Test: `test/endpoints.test.ts`, `test/figma-api-call.test.ts`

**Interfaces:**
- Consumes: `connect`/`textOf`, `parseFigmaRef` 불필요(경로 직접 입력), `Deps`, `ok`/`fail`
- Produces:
  - `interface Endpoint { method: string; path: string; summary: string }` (`src/spec/endpoints.ts`)
  - `loadEndpoints(): Endpoint[]` — 빌드 시 생성된 `dist/spec/endpoints.json` 로드, 없으면 `[]`
  - `matchEndpoint(endpoints: Endpoint[], method: string, path: string): Endpoint | undefined` — `{param}` 템플릿 매칭 (순수 함수, 테스트 대상)
  - MCP 도구 `figma_api_call(method, path, params?, body?)` — 명세 검증 후 호출, 60,000자 초과 응답은 절삭
  - `npm run build` = `tsc && node scripts/extract-spec.mjs` (endpoints.json을 dist/spec/에 생성)

- [ ] **Step 1: 명세 추출 스크립트 작성**

`scripts/extract-spec.mjs`:
```js
// @figma/rest-api-spec 패키지에서 OpenAPI 명세를 찾아 endpoints.json으로 추출한다.
// 패키지에 명세 파일이 없으면 GitHub의 동일 버전 태그에서 가져온다.
import { createRequire } from 'node:module'
import { readdirSync, readFileSync, statSync, mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { parse } from 'yaml'

const require = createRequire(import.meta.url)
const pkgPath = require.resolve('@figma/rest-api-spec/package.json')
const pkgDir = dirname(pkgPath)
const pkgVersion = JSON.parse(readFileSync(pkgPath, 'utf8')).version

function findSpecFile(dir) {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry)
    if (statSync(full).isDirectory()) {
      if (entry === 'node_modules') continue
      const found = findSpecFile(full)
      if (found) return found
    } else if (/^openapi\.(ya?ml|json)$/.test(entry)) {
      return full
    }
  }
  return undefined
}

async function loadSpec() {
  const local = findSpecFile(pkgDir)
  if (local) {
    const raw = readFileSync(local, 'utf8')
    return local.endsWith('.json') ? JSON.parse(raw) : parse(raw)
  }
  const url = `https://raw.githubusercontent.com/figma/rest-api-spec/v${pkgVersion}/openapi/openapi.yaml`
  console.error(`[extract-spec] 패키지에 명세 없음 — ${url} 에서 가져옵니다`)
  const res = await fetch(url)
  if (!res.ok) throw new Error(`명세 다운로드 실패(${res.status}): ${url}`)
  return parse(await res.text())
}

const doc = await loadSpec()
const endpoints = []
for (const [path, item] of Object.entries(doc.paths ?? {})) {
  for (const method of ['get', 'post', 'put', 'delete']) {
    if (item[method]) {
      endpoints.push({
        method: method.toUpperCase(),
        path: `/v1${path.startsWith('/v1') ? path.slice(3) : path}`,
        summary: item[method].summary ?? '',
      })
    }
  }
}
if (!endpoints.length) throw new Error('명세에서 엔드포인트를 하나도 추출하지 못했습니다.')

mkdirSync('dist/spec', { recursive: true })
writeFileSync('dist/spec/endpoints.json', JSON.stringify(endpoints, null, 2))
console.error(`[extract-spec] ${endpoints.length}개 엔드포인트 추출 완료 (spec v${pkgVersion})`)
```

주의: 실제 명세의 `paths` 키가 이미 `/v1/...` 형태인지 확인하고(스크립트 실행 후 `dist/spec/endpoints.json` 육안 확인), `/v1` 중복이 생기면 프리픽스 처리를 조정한다.

`package.json` scripts 수정:
```json
"build": "tsc -p tsconfig.json && node scripts/extract-spec.mjs",
```

Run: `npm run build && head -20 dist/spec/endpoints.json`
Expected: `[{ "method": "GET", "path": "/v1/files/{file_key}", ... }]` 형태의 배열, stderr에 "N개 엔드포인트 추출 완료"

- [ ] **Step 2: matchEndpoint 실패하는 테스트 작성**

`test/endpoints.test.ts`:
```ts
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
```

Run: `npx vitest run test/endpoints.test.ts`
Expected: FAIL — `Cannot find module '../src/spec/endpoints.js'`

- [ ] **Step 3: endpoints.ts 구현**

`src/spec/endpoints.ts`:
```ts
import { readFileSync } from 'node:fs'

export interface Endpoint {
  method: string
  path: string
  summary: string
}

/** 빌드 시 extract-spec.mjs가 생성한 endpoints.json 로드 (dist/spec/에서 실행됨) */
export function loadEndpoints(): Endpoint[] {
  try {
    const url = new URL('./endpoints.json', import.meta.url)
    return JSON.parse(readFileSync(url, 'utf8')) as Endpoint[]
  } catch {
    console.error('[figma-api-mcp] endpoints.json 없음 — figma_api_call 명세 검증이 비활성화됩니다.')
    return []
  }
}

export function matchEndpoint(
  endpoints: Endpoint[],
  method: string,
  path: string,
): Endpoint | undefined {
  const segments = path.split('?')[0].split('/').filter(Boolean)
  return endpoints.find((e) => {
    if (e.method !== method.toUpperCase()) return false
    const template = e.path.split('/').filter(Boolean)
    if (template.length !== segments.length) return false
    return template.every((t, i) => t.startsWith('{') || t === segments[i])
  })
}
```

Run: `npx vitest run test/endpoints.test.ts`
Expected: 4 passed

- [ ] **Step 4: figma_api_call 실패하는 테스트 작성**

`test/figma-api-call.test.ts`:
```ts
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
    expect(JSON.parse(textOf(result)).data.versions).toHaveLength(1)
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
    const client = await connect({
      cwd: '/tmp',
      client: {
        request: async () => ({ big: 'x'.repeat(100_000) }) as any,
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
  })
})
```

주의: 이 테스트는 `loadEndpoints()`가 빈 배열이면 검증이 스킵되므로, 도구 구현에서 **테스트용 엔드포인트 주입**이 가능해야 한다 → `registerFigmaApiCall(server, deps, endpoints?)` 시그니처로 주입 허용, `createServer`는 `loadEndpoints()` 결과를 넘긴다. 단 테스트의 `connect`는 `createServer`를 그대로 쓰므로, `loadEndpoints`가 실패 시 `[]`를 반환하면 위 2번 테스트가 통과하지 못한다. 해결: `createServer(deps, options?: { endpoints?: Endpoint[] })`로 옵션 추가하고, 테스트에서는 `connect`가 항상 아래 최소 명세를 주입하도록 `test/server.test.ts`의 `connect`를 수정한다:

```ts
// test/server.test.ts의 connect 수정
const TEST_ENDPOINTS = [
  { method: 'GET', path: '/v1/files/{file_key}/versions', summary: 'Get versions' },
  { method: 'GET', path: '/v1/files/{file_key}', summary: 'Get file' },
]
export async function connect(deps: Deps): Promise<Client> {
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair()
  await createServer(deps, { endpoints: TEST_ENDPOINTS }).connect(serverTransport)
  const client = new Client({ name: 'test-client', version: '0.0.0' })
  await client.connect(clientTransport)
  return client
}
```

Run: `npx vitest run test/figma-api-call.test.ts`
Expected: FAIL — `tool figma_api_call not found` 계열

- [ ] **Step 5: figma_api_call 구현**

`src/tools/figma-api-call.ts`:
```ts
import { z } from 'zod'
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { matchEndpoint, type Endpoint } from '../spec/endpoints.js'
import { ok, fail } from './helpers.js'
import type { Deps } from './deps.js'

const MAX_CHARS = 60_000

export function registerFigmaApiCall(server: McpServer, deps: Deps, endpoints: Endpoint[]): void {
  server.registerTool(
    'figma_api_call',
    {
      title: 'Figma REST API 직접 호출 (범용)',
      description:
        '전용 도구가 없는 Figma REST API 엔드포인트를 직접 호출한다. 경로는 공식 OpenAPI 명세로 검증된다. 예: GET /v1/files/{file_key}/versions',
      inputSchema: {
        method: z.enum(['GET', 'POST', 'PUT', 'DELETE']),
        path: z.string().describe('/v1/... 형태의 API 경로 (실제 값 치환된 상태)'),
        params: z.record(z.string()).optional().describe('쿼리 파라미터'),
        body: z.record(z.unknown()).optional().describe('요청 본문 (POST/PUT)'),
      },
    },
    async ({ method, path, params, body }) => {
      try {
        if (endpoints.length) {
          const matched = matchEndpoint(endpoints, method, path)
          if (!matched) {
            const candidates = endpoints
              .filter((e) => e.method === method)
              .slice(0, 15)
              .map((e) => `  ${e.method} ${e.path} — ${e.summary}`)
              .join('\n')
            return fail(
              `공식 OpenAPI 명세에 없는 경로입니다: ${method} ${path}\n같은 메서드의 사용 가능한 경로 예시:\n${candidates}`,
            )
          }
        }

        const data = await deps.client.request<unknown>(path, params, { method, body })
        const text = JSON.stringify(data)
        if (text.length > MAX_CHARS) {
          return ok({
            truncated: true,
            note: `응답이 ${text.length}자라 ${MAX_CHARS}자로 절삭했습니다. 더 좁은 조회(depth, ids 등)를 사용하세요.`,
            preview: text.slice(0, MAX_CHARS),
          })
        }
        return ok({ truncated: false, data })
      } catch (e) {
        return fail(e)
      }
    },
  )
}
```

`src/server.ts` 최종 형태:
```ts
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
```

- [ ] **Step 6: 전체 테스트 + 빌드 확인**

Run: `npx vitest run && npm run build`
Expected: 전체 passed, 빌드 성공 + `dist/spec/endpoints.json` 존재

- [ ] **Step 7: 커밋**

```bash
git add scripts/extract-spec.mjs src/spec src/tools/figma-api-call.ts src/server.ts package.json test/endpoints.test.ts test/figma-api-call.test.ts test/server.test.ts
git commit -m "feat: figma_api_call 범용 도구 + OpenAPI 명세 추출 파이프라인

Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>"
```

---

### Task 14: CI·Dependabot·README·GitHub 푸시

**Files:**
- Create: `.github/workflows/ci.yml`, `.github/dependabot.yml`, `README.md`

**Interfaces:**
- Consumes: `npm run build`, `npm test` (Task 1~13)
- Produces: push/PR 시 빌드+테스트 CI, `@figma/rest-api-spec` 주간 버전 감지 PR, 팀 온보딩 문서, GitHub 원격 저장소

- [ ] **Step 1: CI 워크플로우 작성**

`.github/workflows/ci.yml`:
```yaml
name: CI
on:
  push:
    branches: [master]
  pull_request:

jobs:
  test:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 20
          cache: npm
      - run: npm ci
      - run: npm run build
      - run: npm test
```

(`npm ci`가 `prepare`로 빌드를 실행하므로, 명세 버전업으로 타입이 깨지면 이 단계에서 실패한다 — 명세 추적의 핵심 안전장치)

- [ ] **Step 2: Dependabot 설정 작성**

`.github/dependabot.yml`:
```yaml
version: 2
updates:
  - package-ecosystem: npm
    directory: "/"
    schedule:
      interval: weekly
    labels: ["dependencies"]
    groups:
      dev-dependencies:
        dependency-type: development
```

(`@figma/rest-api-spec`은 프로덕션 의존성이라 그룹핑되지 않고 단독 PR로 온다 → 명세 업데이트가 눈에 띄게 분리됨)

- [ ] **Step 3: README 작성**

`README.md` (아래 구조와 핵심 내용을 갖출 것 — 문장은 다듬어도 됨):
```markdown
# figma-api-mcp

Figma 공식 REST API(OpenAPI 명세) 기반 자체 MCP 서버.
공식 Figma MCP의 사용량 한도 없이, 본인 PAT로 시안을 조회해 화면 단위 프론트엔드 개발에 사용한다.

## 설치 (프로젝트별)

1. 프로젝트의 `.mcp.json`에 추가:
    {
      "mcpServers": {
        "figma-api": { "command": "npx", "args": ["-y", "github:do0ik/figma-api-mcp"] }
      }
    }
2. PAT 발급: Figma > Settings > Security > Personal access tokens
   (스코프: File content read-only, Comments read)
3. 프로젝트 루트에 `.env.mcp.local` 작성: FIGMA_PAT=figd_xxx
4. `.gitignore`에 `.env.mcp.local`, `.figma-mcp/`, `figma-assets/` 추가

## 도구

| 도구 | 용도 |
| get_screen | 화면(노드) 구조를 축약 JSON으로 |
| get_screenshot | 화면을 PNG/SVG로 렌더링해 로컬 저장 |
| list_screens | 페이지별 화면 목록 (화면 레지스트리 생성용) |
| get_styles | published 스타일 → 디자인 토큰 |
| get_components | 컴포넌트 목록 |
| download_assets | 아이콘·이미지 일괄 다운로드 |
| get_comments | 디자이너 코멘트 스레드 |
| figma_api_call | 그 외 엔드포인트 직접 호출 (명세 검증) |

## 권장 워크플로우

1. (최초 1회) get_styles로 토큰 파일 생성, list_screens로 figma-screens.yaml 화면 레지스트리 생성
2. 화면 구현: "선택 항목 복사" URL 또는 레지스트리의 화면명으로 지시
   → 에이전트는 get_screen(구조) + get_screenshot(시각 확인)을 함께 사용
3. 아이콘은 download_assets로 추출

## 명세 업데이트

- Dependabot이 @figma/rest-api-spec 새 버전을 주간 감지해 PR 생성
- CI에서 타입체크+테스트가 깨지면 코드 수정 필요, 통과하면 머지만 하면 됨
- figma_api_call은 명세를 빌드 시 추출하므로 새 엔드포인트는 자동 지원

## 알려진 제약

- Variables REST API는 Figma Enterprise 전용 → get_styles는 Styles 기반
- 이미지 렌더링/파일 조회는 Figma REST API rate limit의 적용을 받음 (429 시 자동 재시도)
```

- [ ] **Step 4: 로컬 실전 스모크 테스트 (수동)**

`.env.mcp.local`에 본인 PAT를 넣고 실제 Figma 파일로 확인:

Run:
```bash
npm run build
echo '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-06-18","capabilities":{},"clientInfo":{"name":"smoke","version":"0"}}}
{"jsonrpc":"2.0","method":"notifications/initialized"}
{"jsonrpc":"2.0","id":2,"method":"tools/list"}' | node dist/index.js
```
Expected: stdout에 initialize 응답과 8개 도구가 담긴 tools/list 응답 JSON, stderr에 "[figma-api-mcp] MCP 서버 시작됨"

- [ ] **Step 5: 커밋 및 GitHub 푸시**

```bash
git add .github README.md
git commit -m "chore: CI, Dependabot, README 추가

Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>"
gh repo create do0ik/figma-api-mcp --private --source . --push
```

Expected: `https://github.com/do0ik/figma-api-mcp` 생성 및 master 푸시 완료. (공개 전환은 사용자 결정)

- [ ] **Step 6: Actions 확인**

Run: `gh run watch --repo do0ik/figma-api-mcp --exit-status || gh run list --repo do0ik/figma-api-mcp --limit 1`
Expected: CI 워크플로우 success

---

## 계획 자가 검토 결과

- **명세 커버리지**: 설계 문서의 8개 도구, 명세 파이프라인(§4), PAT(§5), 워크플로우(§6 — README·도구 hint로 반영), 에러 처리(§7 — Task 4), 테스트(§8) 모두 태스크에 매핑됨. `figma-screens.yaml` 생성 자체는 코드가 아니라 에이전트 사용 패턴이므로 README 문서화로 처리(YAGNI).
- **외부 API 가정 주의점**: `@figma/rest-api-spec`의 타입 export 이름(`GetFileNodesResponse` 등)과 npm 패키지 내 openapi.yaml 포함 여부는 설치 후 확인 필요. Task 6 Step 4와 Task 13 Step 1에 확인 지점을 명시했고, 다르면 해당 지점에서 수정한다. Figma raw 응답을 다루는 축약/도구 계층은 의도적으로 `any` 입력을 받아 명세 버전업에 관대하다.
- **타입 일관성**: `Deps`/`FigmaApi`/`ok`/`fail`/`connect`/`textOf` 시그니처가 Task 6에서 정의되고 이후 태스크가 동일하게 사용. Task 13에서 `createServer` 시그니처가 `(deps, options?)`로 확장되며 기존 호출부는 하위 호환.
