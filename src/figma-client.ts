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
  /** 429 Retry-After 대기 시간 상한(ms). 이를 초과하면 재시도하지 않고 즉시 에러를 던진다. 기본 30_000ms. */
  maxRetryAfterMs?: number
}

const defaultSleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms))

export class FigmaClient {
  private baseUrl: string
  private maxRetries: number
  private sleep: (ms: number) => Promise<void>
  private maxRetryAfterMs: number

  constructor(private opts: FigmaClientOptions) {
    this.baseUrl = opts.baseUrl ?? 'https://api.figma.com'
    this.maxRetries = opts.maxRetries ?? 3
    this.sleep = opts.sleep ?? defaultSleep
    this.maxRetryAfterMs = opts.maxRetryAfterMs ?? 30_000
  }

  async request<T>(
    path: string,
    params?: Record<string, string | number | undefined>,
    init?: { method?: string; body?: unknown },
  ): Promise<T> {
    const token = typeof this.opts.token === 'function' ? this.opts.token() : this.opts.token
    const url = new URL(this.baseUrl + path)
    if (url.host !== new URL(this.baseUrl).host) {
      throw new FigmaError(400, `허용되지 않은 호스트로의 요청입니다: ${url.host}`)
    }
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

        if (waitMs > this.maxRetryAfterMs) {
          throw new FigmaError(
            429,
            `Figma API 사용량 한도 초과. ${Math.ceil(waitMs / 1000)}초(약 ${(waitMs / 3_600_000).toFixed(1)}시간) 후 재시도 가능합니다. 플랜 티어 한도일 수 있으니 https://www.figma.com/developers/api#rate-limits 를 확인하세요.`,
          )
        }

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
