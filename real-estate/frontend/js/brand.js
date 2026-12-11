export function brandLogoSvg(size = 38) {
  const uid = `mrl_${Math.random().toString(36).slice(2, 7)}`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 64 64" fill="none" aria-hidden="true">
    <defs>
      <linearGradient id="${uid}_bg" x1="4" y1="4" x2="60" y2="60" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stop-color="#0F172A"/>
        <stop offset="52%" stop-color="#1D4ED8"/>
        <stop offset="100%" stop-color="#059669"/>
      </linearGradient>
      <linearGradient id="${uid}_ac" x1="14" y1="16" x2="52" y2="48" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stop-color="#FFFFFF"/>
        <stop offset="100%" stop-color="#A7F3D0"/>
      </linearGradient>
    </defs>
    <rect x="2" y="2" width="60" height="60" rx="16" fill="url(#${uid}_bg)"/>
    <rect x="3.5" y="3.5" width="57" height="57" rx="14.5" stroke="rgba(255,255,255,0.22)" stroke-width="1.5"/>
    <path d="M13 44V26.5L25.5 16.5L34.5 24.2L43.5 16.5L51 23" stroke="url(#${uid}_ac)" stroke-width="4.2" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="M13 44H22.5V33.5H28.5V44H36" stroke="#FFFFFF" stroke-width="3.6" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="M36 36.5H49.5M44.5 31.5L50 36.5L44.5 41.5" stroke="#34D399" stroke-width="3.8" stroke-linecap="round" stroke-linejoin="round"/>
    <circle cx="25.5" cy="24.5" r="2.2" fill="#93C5FD"/>
  </svg>`;
}
