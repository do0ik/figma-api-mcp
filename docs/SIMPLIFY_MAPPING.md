# SIMPLIFY_MAPPING — `get_screen` 축약 규칙

`src/simplify.ts`의 `simplifyNode()`가 Figma REST API의 원본 노드 JSON을 어떻게
`SimplifiedNode`로 축약하는지 정리한 문서다. 원본 필드가 명세에는 있지만 축약에서
빠진 이유, 그리고 "필드가 없다"는 것 자체가 어떤 의미인지(기본값 vs 단순 생략)를
명확히 해서 v0.3.0 이전에 발생했던 정보손실 사고(`docs/FEEDBACK_2026-07-28_simplify-info-loss.md`
— stroke 축약 손실로 iOS/Android 양쪽 재작업 발생)를 재발 방지하는 것이 목적이다.

## 핵심 규칙 1 — "생략 = 기본값"

`SimplifiedNode`의 선택 필드(`?`)는 **두 가지 서로 다른 이유**로 생략될 수 있다.
어느 쪽인지 헷갈리면 잘못 구현하게 되므로, 아래 원칙을 반드시 지킨다:

1. **생략 = 명세상 기본값과 같음** (대부분의 경우). 예: `layoutSizingHorizontal`이
   없으면 `FIXED`(고정 크기)라는 뜻이지, "모른다"는 뜻이 아니다.
2. **생략 = 스펙에 default가 없어 오해석 위험이 있는 필드는 항상 노출**한다.
   예: `strokeAlign`은 스펙에 기본값이 정의되어 있지 않으므로, `strokes`가 있으면
   `strokeAlign`을 **항상** 함께 내보낸다(값이 있을 때만 생략하는 게 아니라, 조건을
   만족하면 무조건 포함).

아래 표의 "생략 규칙" 열이 이 두 경우 중 어느 쪽인지 표시한다.

## 핵심 규칙 2 — opacity는 두 곳에서 곱해진다 (주의)

`fills`/`strokes` 배열의 색상 문자열은 **paint 자체의 alpha**만 반영한다:

```ts
// src/simplify.ts — toColor(p.color, p.opacity ?? 1)
const a = (c.a ?? 1) * opacity  // opacity = paint.opacity (개별 페인트 레이어의 불투명도)
```

반면 `SimplifiedNode.opacity`는 **레이어(노드) 자체의 불투명도**로, `fills`/`strokes`
색상 문자열 계산에 전혀 반영되지 않은 별도 값이다. 즉:

> **실제 렌더링되는 최종 알파 = `fills[i]`에 이미 곱해진 `paint.color.a × paint.opacity`
> 를 다시 `node.opacity`(축약본의 `opacity` 필드)로 곱한 값이다.**

`opacity` 필드가 없으면 `node.opacity`가 기본값 1(불투명)이라는 뜻이므로 추가 곱연산이
필요 없지만, `opacity`가 노출돼 있다면 **fills/strokes 색상에 그 값을 다시 곱해야
정확한 최종 색이 나온다.** 이 이중 구조를 놓치면 반투명 레이어 위의 색이 실제보다
진하게 구현된다.

## 좌표계 — 루트 기준 상대좌표

`layout`/`renderBounds`는 **요청한 루트 노드 기준 상대좌표**다(breaking change,
v0.3.0). 절대좌표가 필요하면 `get_screen` 응답의 `origin`을 더한다:

```
절대좌표.x = simplifiedNode.layout.x + response.origin.x
절대좌표.y = simplifiedNode.layout.y + response.origin.y
```

`renderBounds`는 `absoluteRenderBounds`가 `layout`(=`absoluteBoundingBox`)과 실질적으로
다를 때만 노출된다(바깥 stroke·그림자로 실제 차지 영역이 bounding box보다 커지는 경우).
같으면 `renderBounds`를 생략하고 `layout`만으로 충분하다고 본다.

## 원본 → 축약 필드 매핑

