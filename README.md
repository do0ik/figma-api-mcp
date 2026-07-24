# figma-api-mcp

Figma 공식 REST API(OpenAPI 명세) 기반 자체 MCP 서버입니다.
공식 Figma MCP의 사용량 한도에 얽매이지 않고, 본인의 Personal Access Token(PAT)으로 시안을 조회하여 화면 단위 프론트엔드 개발에 활용할 수 있습니다.

## 설치 (프로젝트별)

1. 프로젝트의 `.mcp.json`에 다음을 추가합니다.

   ```json
   {
     "mcpServers": {
       "figma-api": { "command": "npx", "args": ["-y", "github:do0ik/figma-api-mcp"] }
     }
   }
   ```

2. PAT를 발급합니다: Figma > Settings > Security > Personal access tokens
   (필요 스코프: `File content` read-only, `Comments` read)
3. 프로젝트 루트에 `.env.mcp.local` 파일을 만들고 아래처럼 작성합니다.

   ```
   FIGMA_PAT=figd_xxx
   ```

4. `.gitignore`에 `.env.mcp.local`, `.figma-mcp/`, `figma-assets/`를 추가해 토큰과 생성 산출물이 커밋되지 않도록 합니다.

토큰은 도구 호출 시점에 지연 로딩되므로, `.env.mcp.local`이 없어도 서버 자체는 정상적으로 뜨고 `initialize`/`tools/list`에 응답합니다. 실제 Figma API를 호출하는 도구를 쓸 때만 토큰이 필요합니다.

## 도구

| 도구 | 용도 |
| --- | --- |
| `get_screen` | 화면(노드) 구조를 축약 JSON으로 조회 |
| `get_screenshot` | 화면을 PNG/SVG로 렌더링해 로컬에 저장 |
| `list_screens` | 페이지별 화면 목록 조회 (화면 레지스트리 생성용) |
| `get_styles` | published 스타일을 디자인 토큰으로 변환 |
| `get_components` | 컴포넌트 목록 조회 |
| `download_assets` | 아이콘·이미지를 일괄 다운로드 |
| `get_comments` | 디자이너 코멘트 스레드 조회 |
| `figma_api_call` | 그 외 엔드포인트를 명세 기반으로 직접 호출 |

## 권장 워크플로우

1. (최초 1회) `get_styles`로 디자인 토큰 파일을 생성하고, `list_screens`로 `figma-screens.yaml` 화면 레지스트리를 만듭니다.
2. 화면을 구현할 때는 Figma의 "선택 항목 복사" URL이나 레지스트리의 화면명으로 에이전트에게 지시합니다.
   에이전트는 `get_screen`(구조 파악)과 `get_screenshot`(시각 확인)을 함께 사용합니다.
3. 아이콘·이미지는 `download_assets`로 추출합니다.

## 명세 업데이트

- Dependabot이 매주 `@figma/rest-api-spec`의 새 버전을 감지해 PR을 생성합니다.
- CI에서 타입체크와 테스트가 깨지면 코드 수정이 필요하고, 통과하면 그대로 머지하면 됩니다.
- `figma_api_call`은 빌드 시점에 명세를 추출해 사용하므로, 새로 추가된 엔드포인트도 별도 코드 변경 없이 지원됩니다.

## 알려진 제약

- Variables REST API는 Figma Enterprise 플랜 전용이라, `get_styles`는 Styles API 기반으로 동작합니다.
- 이미지 렌더링·파일 조회는 Figma REST API의 rate limit 적용을 받습니다 (429 응답 시 자동 재시도).
