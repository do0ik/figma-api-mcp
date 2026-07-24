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
      // 주의: 실제 명세의 paths 키는 이미 `/v1/...` 혹은 `/v2/...`처럼 버전 프리픽스를 포함한다
      // (예: /v1/files/{file_key}, /v2/webhooks). 여기에 다시 `/v1`을 붙이면
      // v1 경로는 `/v1/v1/...`로 중복되고 v2 경로는 `/v1/v2/...`로 잘못 프리픽스된다.
      // 따라서 명세의 경로를 그대로 사용한다(별도 프리픽스 부여 없음).
      endpoints.push({
        method: method.toUpperCase(),
        path,
        summary: item[method].summary ?? '',
      })
    }
  }
}
if (!endpoints.length) throw new Error('명세에서 엔드포인트를 하나도 추출하지 못했습니다.')

mkdirSync('dist/spec', { recursive: true })
writeFileSync('dist/spec/endpoints.json', JSON.stringify(endpoints, null, 2))
console.error(`[extract-spec] ${endpoints.length}개 엔드포인트 추출 완료 (spec v${pkgVersion})`)
