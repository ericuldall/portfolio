// WebGL probe on a throwaway canvas, so a browser without it never downloads three or logs three's context error.
// Client only; the answer is cached for the session.
let glOK = null
export function webglOK() {
  if (glOK !== null) return glOK
  try {
    const c = document.createElement('canvas'), gl = c.getContext('webgl2') || c.getContext('webgl') || c.getContext('experimental-webgl')
    if (!gl) return (glOK = false)
    const lc = gl.getExtension('WEBGL_lose_context'); if (lc) lc.loseContext()
    return (glOK = true)
  } catch (_) { return (glOK = false) }
}
