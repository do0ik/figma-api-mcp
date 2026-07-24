# Figma API MCP 서버 설계

- 작성일: 2026-07-24
- 저장소: `do0ik/figma-api-mcp` (개인 GitHub 계정, 로컬 경로 `Projects/8around/figma-api-mcp`)
- 상태: 설계 승인 대기

## 1. 배경과 목표

디자이너가 Figma에 정리한 시안을 기반으로 에이전트(Claude Code 등)가 프론트엔드
화면을 구현한다. Figma 공식 MCP는 플랜별 사용량 한도가 있어 배제하고, Figma
공식 REST API를 직접 호출하는 자체 MCP 서버를 만든다.

핵심 요구사항:

1. **공식 명세 기반**: Figma가 공개하는 공식 OpenAPI 명세를 소스로 제작한다.
2. **명세 추적**: 공식 명세가 업데이트되면 MCP도 업데이트할 수 있는 파이프라인을 갖춘다.
3. **사용자별 PAT**: Figma Personal Access Token은 사용자별로 관리하며 git에 커밋하지 않는다.
4. **화면 단위 개발 지원**: "선택 항목 복사"로 얻은 URL(node-id 포함)로 특정 화면을
   지시하는 현행 워크플로우를 그대로 지원하되, 더 효율적인 사용 패턴을 함께 제공한다.

## 2. 기술 스택

| 항목 | 선택 | 이유 |
|---|---|---|
| 언어/런타임 | TypeScript, Node 20+ | 공식 명세가 npm `@figma/rest-api-spec`으로 TS 타입까지 배포됨. MCP SDK 생태계도 TS가 가장 성숙 |
| MCP 프레임워크 | `@modelcontextprotocol/sdk` (stdio 서버) | 표준 SDK |
| API 명세/타입 | `@figma/rest-api-spec` | Figma 공식 OpenAPI 명세 + TypeScript 타입. "공식 명세 기반 제작"을 코드 수준에서 강제 |
| HTTP | Node 내장 `fetch` | 의존성 최소화. 인증은 `X-Figma-Token` 헤더 |
| 배포 | GitHub 레포에서 `npx -y github:do0ik/figma-api-mcp` | 팀원은 clone 없이 `.mcp.json` 등록만으로 사용. private 레포인 경우 각 사용자 GitHub 인증 필요 |

## 3. 도구 구성 (하이브리드)

핵심 큐레이션 도구 7개 + 범용 도구 1개. **모든 도구는 Figma URL을 그대로 입력받아
`fileKey`와 `node-id`를 자동 파싱한다** (`node-id=1-273` → API용 `1:273` 변환 포함).
fileKey/nodeId를 직접 넘기는 것도 허용한다.

| 도구 | 역할 | 주 사용 엔드포인트 |
|---|---|---|
| `get_screen` | 노드 구조를 에이전트 친화적으로 **축약한 JSON** 반환: 레이아웃(오토레이아웃/절대좌표), 크기, 색상, 타이포, 텍스트 내용, 컴포넌트 인스턴스 정보. 원본 JSON의 불필요 필드(벡터 geometry 등)는 제거 | `GET /v1/files/:key/nodes?ids=&depth=` |
| `get_screenshot` | 노드를 PNG/SVG로 렌더링, 로컬 파일로 저장 후 경로 반환 → 에이전트가 시안을 이미지로 직접 확인 | `GET /v1/images/:key` |
| `list_screens` | 페이지의 최상위 프레임 목록(화면명 + node-id) 반환. 화면 레지스트리 생성의 기반 | `GET /v1/files/:key?depth=2` |
| `get_styles` | 파일의 색상/텍스트/이펙트 스타일을 디자인 토큰 형태로 추출 | `GET /v1/files/:key/styles` 등 |
| `get_components` | 컴포넌트/컴포넌트셋 목록과 속성(variants) 조회 | `GET /v1/files/:key/components` |
| `download_assets` | 아이콘·이미지를 SVG/PNG(1x~3x)로 일괄 다운로드 | `GET /v1/images/:key`, image fills |
| `get_comments` | 디자이너 댓글 조회(시안 내 주석·지시사항 반영용) | `GET /v1/files/:key/comments` |
| `figma_api_call` | 그 외 모든 엔드포인트 커버. 번들된 OpenAPI 명세로 경로·메서드·파라미터를 검증 후 호출. 응답이 크면 자동 절삭(절삭 사실 명시) | 전체 |

설계 원칙:

- **축약이 핵심 가치**: Figma 원본 응답은 수 MB에 달하므로, 에이전트 컨텍스트에
  맞게 요약·가공하는 계층이 이 MCP의 존재 이유다.
- 파일 전체(`GET /v1/files/:key`)를 통으로 받는 도구는 만들지 않는다. 항상 노드
  단위 + `depth` 제한으로 조회한다 (`list_screens`는 `depth=2` 예외).

