export function benchmark(renderer) {
  const samples = []
  const gl = renderer.getContext()
  const ext = gl.getExtension('WEBGL_debug_renderer_info')
  return function frame(time) {
    if (samples.length >= 101) return
    samples.push(time)
    if (samples.length < 101) return
    const { calls, triangles } = renderer.info.render
    const deltas = samples
      .slice(11)
      .map((x, i) => x - samples[i + 10])
      .sort((a, b) => a - b)
    console.log(
      JSON.stringify({
        device: ext && gl.getParameter(ext.UNMASKED_RENDERER_WEBGL),
        width: gl.drawingBufferWidth,
        height: gl.drawingBufferHeight,
        calls,
        triangles,
        fps: 90000 / (samples[100] - samples[10]),
        medianMs: deltas[45],
        p95Ms: deltas[85],
      }),
    )
  }
}
