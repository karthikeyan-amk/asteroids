import * as THREE from 'three'

/** For words drawn into a scene. */
export const FONT = "900 400px 'Avenir Next Condensed', 'DIN Condensed', 'Roboto Condensed', sans-serif-condensed, 'Arial Narrow', sans-serif"

/** A star's name in capitals, lit from below by the star itself. `ratio` is its width over its height. */
export function drawName(name: string, color: THREE.Color): { texture: THREE.Texture; ratio: number } {
  const c = document.createElement('canvas'), g = c.getContext('2d')!
  const word = name.toUpperCase()
  g.font = FONT
  const m = g.measureText(word)
  c.width = Math.ceil(m.width)
  c.height = Math.ceil(m.actualBoundingBoxAscent + m.actualBoundingBoxDescent)
  const light = g.createLinearGradient(0, c.height, 0, 0)
  light.addColorStop(0, `#${color.clone().lerp(new THREE.Color(1, 1, 1), 0.35).getHexString()}`)
  light.addColorStop(0.55, '#dfe4f2')
  light.addColorStop(1, '#98a3c4')
  g.font = FONT
  g.fillStyle = light
  g.fillText(word, 0, m.actualBoundingBoxAscent)
  const texture = new THREE.CanvasTexture(c)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.anisotropy = 8
  return { texture, ratio: c.width / c.height }
}
