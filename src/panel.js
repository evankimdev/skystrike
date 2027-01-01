// Fixed pilot viewpoint. Cache the instrument artwork beneath the live HUD.
export function cockpitPanel() {
  const panel = document.createElement('div')
  panel.hidden = true
  panel.style.cssText = 'position:fixed;inset:0;pointer-events:none'
  const repeat = (n, fn) => Array.from({ length: n }, (_, i) => fn(i)).join('')
  const rim = 'M-12 760 Q22 210 226 -18'
  const glass =
    'M589 544 L601 296 Q609 277 640 277 H800 Q831 277 839 296 L851 544Z'
  panel.innerHTML = `<svg width="100%" height="100%" viewBox="0 0 1440 810" preserveAspectRatio="none" aria-hidden="true">
 <defs>
 <linearGradient id="metal" x2="0" y2="1"><stop stop-color="#88939c"/><stop offset=".12" stop-color="#394451"/><stop offset=".4" stop-color="#1e2630"/><stop offset="1" stop-color="#090f16"/></linearGradient>
 <linearGradient id="combiner" x2=".7" y2="1"><stop stop-color="#cbfff6" stop-opacity=".2"/><stop offset=".45" stop-color="#5ddfd2" stop-opacity=".03"/><stop offset="1" stop-color="#008677" stop-opacity=".18"/></linearGradient>
 <g id="side">
 <path d="${rim}" fill="none" stroke="#879097" stroke-width="74"/>
 <path d="${rim}" fill="none" stroke="#101720" stroke-width="69"/>
 <path d="${rim}" fill="none" stroke="#333e49" stroke-width="43"/>
 <path d="${rim}" fill="none" stroke="#939ba1" stroke-width="6" stroke-dasharray="5 63"/>
 <path d="M0 568L455 755V820H0" fill="url(#metal)" stroke="#101820" stroke-width="12"/>
 <path d="M179 820L292 676L505 634L574 551L720 543V820" fill="#10151c"/>
 <path d="M187 820L310 702L535 662L582 564H721V820" fill="#29313a"/>
 <path d="M225 755L296 672L505 630L575 544H721V574H592L529 670L305 710Z" fill="url(#metal)" stroke="#090e15" stroke-width="4"/>
 <path d="M565 549L595 385L605 387L600 558" fill="url(#metal)" stroke="#161e26" stroke-width="4"/>
 <g transform="translate(344 696) rotate(-6)">
 <rect width="200" height="200" rx="9" fill="#12191f" stroke="#46525c" stroke-width="4"/>
 <rect x="25" y="25" width="150" height="150" fill="#031716" stroke="#030808" stroke-width="6"/>
 ${repeat(5, (i) => `<rect x="${30 + 31 * i}" y="6" width="17" height="11" rx="2" fill="#596061"/><rect y="${30 + 31 * i}" x="6" height="17" width="11" fill="#596061"/>`)}
 ${repeat(4, (i) => `<circle cx="100" cy="140" r="${25 + i * 22}" stroke="#57c895" stroke-width="1" fill="none"/>`)}
 <path d="M100 140L51 52M100 140L149 52M100 140V40" stroke="#63c799"/>
 </g>
 </g>
 </defs>
 <path d="${glass}" fill="url(#combiner)" stroke="#c1fff9" stroke-opacity=".44" stroke-width="3"/>
 <use href="#side"/><use href="#side" transform="translate(1440) scale(-1 1)"/>
 <rect x="592" y="582" width="256" height="136" rx="12" fill="#111820" stroke="#4e5964" stroke-width="4"/>
 ${repeat(20, (i) => `<g transform="translate(${605 + (i % 5) * 47} ${593 + Math.floor(i / 5) * 31})"><rect width="40" height="27" rx="4" fill="#030609"/><rect width="38" height="23" rx="4" fill="#353f49" stroke="#626970"/><text x="19" y="16" text-anchor="middle" font-family="monospace" font-size="12" fill="#d8dfd2">${'COM1 COM2 IFF LIST A-A 1 2 3 RCL A-G 4 5 6 ENTR DCS 7 8 9 0 SEQ'.split(' ')[i]}</text></g>`)}
 ${repeat(3, (i) => `<g transform="translate(${616 + i * 104} 785)"><circle r="49" fill="#0a1016" stroke="#424c57" stroke-width="5"/>${repeat(32, (j) => `<path transform="rotate(${j * 11.25})" d="M0 -41v${j % 4 ? 4 : 10}" stroke="#ecead6" stroke-width="2"/>`)}<path d="M-3 5L0 -36L3 5" fill="#eee4cf" transform="rotate(${i * 65 - 70})"/><circle r="6" fill="#59616a"/></g>`)}
 </svg>`
  return panel
}
