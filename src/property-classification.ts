/**
 * Figma REST API 명세(Node 유니온 + TypeStyle)의 전체 노드 속성 목록과
 * src/simplify.ts의 실제 구현을 대조하기 위한 분류표.
 *
 * - HANDLED: simplifyNode()가 실제로 읽어 SimplifiedNode에 반영하는 원본 필드.
 *   (`grep -oE '\bnode\.[a-zA-Z]+' src/simplify.ts` / `\bst\.[a-zA-Z]+`로 대조 — st는 node.style)
 * - IGNORED: 의도적으로 축약에서 제외한 필드와 그 사유. "확장 후보"라고 적힌 항목은
 *   렌더링 결과에 실질적인 영향을 줄 수 있는데 simplify.ts가 아직 다루지 않는 필드다
 *   (v0.3.0 task4 리포트의 concerns 참고, 이번 태스크에서 구현하지는 않음).
 *
 * test/node-properties-audit.test.ts가 dist/spec/node-properties.json(빌드 시 생성)의
 * 전체 속성이 이 두 집합 중 하나에 반드시 속하는지 검증한다. 명세가 갱신되어 새 필드가
 * 추가되면 이 테스트가 실패하므로, 아래 두 상수를 갱신해 분류를 확정해야 한다.
 */

/** simplify.ts가 실제로 소비하는 원본 필드 (node.* 또는 node.style.* → style.* 표기) */
export const HANDLED: Set<string> = new Set([
  'id',
  'name',
  'type',
  'visible',
  'absoluteBoundingBox',
  'absoluteRenderBounds',
  'layoutMode',
  'itemSpacing',
  'paddingTop',
  'paddingRight',
  'paddingBottom',
  'paddingLeft',
  'counterAxisAlignItems',
  'primaryAxisAlignItems',
  'layoutSizingHorizontal',
  'layoutSizingVertical',
  'layoutGrow',
  'clipsContent',
  'constraints',
  'fills',
  'strokes',
  'strokeWeight',
  'individualStrokeWeights',
  'strokeAlign',
  'rectangleCornerRadii',
  'cornerRadius',
  'opacity',
  'characters',
  'style',
  'style.fontFamily',
  'style.fontSize',
  'style.fontWeight',
  'style.lineHeightPx',
  'style.letterSpacing',
  'style.textAlignHorizontal',
  'style.textAlignVertical',
  'style.textAutoResize',
  'componentId',
  'effects',
  'children',
])

