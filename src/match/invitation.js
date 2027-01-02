const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'

export function randomCode() {
  return Array.from(
    crypto.getRandomValues(new Uint8Array(8)),
    (x) => alphabet[x % alphabet.length],
  ).join('')
}

// One parser for manual entry, copied invitations and same-document navigation.
export function roomCode(input) {
  const value = input.trim()
  const part = value.includes('#')
    ? value.slice(value.lastIndexOf('#') + 1)
    : value
  try {
    const code = decodeURIComponent(part)
      .replace(/[\s\u200b-\u200d-]/g, '')
      .toUpperCase()
    return code.length === 8 && [...code].every((c) => alphabet.includes(c))
      ? code
      : ''
  } catch {
    return ''
  }
}
