// Automatic social media platform detection with authentic official brand colors & vector icons

export const SOCIAL_PLATFORMS = {
  facebook: {
    id: 'facebook',
    label: 'Facebook',
    bg: '#1877F2',
    shadow: 'rgba(24, 119, 242, 0.28)',
    svg: '<svg viewBox="0 0 24 24" width="18" height="18" fill="#ffffff" aria-hidden="true"><path d="M15.12 5.32H17V2.14A26.11 26.11 0 0 0 14.26 2c-2.72 0-4.58 1.66-4.58 4.7v2.62H6.61v3.56h3.07V22h3.68v-9.12h3.06l.46-3.56h-3.52V6.65c0-1.05.29-1.73 1.76-1.73z"/></svg>',
  },
  instagram: {
    id: 'instagram',
    label: 'Instagram',
    bg: 'radial-gradient(circle at 30% 107%, #fdf497 0%, #fdf497 5%, #fd5949 45%, #d6249f 62%, #285AEB 92%)',
    shadow: 'rgba(214, 36, 159, 0.30)',
    svg: '<svg viewBox="0 0 24 24" width="18" height="18" fill="#ffffff" aria-hidden="true"><path d="M12 2.163c3.204 0 3.584.012 4.85.07 3.252.148 4.771 1.691 4.919 4.919.058 1.265.069 1.645.069 4.849 0 3.205-.012 3.584-.069 4.849-.149 3.225-1.664 4.771-4.919 4.919-1.266.058-1.644.07-4.85.07-3.204 0-3.584-.012-4.849-.07-3.26-.149-4.771-1.699-4.919-4.92-.058-1.265-.07-1.644-.07-4.849 0-3.204.013-3.583.07-4.849.149-3.227 1.664-4.771 4.919-4.919 1.266-.057 1.645-.069 4.849-.069zm0-2.163c-3.259 0-3.667.014-4.947.072-4.358.2-6.78 2.618-6.98 6.98-.059 1.281-.073 1.689-.073 4.948 0 3.259.014 3.668.072 4.948.2 4.358 2.618 6.78 6.98 6.98 1.281.058 1.689.072 4.948.072 3.259 0 3.668-.014 4.948-.072 4.354-.2 6.782-2.618 6.979-6.98.059-1.28.073-1.689.073-4.948 0-3.259-.014-3.667-.072-4.947-.196-4.354-2.617-6.78-6.979-6.98-1.281-.059-1.69-.073-4.949-.073zm0 5.838c-3.403 0-6.162 2.759-6.162 6.162s2.759 6.163 6.162 6.163 6.162-2.759 6.162-6.163c0-3.403-2.759-6.162-6.162-6.162zm0 10.162c-2.209 0-4-1.79-4-4 0-2.209 1.791-4 4-4s4 1.791 4 4c0 2.21-1.791 4-4 4zm6.406-11.845c-.796 0-1.441.645-1.441 1.44s.645 1.44 1.441 1.44c.795 0 1.439-.645 1.439-1.44s-.644-1.44-1.439-1.44z"/></svg>',
  },
  twitter: {
    id: 'twitter',
    label: 'X (Twitter)',
    bg: '#0f172a',
    shadow: 'rgba(15, 23, 42, 0.28)',
    svg: '<svg viewBox="0 0 24 24" width="17" height="17" fill="#ffffff" aria-hidden="true"><path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z"/></svg>',
  },
  linkedin: {
    id: 'linkedin',
    label: 'LinkedIn',
    bg: '#0A66C2',
    shadow: 'rgba(10, 102, 194, 0.28)',
    svg: '<svg viewBox="0 0 24 24" width="18" height="18" fill="#ffffff" aria-hidden="true"><path d="M20.447 20.452h-3.554v-5.569c0-1.328-.027-3.037-1.852-3.037-1.853 0-2.136 1.445-2.136 2.939v5.667H9.351V9h3.414v1.561h.046c.477-.9 1.637-1.85 3.37-1.85 3.601 0 4.267 2.37 4.267 5.455v6.286zM5.337 7.433a2.062 2.062 0 0 1-2.063-2.065 2.064 2.064 0 1 1 2.063 2.065zm1.782 13.019H3.555V9h3.564v11.452z"/></svg>',
  },
  tiktok: {
    id: 'tiktok',
    label: 'TikTok',
    bg: '#010101',
    shadow: 'rgba(238, 29, 82, 0.28)',
    svg: '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="#25F4EE" d="M18.9 6.4a4.7 4.7 0 0 1-3.6-4.1V2h-3.1v13.2a2.7 2.7 0 0 1-4.8 1.6 2.7 2.7 0 0 1 2.1-4.3c.3 0 .6.05.9.14V9.4a6 6 0 0 0-1-.08A6 6 0 0 0 4.8 19.6a6 6 0 0 0 10.3-4.2V8.7a7.8 7.8 0 0 0 4.5 1.4V7a4.6 4.6 0 0 1-.7-.6z" transform="translate(-0.7 -0.5)"/><path fill="#FE2C55" d="M18.9 6.4a4.7 4.7 0 0 1-3.6-4.1V2h-3.1v13.2a2.7 2.7 0 0 1-4.8 1.6 2.7 2.7 0 0 1 2.1-4.3c.3 0 .6.05.9.14V9.4a6 6 0 0 0-1-.08A6 6 0 0 0 4.8 19.6a6 6 0 0 0 10.3-4.2V8.7a7.8 7.8 0 0 0 4.5 1.4V7a4.6 4.6 0 0 1-.7-.6z" transform="translate(0.7 0.5)"/><path fill="#ffffff" d="M18.9 6.4a4.7 4.7 0 0 1-3.6-4.1V2h-3.1v13.2a2.7 2.7 0 0 1-4.8 1.6 2.7 2.7 0 0 1 2.1-4.3c.3 0 .6.05.9.14V9.4a6 6 0 0 0-1-.08A6 6 0 0 0 4.8 19.6a6 6 0 0 0 10.3-4.2V8.7a7.8 7.8 0 0 0 4.5 1.4V7a4.6 4.6 0 0 1-.7-.6z"/></svg>',
  },
  youtube: {
    id: 'youtube',
    label: 'YouTube',
    bg: '#FF0000',
    shadow: 'rgba(255, 0, 0, 0.28)',
    svg: '<svg viewBox="0 0 24 24" width="18" height="18" fill="#ffffff" aria-hidden="true"><path d="M23.498 6.186a3.016 3.016 0 0 0-2.122-2.136C19.505 3.545 12 3.545 12 3.545s-7.505 0-9.377.505A3.017 3.017 0 0 0 .502 6.186C0 8.07 0 12 0 12s0 3.93.502 5.814a3.016 3.016 0 0 0 2.122 2.136c1.871.505 9.376.505 9.376.505s7.505 0 9.377-.505a3.015 3.015 0 0 0 2.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814zM9.545 15.568V8.432L15.818 12l-6.273 3.568z"/></svg>',
  },
  whatsapp: {
    id: 'whatsapp',
    label: 'WhatsApp',
    bg: '#25D366',
    shadow: 'rgba(37, 211, 102, 0.30)',
    svg: '<svg viewBox="0 0 24 24" width="18" height="18" fill="#ffffff" aria-hidden="true"><path d="M12.031 2C6.505 2 2.01 6.494 2.01 12.02c0 1.765.462 3.488 1.34 5.007L2 22l5.106-1.339a9.98 9.98 0 0 0 4.925 1.293h.004c5.524 0 10.02-4.496 10.021-10.021A9.957 9.957 0 0 0 19.124 4.93 9.963 9.963 0 0 0 12.031 2zm5.82 14.187c-.244.688-1.429 1.318-1.976 1.399-.506.076-1.148.107-1.852-.116-.427-.136-.974-.317-1.675-.62-2.948-1.273-4.873-4.252-5.02-4.448-.147-.196-1.198-1.594-1.198-3.041 0-1.447.758-2.159 1.027-2.453.269-.295.587-.368.783-.368.196 0 .392.002.563.01.181.009.423-.069.662.505.245.589.832 2.036.905 2.183.073.147.122.319.024.515-.098.196-.147.319-.294.49-.147.172-.309.383-.441.515-.147.147-.3.307-.129.601.171.294.762 1.258 1.637 2.037 1.124 1.002 2.072 1.313 2.366 1.46.294.147.466.122.637-.074.172-.196.735-.858.931-1.152.196-.294.392-.245.661-.147.27.098 1.715.809 2.009.956.294.147.49.221.563.343.073.123.073.711-.172 1.399z"/></svg>',
  },
  pinterest: {
    id: 'pinterest',
    label: 'Pinterest',
    bg: '#E60023',
    shadow: 'rgba(230, 0, 35, 0.28)',
    svg: '<svg viewBox="0 0 24 24" width="18" height="18" fill="#ffffff" aria-hidden="true"><path d="M12.017 2C6.486 2 2 6.486 2 12.017c0 4.242 2.636 7.868 6.357 9.318-.088-.791-.167-2.005.035-2.868.182-.78 1.172-4.97 1.172-4.97s-.299-.6-.299-1.486c0-1.39.806-2.428 1.81-2.428.852 0 1.264.64 1.264 1.408 0 .858-.546 2.14-.828 3.33-.236.995.5 1.807 1.48 1.807 1.778 0 3.144-1.874 3.144-4.58 0-2.393-1.72-4.068-4.176-4.068-2.845 0-4.516 2.135-4.516 4.34 0 .859.331 1.781.745 2.281a.3.3 0 0 1 .069.288l-.278 1.133c-.044.183-.145.223-.335.134-1.249-.581-2.03-2.407-2.03-3.874 0-3.154 2.292-6.052 6.608-6.052 3.469 0 6.165 2.473 6.165 5.776 0 3.447-2.173 6.22-5.19 6.22-1.013 0-1.965-.525-2.291-1.148l-.623 2.378c-.226.869-.835 1.958-1.244 2.621.937.29 1.931.446 2.962.446 5.531 0 10.017-4.486 10.017-10.017C22.034 6.486 17.548 2 12.017 2z"/></svg>',
  },
  threads: {
    id: 'threads',
    label: 'Threads',
    bg: '#101010',
    shadow: 'rgba(16, 16, 16, 0.28)',
    svg: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="#ffffff" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M16 8v5a3 3 0 0 0 6 0v-1a10 10 0 1 0-4 8"/></svg>',
  },
  website: {
    id: 'website',
    label: 'Website',
    bg: 'linear-gradient(135deg, #2563eb, #059669)',
    shadow: 'rgba(37, 99, 235, 0.28)',
    svg: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="#ffffff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><line x1="2" y1="12" x2="22" y2="12"/><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/></svg>',
  },
};

