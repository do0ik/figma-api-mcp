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
