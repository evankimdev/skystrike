// Short original noise bursts. One reusable buffer, no downloaded audio.
export function combatInput(canvas) {
  let audio, noise
  const input = { fire: false, launch: false }
  function unlock() {
    if (!window.AudioContext) return
    if (!audio) {
      audio = new AudioContext()
      noise = audio.createBuffer(1, audio.sampleRate * 2, audio.sampleRate)
      const wave = noise.getChannelData(0)
      for (let i = 0; i < wave.length; i++) wave[i] = Math.random() * 2 - 1
    }
    if (audio.state === 'suspended') audio.resume()
  }
  canvas.addEventListener('mousedown', (e) => {
    unlock()
    if (e.button === 0) input.fire = true
    if (e.button === 2) input.launch = true
  })
  const clear = () => {
    input.fire = input.launch = false
  }
  window.addEventListener('mouseup', (e) => {
    if (e.button === 0) input.fire = false
  })
  window.addEventListener('blur', clear)
  document.addEventListener('pointerlockchange', () => {
    if (!document.pointerLockElement) clear()
  })
  return {
    input,
    play(kind, distance) {
      const preset = tones[kind]
      if (!audio || !preset || distance > 2600) return
      const [duration, level, cutoff, hz] = preset
      const now = audio.currentTime
      const gain = audio.createGain(),
        filter = audio.createBiquadFilter(),
        source = audio.createBufferSource(),
        body = audio.createOscillator()
      source.buffer = noise
      filter.frequency.setValueAtTime(cutoff, now)
      filter.frequency.exponentialRampToValueAtTime(110, now + duration)
      gain.gain.setValueAtTime(level / (1 + distance / 180), now)
      gain.gain.exponentialRampToValueAtTime(0.0001, now + duration)
      body.frequency.setValueAtTime(hz, now)
      body.frequency.exponentialRampToValueAtTime(32, now + duration)
      source.connect(filter).connect(gain)
      body.connect(gain)
      gain.connect(audio.destination)
      source.start(now, Math.random() * 0.3, duration)
      body.start(now)
      body.stop(now + duration)
    },
  }
}
const tones = {
  gun: [0.13, 0.15, 4800, 155],
  launch: [0.94, 0.19, 3400, 112],
  blast: [1.2, 0.37, 2400, 93],
  destroy: [1.45, 0.4, 1800, 79],
  hit: [0.16, 0.14, 2700, 82],
}