| 원본 필드 (Figma REST API) | 축약 필드 (`SimplifiedNode`) | 생략 규칙 | 근거 |
| --- | --- | --- | --- |
| `id` | `id` | 항상 노출 | 식별자 |
| `name` | `name` | 항상 노출 | 식별자 |
| `type` | `type` | 항상 노출 | 노드 종류 판별 필수 |
| `visible` | `visible` | `true`(기본값)면 생략, `false`일 때만 노출 | 값이 없으면 보인다는 뜻 |
| `absoluteBoundingBox` | `layout` | 있으면 노출(루트 기준 상대좌표로 변환) | 레이아웃 재현의 핵심 |
| `absoluteRenderBounds` | `renderBounds` | `layout`과 값이 같으면 생략(오차 0.01 이내) | 다를 때만 "실제 차지 영역이 다르다"는 신호로 유용 |
| `layoutMode` (HORIZONTAL/VERTICAL) | `autoLayout.direction` | `NONE`이면 `autoLayout` 자체 생략 | 오토레이아웃 여부가 배치 결정 |
| `layoutMode: GRID` | **미지원** | — | 확장 후보. 아래 "알려진 한계" 참고 |
| `itemSpacing` | `autoLayout.gap` | `autoLayout`이 있으면 노출 | 자식 간 간격 |
| `paddingTop/Right/Bottom/Left` | `autoLayout.padding` (4요소 배열) | `autoLayout`이 있으면 노출(값 없으면 0) | 내부 여백 |
| `counterAxisAlignItems` | `autoLayout.align` | `autoLayout`이 있으면 노출 | 교차축 정렬 |
| `primaryAxisAlignItems` | `autoLayout.justify` | `autoLayout`이 있으면 노출 | 주축 정렬 |
| `layoutSizingHorizontal` | `layoutSizingHorizontal` | `FIXED`(기본값)면 생략 | 값이 없으면 고정 크기라는 뜻 |
| `layoutSizingVertical` | `layoutSizingVertical` | `FIXED`(기본값)면 생략 | 위와 동일 |
| `layoutGrow` | `layoutGrow` | `0`(기본값)이면 생략, `1`일 때만 노출 | 값이 없으면 늘어나지 않는다는 뜻 |
| `clipsContent` | `clipsContent` | `false`(기본값)면 생략, `true`일 때만 노출 | 값이 없으면 잘리지 않는다는 뜻 |
| `constraints` | `constraints` | 오토레이아웃 자식이면 생략 | 오토레이아웃 자식은 `layoutAlign`/`Sizing`/`Grow`가 배치를 결정하므로 `constraints`는 무의미(부모가 오토레이아웃이 아닐 때만 리사이즈 제약으로 의미 있음) |
| `fills` | `fills` (색상 문자열 배열) | 빈 배열/전부 invisible이면 생략 | "opacity 곱연산" 절 참고 |
| `strokes` | `strokes` (색상 문자열 배열) | 위와 동일 | — |
| `strokeWeight` | `strokeWeight` | `strokes`가 있고 숫자일 때 노출 | 선 두께 |
| `individualStrokeWeights` | `strokeWeights` (4면 객체) | 4면 값이 모두 같으면 생략(`strokeWeight`로 충분) | **v0.3.0 이전 정보손실 사고의 원인 필드** — 4면이 다르면 `strokeWeight` 스칼라만으로는 절대 복원 불가 |
| `strokeAlign` | `strokeAlign` | **`strokes`가 있으면 항상 노출** (기본값 없음) | 스펙에 default가 없어 생략 시 오해석 위험 — 규칙 1의 예외 사례 |
| `rectangleCornerRadii` / `cornerRadius` | `cornerRadius` (숫자 또는 배열) | `0`(기본값)이면 생략 | 4면 반경이 다르면 배열, 같으면 숫자 |
| `opacity` | `opacity` | `1`(기본값)이면 생략 | "opacity 곱연산" 절 참고 |
| `characters` | `text` | TEXT 노드일 때 노출 | — |
| `style.fontFamily` | `typography.fontFamily` | TEXT 노드일 때 노출 | — |
| `style.fontSize` | `typography.fontSize` | TEXT 노드일 때 노출 | — |
| `style.fontWeight` | `typography.fontWeight` | TEXT 노드일 때 노출 | — |
| `style.lineHeightPx` | `typography.lineHeight` | TEXT 노드일 때 노출 | 최종 px 값이라 단위 변환 불필요 |
| `style.letterSpacing` | `typography.letterSpacing` | `0`(기본값)이면 생략 | — |
| `style.textAlignHorizontal` | `typography.textAlign` | TEXT 노드일 때 노출 | — |
| `style.textAlignVertical` | `typography.textAlignVertical` | **TEXT 노드는 항상 노출** (기본값 없음) | 규칙 1의 예외 — 스펙에 default 없음 |
| `style.textAutoResize` | `typography.textAutoResize` | `NONE`(기본값)이면 생략 | 값이 없으면 자동 리사이즈 없음 |
| `componentId` | `componentId` | 있을 때만 노출(INSTANCE) | — |
| (componentId로 `components` 맵 조회) | `componentName` | 이름을 찾았을 때만 노출 | — |
| `effects` | `effects` (상세 객체 배열) | 빈 배열/전부 invisible이면 생략 | 문자열 배열이 아니라 `type`/`offset`/`radius`/`spread`/`color` 상세 객체 — `spread`는 `0`(기본값)이면 생략 |
| `children` | `children` (재귀) | 빈 배열이면 생략 | — |

## 명세에 있지만 축약하지 않는 필드 (IGNORED)

106개 필드는 `src/property-classification.ts`의 `IGNORED`에 한국어 사유와 함께
분류돼 있다. 크게 다음 범주로 나뉜다:

- **레거시/사용 중단**: `background`, `backgroundColor`, `isMaskOutline`,
  `style.lineHeightPercent` 등 — 공식 스펙에 deprecated로 명시됨