/** 명세에는 있으나 축약에서 제외한 필드 → 한국어 사유 */
export const IGNORED: Record<string, string> = {
  // --- 레거시 / 사용 중단 (스펙에 deprecated 명시) ---
  background:
    'deprecated — 프레임 배경이 단색 이상을 지원하게 되며 fills로 대체됨(스펙 명시). fills는 HANDLED.',
  backgroundColor:
    'deprecated — 스펙에 "use the fills field instead" 명시. fills는 HANDLED.',
  isMaskOutline:
    'deprecated — 스펙에 "use maskType instead" 명시. maskType 자체도 아래 별도 사유로 IGNORED.',
  'style.lineHeightPercent':
    'deprecated — 스펙에 향후 lineHeightPx/lineHeightPercentFontSize만 남을 예정이라고 명시. lineHeightPx는 HANDLED.',
  'style.lineHeightPercentFontSize':
    '위 deprecated lineHeightPercent의 보조값. lineHeightPx(HANDLED)로 이미 최종 px 값이 노출됨.',
  'style.lineHeightUnit':
    'lineHeightPx(HANDLED)가 최종 px 값을 제공하므로 단위 메타데이터는 불필요.',
  layoutVersion:
    '스펙에 "Internal property... Avoid using this value" 명시된 내부 호환용 필드.',

  // --- 에디터/협업 메타데이터 (렌더링 결과와 무관) ---
  locked: '에디터 잠금 상태 — 렌더링 결과와 무관한 편집 UI 메타데이터.',
  pluginData: '특정 플러그인 전용 데이터 — 코드 구현과 무관.',
  sharedPluginData: '플러그인 간 공유 데이터 — 코드 구현과 무관.',
  devStatus: 'Dev Mode 검토 상태 라벨 — 렌더링과 무관한 협업 메타데이터.',
  exportSettings:
    '내보내기 프리셋 설정 — 렌더링 결과에 영향 없음. 에셋 추출이 필요하면 download_assets 도구 사용.',
  boundVariables:
    '필드별 Variable 바인딩 참조 메타 — 최종 확정값은 이미 해당 필드(fills 등)에 반영되어 노출됨.',
  explicitVariableModes:
    'Variable 컬렉션의 모드 매핑 메타 — 최종 값은 각 필드에 이미 반영됨.',
  styles:
    '적용된 스타일(컬러/텍스트 스타일 등)의 ID 참조 — 최종 값은 fills/strokes/typography로 이미 펼쳐져 노출됨.',
  componentPropertyReferences:
    '필드별 컴포넌트 프로퍼티 연결 참조 메타 — 값 자체는 componentProperties/overrides 쪽에서 다뤄질 정보.',
  componentPropertyDefinitions:
    'COMPONENT/COMPONENT_SET에 정의된 프로퍼티 스키마(이름·타입·기본값) — 인스턴스 구조 관리용 메타, get_screen의 개별 화면 축약 범위 밖.',
  componentProperties:
    'INSTANCE에 적용된 컴포넌트 프로퍼티 값(텍스트/불리언/인스턴스 스위치 등) — 화면 구조 파악보다 컴포넌트 시스템 관리에 가까움. 정밀 구현 필요시 원본 확인.',
  overrides:
    'INSTANCE의 오버라이드 대상 노드 ID 목록(메타) — 실제 오버라이드된 값은 각 필드(fills/characters 등)에 이미 반영되어 노출됨.',
  isExposedInstance: '중첩 인스턴스 노출 설정 — 컴포넌트 구조 관리용 메타, 렌더링과 무관.',
  exposedInstances: '위 isExposedInstance로 노출된 하위 인스턴스 목록 — 동일 사유.',
  interactions:
    '프로토타입 인터랙션(클릭 시 다른 화면으로 이동 등) — 정적 레이아웃 렌더와 무관.',
  transitionDuration: '프로토타입 전환 애니메이션 지속시간 — 정적 렌더와 무관.',
  transitionEasing: '프로토타입 전환 애니메이션 이징 — 정적 렌더와 무관.',
  transitionNodeID: '프로토타입 전환 대상 노드 ID — 정적 렌더와 무관.',
  scrollBehavior: '프레임 리사이즈 시 스크롤 처리 방식 — 정적 레이아웃 렌더와 무관.',
  preserveRatio: '편집 UI에서 가로/세로 비율 고정 여부 — 렌더링 결과와 무관한 에디터 힌트.',
  sectionContentsHidden: 'SECTION 접기(collapse) 상태 — 캔버스 편집 UI 상태, 렌더링과 무관.',
  flowStartingPoints: 'CANVAS(페이지) 레벨 프로토타입 시작점 — 개별 노드 축약과 무관.',
  prototypeBackgrounds: 'CANVAS 레벨 프로토타입 배경 설정 — 개별 노드 축약과 무관.',
  prototypeDevice: 'CANVAS 레벨 프로토타입 기기 프리셋 — 개별 노드 축약과 무관.',
  prototypeStartNodeID: 'CANVAS 레벨 프로토타입 시작 노드 ID — 개별 노드 축약과 무관.',
  measurements: 'CANVAS 레벨 측정(measurement) 가이드 — 디자인 리뷰용, 렌더링과 무관.',

  // --- 특정 노드 타입 전용 (get_screen 주 대상인 FRAME/TEXT류 화면 구조 밖) ---
  arcData: 'ELLIPSE 전용 호(arc)/링 형태 파라미터 — 정밀 벡터 렌더링 필요시 원본 확인.',
  booleanOperation: 'BOOLEAN_OPERATION 노드의 합성 연산 종류(UNION/SUBTRACT 등) — 벡터 편집 전용 정보.',
  connectorStart: 'CONNECTOR(FigJam 커넥터) 전용 연결 시작점 — 화면 설계 노드 축약 범위 밖.',
  connectorEnd: 'CONNECTOR 전용 연결 끝점 — 위와 동일 사유.',
  connectorStartStrokeCap: 'CONNECTOR 전용 시작 화살표 모양 — 위와 동일 사유.',
  connectorEndStrokeCap: 'CONNECTOR 전용 끝 화살표 모양 — 위와 동일 사유.',
  connectorLineType: 'CONNECTOR 전용 선 형태(직선/꺾은선/곡선) — 위와 동일 사유.',
  textBackground: 'CONNECTOR 라벨 텍스트의 배경 — 위와 동일 사유.',
  shapeType: 'SHAPE_WITH_TEXT(FigJam 도형+텍스트) 전용 도형 종류 — 화면 설계 노드 축약 범위 밖.',
  authorVisible: 'STICKY(FigJam 스티키노트) 작성자 표시 여부 — 화면 설계 노드 축약 범위 밖.',

  // --- 벡터 지오메트리(전용 렌더러 필요, LLM 텍스트 축약에 부적합) ---
  fillGeometry:
    'SVG류 path 좌표 데이터 — LLM이 소비하기 어려운 형식. 정밀 벡터 렌더링이 필요하면 download_assets로 이미지 추출 권장.',
  fillOverrideTable: 'fillGeometry의 구간별 색상 오버라이드 테이블 — 위와 동일 사유.',
  strokeGeometry: 'stroke의 SVG류 path 좌표 데이터 — fillGeometry와 동일 사유.',
  strokeCap: '벡터 패스 끝 모양(둥근/사각/화살표 등) — 벡터 렌더링 세부, 위와 동일 사유.',
  strokeJoin: '벡터 패스 연결부 모양(MITER/BEVEL/ROUND) — 위와 동일 사유.',
  strokeMiterAngle: 'strokeJoin이 MITER일 때의 각도 임계값 — 위와 동일 사유.',
  strokeDashes:
    '점선/파선 패턴(대시-간격 배열). 실선과 시각적으로 크게 다른 결과를 낳는다 — 확장 후보.',
  strokesIncludedInLayout:
    '스트로크를 오토레이아웃 크기 계산에 포함할지 여부(CSS box-sizing:border-box 유사) — layout에 이미 반영된 최종 크기로 근사 가능한 미세 보정.',

  // --- 오토레이아웃(HORIZONTAL/VERTICAL) 세부 — 일부는 렌더링 영향이 커 확장 후보 ---
  layoutAlign:
    '구버전 정렬 필드(스펙 설명 비어있음, 하위호환용) — layoutSizingHorizontal/Vertical·constraints로 대체 표현됨.',
  layoutGrids: '레이어에 첨부된 디자인 가이드용 레이아웃 그리드 — 렌더링 결과에 영향 없음(디자인 시안 참고용).',
  layoutWrap:
    '오토레이아웃 줄바꿈(flex-wrap 유사) 활성 여부. 켜져 있으면 자식이 여러 줄로 배치되어 레이아웃이 크게 달라진다 — 확장 후보.',
  counterAxisAlignContent:
    'layoutWrap 활성 시 줄바꿈된 트랙들의 정렬 — layoutWrap과 함께 다뤄야 할 확장 후보.',
  counterAxisSpacing:
    'layoutWrap 활성 시 줄바꿈된 트랙 간 간격 — layoutWrap과 함께 다뤄야 할 확장 후보.',
  primaryAxisSizingMode:
    '오토레이아웃 컨테이너 자신의 주축 크기 정책(HUG/FIXED). layoutSizingHorizontal/Vertical(HANDLED)은 "자식"의 정책이라 컨테이너 자신의 정책은 별도 정보 — 확장 후보.',
  counterAxisSizingMode:
    '오토레이아웃 컨테이너 자신의 교차축 크기 정책(HUG/FIXED) — 위와 동일 사유로 확장 후보.',
  layoutPositioning:
    'ABSOLUTE 지정 시 오토레이아웃 흐름에서 이탈해 자유 배치된다. 자식이 자동 배치된다는 가정을 깨뜨릴 수 있음 — 확장 후보.',
  itemReverseZIndex: '레이어 그리기 순서를 역전할지 여부 — 대부분 false인 특수 케이스, 시각적 영향은 제한적(z-order만 변경).',
  maxHeight:
    '오토레이아웃 자식의 반응형 크기 상한 — layoutSizingVertical(FILL/HUG)만으로는 알 수 없는 반응형 제약. 확장 후보.',
  maxWidth: '반응형 크기 상한(가로) — maxHeight와 동일 사유로 확장 후보.',
  minHeight: '반응형 크기 하한(세로) — maxHeight와 동일 사유로 확장 후보.',
  minWidth: '반응형 크기 하한(가로) — maxHeight와 동일 사유로 확장 후보.',
  overflowDirection:
    '스크롤 가능 방향(가로/세로/양방향) — clipsContent(HANDLED)와 연계되는 세부, 스크롤 동작 재현이 필요할 때만 의미 있음.',
  isFixed: '부모가 스크롤될 때 함께 고정될지 여부(스크롤 프레임 전용) — 정적 레이아웃 렌더와 무관.',

  // --- GRID 오토레이아웃(layoutMode: GRID) — simplify.ts 미지원, 통째로 확장 후보 ---
  gridChildHorizontalAlign:
    'GRID 오토레이아웃 자식의 가로 정렬 — simplify.ts의 isAutoLayout 판별은 HORIZONTAL/VERTICAL만 인식하고 GRID는 인식하지 못해 관련 필드가 전혀 축약되지 않는다. 확장 후보(GRID 지원 자체가 없음).',
  gridChildVerticalAlign: 'GRID 오토레이아웃 자식의 세로 정렬 — 위와 동일 사유(GRID 미지원), 확장 후보.',
  gridColumnAnchorIndex: 'GRID 오토레이아웃 자식이 위치한 시작 열 인덱스 — 위와 동일 사유, 확장 후보.',
  gridColumnCount: 'GRID 오토레이아웃 프레임의 열 개수 — 위와 동일 사유, 확장 후보.',
  gridColumnGap: 'GRID 오토레이아웃 프레임의 열 간격 — 위와 동일 사유, 확장 후보.',
  gridColumnSpan: 'GRID 오토레이아웃 자식이 차지하는 열 개수 — 위와 동일 사유, 확장 후보.',
  gridColumnsSizing: 'GRID 오토레이아웃 프레임의 열 크기 정책(FIXED/AUTO 등) — 위와 동일 사유, 확장 후보.',
  gridRowAnchorIndex: 'GRID 오토레이아웃 자식이 위치한 시작 행 인덱스 — 위와 동일 사유, 확장 후보.',
  gridRowCount: 'GRID 오토레이아웃 프레임의 행 개수 — 위와 동일 사유, 확장 후보.',
  gridRowGap: 'GRID 오토레이아웃 프레임의 행 간격 — 위와 동일 사유, 확장 후보.',
  gridRowSpan: 'GRID 오토레이아웃 자식이 차지하는 행 개수 — 위와 동일 사유, 확장 후보.',
  gridRowsSizing: 'GRID 오토레이아웃 프레임의 행 크기 정책 — 위와 동일 사유, 확장 후보.',

  // --- 변형(transform) ---
  rotation:
    '노드 회전각(도 단위). 회전된 요소는 layout의 bounding box만으로는 원래 각도를 알 수 없어 실제 렌더링과 크게 달라질 수 있다 — 확장 후보.',
  relativeTransform:
    'rotation을 포함한 2D 변형 행렬 원본 표현 — rotation(위 항목)이 통상적인 대표값을 제공하며, rotation 미지원 문제와 동일 맥락.',
  size:
    '노드의 로컬 width/height — absoluteBoundingBox(HANDLED, layout으로 노출)가 이미 세계 좌표계 기준 최종 크기를 제공하므로 중복.',

  // --- 마스킹 / 블렌드 모드 ---
  isMask:
    '이 노드가 뒤에 그려진 형제 노드들을 마스킹(클리핑)하는지 여부. 마스크 노드가 있으면 형제의 실제 가시 영역이 완전히 달라진다 — 확장 후보.',
  maskType: 'isMask가 true일 때의 마스크 방식(ALPHA/VECTOR/LUMINANCE) — isMask 확장 시 함께 필요, 확장 후보.',
  blendMode:
    'NORMAL이 아닌 블렌드 모드(곱하기/스크린/오버레이 등)는 색 합성 결과를 크게 바꾼다 — 확장 후보.',
  cornerSmoothing:
    '코너를 얼마나 매끄럽게(iOS 스타일 squircle) 처리할지의 비율(0~1, 기본 0=완전 원형) — 시각적 미세조정, 대부분 0.',

  // --- 텍스트(TypeStyle) 세부 ---
  'style.fontPostScriptName': '폰트의 PostScript 식별자 — fontFamily(HANDLED)로 실무상 폰트 특정에 충분.',
  'style.fontStyle': 'Bold/Italic 등 시각적 강조를 설명하는 문자열 — fontWeight(HANDLED)와 style.italic으로 대부분 커버.',
  'style.italic':
    '기울임(이탤릭) 여부. 렌더링에 직접 영향을 주는 시각 속성이나 별도 노출하지 않음 — 확장 후보.',
  'style.hyperlink': '텍스트에 걸린 하이퍼링크(URL/프레임 이동) — 정적 레이아웃 렌더와 무관, 실제 링크 동작 재현이 필요할 때만 의미.',
  'style.isOverrideOverTextStyle':
    '텍스트 스타일 오버라이드 여부 플래그(메타) — 오버라이드된 실제 값(semanticWeight 등)이 본질, 플래그 자체는 불필요.',
  'style.semanticWeight': '스타일 오버라이드 시 원본 텍스트 스타일 대비 상대적 굵기 표현 — fontWeight(HANDLED) 값 자체로 충분.',
  'style.semanticItalic': '스타일 오버라이드 시 원본 대비 상대적 기울임 표현 — style.italic과 동일 맥락, 낮은 우선순위.',
  'style.listSpacing': '리스트 항목 간격(px) — 리스트 서식이 아닌 일반 텍스트에서는 0.',
  'style.paragraphSpacing':
    '문단 간 간격(px). 여러 문단으로 구성된 텍스트에서 시각적 차이를 만든다 — 확장 후보.',
  'style.paragraphIndent': '문단 들여쓰기(px) — paragraphSpacing과 유사한 맥락이나 상대적으로 드묾.',
  'style.opentypeFlags': 'OpenType 폰트 기능 플래그(합자 등 on/off 맵) — 세부 타이포그래피, 대부분 폰트 렌더러가 기본 처리.',
  'style.maxLines':
    'textTruncation:"ENDING" 설정 시 최대 줄 수 — style.textAutoResize(HANDLED)의 TRUNCATE와 연계된 세부. 확장 후보.',
  'style.textTruncation':
    '말줄임 처리 방식 — style.textAutoResize와 함께 텍스트 오버플로 처리 결과에 영향. 확장 후보.',
  'style.textCase':
    '대소문자 변환(UPPER/LOWER/TITLE 등). 렌더링된 실제 문자열이 characters 원본과 달라진다 — 확장 후보.',
  'style.textDecoration':
    '밑줄/취소선 등 텍스트 장식. 렌더링 결과에 직접적인 시각 차이를 만든다 — 확장 후보.',
  'style.fills':
    '텍스트 문자에 적용된 fill — 대부분 노드 레벨 fills(HANDLED)와 동일한 값을 반복한다. 문자 단위로 다른 경우는 characterStyleOverrides 영역.',
  'style.boundVariables': '텍스트 스타일 필드의 Variable 바인딩 메타 — 위 boundVariables와 동일 사유.',
  characterStyleOverrides:
    '텍스트 문자 단위 스타일 오버라이드 인덱스(예: 일부만 굵게) — "노드당 단일 typography"를 가정하는 축약 원칙과 상충. 정밀 구현 필요시 원본 확인.',
  styleOverrideTable: 'characterStyleOverrides가 참조하는 오버라이드 스타일 테이블 — 위와 동일 사유.',
  lineIndentations: 'TEXT 노드의 줄 단위 들여쓰기(리스트 서식) — 목록 스타일 정밀 재현 필요시 원본 확인.',
  lineTypes: 'TEXT 노드의 줄 단위 타입(순서/비순서 목록 등) — 위와 동일 사유.',
}