export function normalizeSocialUrl(raw) {
  const val = String(raw || '').trim();
  if (!val) return '';
  if (/^https?:\/\//i.test(val) || /^mailto:/i.test(val) || /^tel:/i.test(val)) return val;
  return `https://${val}`;
}

export function detectSocialPlatform(url) {
  const s = String(url || '').toLowerCase();
  if (s.includes('facebook.com') || s.includes('fb.com') || s.includes('fb.me')) return SOCIAL_PLATFORMS.facebook;
  if (s.includes('instagram.com') || s.includes('instagr.am')) return SOCIAL_PLATFORMS.instagram;
  if (s.includes('twitter.com') || s.includes('x.com/')) return SOCIAL_PLATFORMS.twitter;
  if (s.includes('linkedin.com') || s.includes('lnkd.in')) return SOCIAL_PLATFORMS.linkedin;
  if (s.includes('tiktok.com')) return SOCIAL_PLATFORMS.tiktok;
  if (s.includes('youtube.com') || s.includes('youtu.be')) return SOCIAL_PLATFORMS.youtube;
  if (s.includes('wa.me') || s.includes('whatsapp.com')) return SOCIAL_PLATFORMS.whatsapp;
  if (s.includes('pinterest.com') || s.includes('pin.it')) return SOCIAL_PLATFORMS.pinterest;
  if (s.includes('threads.net')) return SOCIAL_PLATFORMS.threads;
  return SOCIAL_PLATFORMS.website;
}

export function renderSocialIcons(links = [], { size = 'md', showLabels = false } = {}) {
  const clean = (Array.isArray(links) ? links : [])
    .map((item) => {
      if (typeof item === 'string') return { url: normalizeSocialUrl(item), label: '' };
      return { url: normalizeSocialUrl(item?.url || ''), label: item?.label || '' };
    })
    .filter((item) => item.url);

  if (!clean.length) return '';

  return `<div class="social-links-row social-${size}">
    ${clean.map((item) => {
      const p = detectSocialPlatform(item.url);
      const label = item.label || p.label;
      const safeUrl = item.url.replace(/"/g, '&quot;');
      const safeLabel = label.replace(/</g, '&lt;').replace(/"/g, '&quot;');
      return `<a class="social-icon-link social-p-${p.id} ${showLabels ? 'has-label' : ''}" href="${safeUrl}" target="_blank" rel="noopener noreferrer" title="${safeLabel}" aria-label="${safeLabel}" style="--social-bg:${p.bg};--social-shadow:${p.shadow}">
        <span class="social-ico">${p.svg}</span>
        ${showLabels ? `<span class="social-lbl">${safeLabel}</span>` : ''}
      </a>`;
    }).join('')}
  </div>`;
}
