import type * as THREE from 'three'

/** The free part of the window between the words, in pixels from the top. */
export interface Band { top: number; bottom: number }

/** Whether the window is as small as a phone's, either way up. */
export const small = (w: number, h: number) => h <= 480 || w <= 600

/**
 * Moves the picture into the free part of the window, and shrinks it if it must.
 * What matters in it lies between `from` and `to`, as fractions of the height.
 */
export function fit(camera: THREE.PerspectiveCamera, w: number, h: number, band: Band | null, from: number, to: number) {
  if (!band) camera.clearViewOffset()
  else {
    const k = Math.min(1, Math.max(0.45, (band.bottom - band.top) / ((to - from) * h)))
    camera.setViewOffset(w * k, h * k, (w * k - w) / 2, (from + to) / 2 * h * k - (band.top + band.bottom) / 2, w, h)
  }
  camera.updateProjectionMatrix()
}