### 알려진 제약

- **Variables REST API는 Figma Enterprise 플랜 전용.** Enterprise가 아니면
  `get_styles`(Styles 기반)로 토큰을 추출한다. 추후 Enterprise 전환 시
  `figma_api_call` 또는 전용 도구로 Variables를 사용할 수 있게 구조를 열어둔다.

## 4. 명세 업데이트 파이프라인

1. `@figma/rest-api-spec`을 일반 의존성으로 고정한다.
2. **Renovate**(또는 Dependabot)가 신규 버전 감지 시 자동 PR 생성.
3. CI(GitHub Actions)에서 `tsc` 타입 체크 + 도구별 계약 테스트 실행.
   - 명세 변경이 기존 코드와 충돌하면 **빌드 실패로 즉시 드러남** → 수정 후 머지.
   - 통과하면 머지만으로 업데이트 완료.
4. `figma_api_call`은 명세를 런타임에 읽어 검증하므로 **새 엔드포인트는 코드 수정
   없이 자동 사용 가능**하다.

## 5. PAT 관리

- 팀 기존 컨벤션에 따라 각 사용자가 **`.env.mcp.local`** 파일에 `FIGMA_PAT=...`를 작성한다.
- MCP 서버는 시작 시 실행 위치(프로젝트 루트)의 `.env.mcp.local`을 읽는다.
  환경변수 `FIGMA_PAT`가 이미 설정돼 있으면 그것을 우선한다.
- 레포에는 `.env.mcp.local.example` 템플릿과 토큰 발급 가이드(README)만 커밋한다.
  `.gitignore`에 `.env.mcp.local`을 포함한다.
- 토큰 누락/무효 시 도구 호출은 발급 방법 안내를 포함한 명확한 에러를 반환한다.
- 소비 측 프로젝트의 `.mcp.json` 등록 예시:

```json
{
  "mcpServers": {
    "figma-api": {
      "command": "npx",
      "args": ["-y", "github:do0ik/figma-api-mcp"]
    }
  }
}
```

## 6. 화면 단위 개발 워크플로우

현행 "선택 항목 복사 링크 붙여넣기" 방식은 node-id가 정확해 그대로 유지·지원한다
(URL 자동 파싱). 여기에 다음을 추가로 제공한다:

1. **화면 레지스트리**: 프론트 레포에 `figma-screens.yaml`(화면명 → fileKey/nodeId
   매핑)을 두고 `list_screens`로 생성·갱신한다. 이후 "로그인 화면 시안대로 구현"
   같은 자연어 지시가 가능해지고 PR·이슈에서 재참조가 쉬워진다. 디자이너와는
   프레임 네이밍 규칙만 합의하면 된다.
2. **스크린샷 + 구조 JSON 이중 제공**: 에이전트가 이미지로 시각 맥락을 잡고 JSON으로
   정확한 수치를 읽도록, `get_screen` 응답에 `get_screenshot` 병행 사용을 안내하는
   힌트를 포함한다.
3. **디자인 토큰 선행 동기화**: 화면 작업 전 `get_styles`로 토큰 파일을 생성해
   하드코딩 대신 공통 토큰을 참조하게 한다.

## 7. 에러 처리·성능

- **429 rate limit**: `Retry-After` 헤더 존중 + 지수 백오프(최대 재시도 횟수 제한),
  재시도 초과 시 에이전트에게 대기 안내 에러 반환.
- **4xx**: Figma 에러 메시지를 그대로 전달하되, 401/403은 PAT 문제로 안내.
- **대형 응답**: 노드 단위 + `depth` 제한 + 필드 축약. `figma_api_call`은 응답
  크기 상한 초과 시 절삭하고 절삭 사실을 응답에 명시.

## 8. 테스트

- 실제 API 응답을 저장한 fixture 기반 단위 테스트 (축약 로직 검증 중심).
- `@figma/rest-api-spec` 타입과의 계약 테스트 — 명세 버전업 시 회귀 감지.
- URL 파싱(`node-id` 변환 포함) 엣지 케이스 테스트.

## 9. 프로젝트 구조 (예상)

```
figma-api-mcp/
├── src/
│   ├── index.ts            # MCP 서버 엔트리 (stdio)
│   ├── figma-client.ts     # REST 클라이언트 (인증, 재시도, rate limit)
│   ├── url.ts              # Figma URL → fileKey/nodeId 파싱
│   ├── simplify.ts         # 노드 트리 축약 로직 (핵심)
│   ├── tools/              # 도구별 구현 (도구당 1파일)
│   └── spec/               # OpenAPI 명세 로드·검증 (figma_api_call용)
├── test/
├── docs/superpowers/specs/ # 본 설계 문서
├── .env.mcp.local.example
├── .github/workflows/ci.yml
└── renovate.json
```
