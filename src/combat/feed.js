// Fixed SVG paths only. Pilot names are always inserted as text.
const icons = {
  gun: 'M3 9h6v6H3zm7 0h12q5 0 8 3-3 3-8 3H10z',
  missile: 'M2 4l10 6h7V5l6 5 6 2-6 2-6 5v-5h-7l-10 6 2-8z',
  collision: 'M4 5l12 5L28 5l-8 7 8 7-12-5-12 5 8-7z',
  terrain: 'M1 19L11 5l5 7 5-9 10 16z',
}
export function killFeed(root) {
  const list = document.createElement('div')
  list.className = 'feed'
  root.append(list)
  const rows = Array.from({ length: 4 }, () => {
    const line = document.createElement('div')
    const killer = document.createElement('span'),
      victim = document.createElement('span')
    const icon = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
    icon.setAttribute('viewBox', '0 0 32 24')
    const path = document.createElementNS(icon.namespaceURI, 'path')
    icon.append(path)
    line.append(killer, icon, victim)
    list.append(line)
    return { line, killer, victim, icon, path }
  })
  return (entries) =>
    rows.forEach((row, i) => {
      const entry = entries[i]
      row.line.hidden = !entry
      if (!entry) return
      const { killer, victim, weapon, life } = entry
      if (row.killer.textContent !== killer) row.killer.textContent = killer
      if (row.victim.textContent !== victim) row.victim.textContent = victim
      if (row.icon.getAttribute('aria-label') !== weapon) {
        row.icon.setAttribute('aria-label', weapon)
        row.path.setAttribute('d', icons[weapon] || icons.collision)
      }
      row.line.style.opacity = Math.min(1, life) * (1 - i * 0.13)
    })
}