- **에디터/협업 메타데이터**: `locked`, `pluginData`, `devStatus`, `exportSettings`,
  `boundVariables`, `styles` 등 — 렌더링 결과와 무관
- **특정 노드 타입 전용(화면 설계 범위 밖)**: `CONNECTOR`/`STICKY`/`SHAPE_WITH_TEXT`
  등 FigJam류 전용 필드
- **벡터 지오메트리**: `fillGeometry`, `strokeGeometry` 등 — SVG류 path 데이터,
  LLM 텍스트 축약에 부적합. 정밀 벡터 렌더링이 필요하면 `download_assets`로 이미지 추출
- **텍스트 세부 서식**: `style.opentypeFlags`, `style.listSpacing` 등 — 저빈도 세부

### 알려진 한계 (확장 후보)

아래 필드는 **렌더링 결과에 실질적인 영향을 줄 수 있는데 현재 `simplify.ts`가
다루지 않는다.** 정밀 구현이 필요하면 반드시 `figma_api_call`로 원본을 확인할 것.
(이번 태스크는 감사 메커니즘 구축만 다루며, 아래 필드들의 축약 구현은 범위 밖이다.)

- **`rotation`** — 노드 회전각. `layout`의 bounding box만으로는 회전 여부/각도를 알 수 없다.
- **`blendMode`** — `NORMAL`이 아닌 블렌드 모드(곱하기/스크린 등)는 색 합성 결과를 크게 바꾼다.
- **`isMask`/`maskType`** — 마스킹 노드가 있으면 형제 노드의 실제 가시 영역이 완전히 달라진다.
- **`strokeDashes`** — 점선/파선 패턴. 실선과 시각적으로 크게 다르다.
- **`layoutWrap`/`counterAxisAlignContent`/`counterAxisSpacing`** — 오토레이아웃 줄바꿈(flex-wrap
  유사). 켜져 있으면 자식이 여러 줄로 배치되어 레이아웃이 크게 달라진다.
- **`layoutPositioning`** — `ABSOLUTE`면 오토레이아웃 흐름에서 이탈해 자유 배치된다.
- **`primaryAxisSizingMode`/`counterAxisSizingMode`** — 오토레이아웃 컨테이너 "자신"의
  HUG/FIXED 크기 정책(`layoutSizingHorizontal`/`Vertical`은 "자식"의 정책이라 서로 다른 정보다).
- **`minWidth`/`maxWidth`/`minHeight`/`maxHeight`** — 반응형 크기 제약. `layoutSizingVertical`
  등만으로는 알 수 없는 상한/하한.
- **`layoutMode: GRID`** 관련 12개 필드(`gridColumnCount`, `gridRowGap` 등) — `simplify.ts`의
  `isAutoLayout` 판별이 `HORIZONTAL`/`VERTICAL`만 인식해서, GRID 오토레이아웃 프레임은
  `autoLayout` 정보가 통째로 누락된다.
- **`style.textCase`/`style.textDecoration`** — 대소문자 변환, 밑줄/취소선. 렌더링된 실제
  문자열/모양이 `characters` 원본과 달라진다.
- **`style.italic`/`style.paragraphSpacing`/`style.maxLines`/`style.textTruncation`** —
  기울임, 문단 간격, 말줄임 정확도에 영향.

## 감사 테스트 (`test/node-properties-audit.test.ts`)

`npm run build`는 `scripts/extract-spec.mjs`를 실행해 `@figma/rest-api-spec` 패키지의
OpenAPI 명세에서 `Node` discriminator의 모든 노드 타입 스키마(및 `allOf`로 참조되는
상위 스키마)를 재귀 순회하며 전체 속성 목록을 뽑아 `dist/spec/node-properties.json`으로
저장한다(`TypeStyle`은 `style.*` 접두로 펼침).

`test/node-properties-audit.test.ts`는 이 목록의 모든 속성이
`src/property-classification.ts`의 `HANDLED` 또는 `IGNORED` 중 하나에 반드시 속하는지
검증한다. **명세가 갱신되어 새 노드 타입/필드가 추가되면 이 테스트가 실패**하므로,
"조용한 정보 손실"(축약본이 완결된 값처럼 보이지만 실제로는 새 필드가 누락된 상태)이
CI에서 즉시 드러난다. `dist/spec/node-properties.json`이 없으면(빌드 전 `vitest`만 단독
실행한 경우) 테스트를 건너뛰지 않고 **명시적 에러**를 던진다 — CI는 `npm run build` 뒤에
테스트를 돌리므로 문제 없다.

새 필드가 감사에 걸리면:

1. `src/simplify.ts`가 그 필드를 실제로 읽어 반영하도록 구현했다면 → `HANDLED`에 추가
2. 그렇지 않다면 → `IGNORED`에 한국어 사유와 함께 추가(렌더링에 실질 영향이 크면
   "확장 후보"라고 명시하고 이 문서의 "알려진 한계" 절에도 반영)
