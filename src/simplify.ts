export interface SimplifiedNode {
  id: string
  name: string
  type: string
  visible?: false
  text?: string

  /** 루트 노드 기준 상대좌표 (breaking change). 절대좌표 복원: layout.x + response.origin.x */
  layout?: { x: number; y: number; width: number; height: number }
  /** absoluteRenderBounds가 layout과 다를 때만 노출 (바깥 stroke/그림자로 실제 차지 영역이 다름) */
  renderBounds?: { x: number; y: number; width: number; height: number }

  autoLayout?: {
    direction: 'horizontal' | 'vertical'
    gap?: number
    padding?: [number, number, number, number]
    align?: string
    justify?: string
  }
  /** FIXED(기본값)일 때 생략 */
  layoutSizingHorizontal?: 'HUG' | 'FILL'
  layoutSizingVertical?: 'HUG' | 'FILL'
  /** 0(기본값)일 때 생략 */
  layoutGrow?: 1

  /** true일 때만 노출 */
  clipsContent?: true

  fills?: string[]
  strokes?: string[]
  strokeWeight?: number
  /** individualStrokeWeights의 4면 값이 다를 때만 노출 */
  strokeWeights?: { top: number; right: number; bottom: number; left: number }
  /** strokes가 있으면 항상 노출 (스펙에 default 없음 — 생략 시 오해석 위험) */
  strokeAlign?: 'INSIDE' | 'OUTSIDE' | 'CENTER'

  cornerRadius?: number | number[]
  opacity?: number

  /** 오토레이아웃 자식이 아닐 때만 노출 (자식이면 layoutAlign/Sizing/Grow가 배치 결정) */
  constraints?: { horizontal: string; vertical: string }

  typography?: {
    fontFamily?: string
    fontSize?: number
    fontWeight?: number
    lineHeight?: number
    letterSpacing?: number
    textAlign?: string
    /** TEXT 노드는 항상 노출 (스펙에 default 없음) */
    textAlignVertical?: string
    /** NONE(기본값)이면 생략 */
    textAutoResize?: 'WIDTH_AND_HEIGHT' | 'HEIGHT' | 'TRUNCATE'
  }

  /** 기존 문자열 배열 대체 — 상세 객체 배열 */
  effects?: Array<{
    type: string
    offset?: { x: number; y: number }
    radius?: number
    /** 0(기본값)이면 생략 */
    spread?: number
    color?: string
  }>

  componentId?: string
  componentName?: string
  children?: SimplifiedNode[]
}

export interface SimplifyContext {
  originX?: number
  originY?: number
  parentAutoLayout?: boolean
}

type Rect = { x: number; y: number; width: number; height: number }

function toRect(r: Rect, ctx: SimplifyContext): Rect {
  return { x: r.x - (ctx.originX ?? 0), y: r.y - (ctx.originY ?? 0), width: r.width, height: r.height }
}

function boundsDiffer(a: Rect, b: Rect, eps = 0.01): boolean {
  return (
    Math.abs(a.x - b.x) >= eps ||
    Math.abs(a.y - b.y) >= eps ||
    Math.abs(a.width - b.width) >= eps ||
    Math.abs(a.height - b.height) >= eps
  )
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

export function paints(list?: any[]): string[] | undefined {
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

function simplifyEffect(e: any): NonNullable<SimplifiedNode['effects']>[number] {
  const type = String(e.type).toLowerCase()
  if (e.type === 'DROP_SHADOW' || e.type === 'INNER_SHADOW') {
    return {
      type,
      offset: e.offset ? { x: e.offset.x, y: e.offset.y } : undefined,
      radius: e.radius,
      spread: e.spread || undefined, // 0은 기본값이므로 생략
      color: e.color ? toColor(e.color) : undefined,
    }
  }
  if (e.type === 'LAYER_BLUR' || e.type === 'BACKGROUND_BLUR') return { type, radius: e.radius }
  return { type }
}

export function simplifyNode(
  node: any,
  componentNames: Record<string, string> = {},
  ctx: SimplifyContext = {},
): SimplifiedNode {
  const s: SimplifiedNode = { id: node.id, name: node.name, type: node.type }

  if (node.visible === false) s.visible = false

  if (node.absoluteBoundingBox) {
    s.layout = toRect(node.absoluteBoundingBox, ctx)
    if (node.absoluteRenderBounds) {
      const rb = toRect(node.absoluteRenderBounds, ctx)
      if (boundsDiffer(rb, s.layout)) s.renderBounds = rb
    }
  }

  const isAutoLayout = node.layoutMode === 'HORIZONTAL' || node.layoutMode === 'VERTICAL'
  if (isAutoLayout) {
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

  if (node.layoutSizingHorizontal && node.layoutSizingHorizontal !== 'FIXED') {
    s.layoutSizingHorizontal = node.layoutSizingHorizontal
  }
  if (node.layoutSizingVertical && node.layoutSizingVertical !== 'FIXED') {
    s.layoutSizingVertical = node.layoutSizingVertical
  }
  if (node.layoutGrow === 1) s.layoutGrow = 1
  if (node.clipsContent === true) s.clipsContent = true
  if (!ctx.parentAutoLayout && node.constraints) {
    s.constraints = { horizontal: node.constraints.horizontal, vertical: node.constraints.vertical }
  }

  s.fills = paints(node.fills)
  s.strokes = paints(node.strokes)
  if (s.strokes) {
    if (typeof node.strokeWeight === 'number') s.strokeWeight = node.strokeWeight
    const w = node.individualStrokeWeights
    if (w && !(w.top === w.right && w.right === w.bottom && w.bottom === w.left)) {
      s.strokeWeights = { top: w.top, right: w.right, bottom: w.bottom, left: w.left }
    }
    if (node.strokeAlign) s.strokeAlign = node.strokeAlign
  }

  if (Array.isArray(node.rectangleCornerRadii) && node.rectangleCornerRadii.length) s.cornerRadius = node.rectangleCornerRadii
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
      letterSpacing: st.letterSpacing || undefined, // 0은 기본값이므로 생략 (축약 원칙)
      textAlign: st.textAlignHorizontal,
      textAlignVertical: st.textAlignVertical,
      textAutoResize: st.textAutoResize && st.textAutoResize !== 'NONE' ? st.textAutoResize : undefined,
    }
  }

  if (node.componentId) {
    s.componentId = node.componentId
    const name = componentNames[node.componentId]
    if (name) s.componentName = name
  }

  if (Array.isArray(node.effects) && node.effects.length) {
    const effects = node.effects.filter((e: any) => e.visible !== false).map(simplifyEffect)
    if (effects.length) s.effects = effects
  }

  if (Array.isArray(node.children) && node.children.length) {
    const childCtx: SimplifyContext = { ...ctx, parentAutoLayout: isAutoLayout }
    s.children = node.children.map((c: any) => simplifyNode(c, componentNames, childCtx))
  }

  return s
}
