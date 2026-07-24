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

  // Hostname 검증: figma.com 또는 www.figma.com만 허용
  if (url.hostname !== 'figma.com' && url.hostname !== 'www.figma.com') {
    throw new Error(`Figma 도메인이 아닙니다: ${input}`)
  }

  const m = url.pathname.match(/\/(?:file|design|proto)\/([A-Za-z0-9]+)/)
  if (!m) throw new Error(`Figma 파일 URL이 아닙니다 (file/design/proto 경로 없음): ${input}`)

  const rawNodeId = url.searchParams.get('node-id')
  return {
    fileKey: m[1],
    nodeId: rawNodeId ? rawNodeId.replace(/-/g, ':') : undefined,
  }
}
