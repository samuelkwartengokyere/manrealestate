import { api, toast } from '../api.js';
import { getSiteMeta } from '../chrome.js';
import { badge, esc, FALLBACK_PROPERTY_IMAGE, labelize, money, optimizeImageUrl } from '../format.js';

const FEATURES = {
  wheelchair_entrance: 'Wheelchair entrance',
  step_free: 'Step-free route',
  accessible_bathroom: 'Accessible bathroom',
  grab_rails: 'Grab rails',
  wide_doorways: 'Wide doorways',
  child_safety: 'Child-safety features',
  ground_floor: 'Ground floor',
  outdoor_space: 'Outdoor space',
  quiet_room: 'Quiet room'
};

function digits(phone) {
  return String(phone || '').replace(/[^\d]/g, '');
}

export async function init() {
  const id = new URLSearchParams(location.search).get('id');
  const root = document.querySelector('#detail');
  if (!id) {
    root.innerHTML = `<div class="empty card"><h3>Choose a property</h3><p class="hint">Select a listing from our properties page to view full location details and submit an enquiry to our housing desk.</p><p style="margin-top:16px"><a class="btn btn-primary" href="/properties.html">Browse Properties</a></p></div>`;
    return;
  }

  try {
    const [home, meta] = await Promise.all([
      api(`/api/public/properties/${id}`),
      getSiteMeta()
    ]);
    const company = meta?.company || {};
    const operator = {
      name: company.name || 'Manrealestate and Logistics LLC',
      role: 'Housing Coordination Desk',
      phone: company.phone || '+1 (484) 406-5788',
      email: company.email || 'manrealestate@manrealestateandlogisticsllc.com',
      whatsapp: company.whatsapp || '+14844065788',
      address: company.address || '5334 Maywood Dr, Whitestown, Indiana 46075'
    };
    const phoneDigits = digits(operator.phone);
    const waDigits = digits(operator.whatsapp || operator.phone);
    const smsText = encodeURIComponent(`Hi Manrealestate and Logistics LLC, I'm interested in ${home.title} (${home.code}) in ${home.city}${home.region ? `, ${home.region}` : ''}. Is it available?`);
    const mailSubj = encodeURIComponent(`Property Enquiry: ${home.title} (${home.code})`);
    const mailBody = encodeURIComponent(`Hello Manrealestate and Logistics LLC,\n\nI am interested in ${home.title} (${home.code}) located in ${home.city}${home.region ? `, ${home.region}` : ''}.\n\nPlease share availability and next steps.`);
    const verified = home.accessibilityVerifiedAt
      ? `Verified on site by ${esc(home.accessibilityVerifiedBy)} on ${esc(home.accessibilityVerifiedAt)}.`
      : 'Accessibility features listed from property intake.';
    const sqft = home.sizeSqm ? `${Math.round(home.sizeSqm * 10.764).toLocaleString()} sq ft` : '—';

    root.innerHTML = `
      <nav class="breadcrumb" aria-label="Breadcrumb">
        <a href="/properties.html">← All Properties</a>
        <span>/</span>
        <span>${esc(home.city)}${home.region ? `, ${esc(home.region)}` : ''}</span>
        <span>/</span>
        <strong>${esc(home.title)}</strong>
      </nav>

      <div class="gallery">
        <div class="photo"><img src="${esc(optimizeImageUrl(home.coverImage, 1100, 78) || FALLBACK_PROPERTY_IMAGE)}" alt="${esc(home.title)}" decoding="async" onerror="this.onerror=null;this.src='${FALLBACK_PROPERTY_IMAGE}'"></div>
        <div class="photo"><img src="${esc(optimizeImageUrl(home.images?.[1]?.url || home.coverImage, 900, 75) || FALLBACK_PROPERTY_IMAGE)}" alt="${esc(home.title)} interior" loading="lazy" decoding="async" onerror="this.onerror=null;this.src='${FALLBACK_PROPERTY_IMAGE}'"></div>
      </div>

      <div class="detail-grid">
        <div>
          <div class="detail-header">
            <div>
              <p class="kicker" style="margin-bottom:4px">${esc(home.city)}${home.region ? `, ${esc(home.region)}` : ''} · ${esc(home.countryName || home.countryCode || 'United States')}</p>
              <h1>${esc(home.title)}</h1>
              <div class="row-actions" style="margin-top:8px">
                ${badge(home.status)}
                ${badge(home.programme)}
                <span class="badge">Ref: ${esc(home.code)}</span>
              </div>
            </div>
            <div style="text-align:right">
              <div class="price price-note" style="font-size:22px">Flexible &amp; Negotiable</div>
              <p class="hint">Tailored rates for families, insurers &amp; corporate stays · ${esc(labelize(home.frequency))}</p>
            </div>
          </div>

          <div class="spec-strip">
            <div class="spec-box"><span>Bedrooms</span><strong>${home.bedrooms}</strong></div>
            <div class="spec-box"><span>Bathrooms</span><strong>${home.bathrooms}</strong></div>
            <div class="spec-box"><span>Floor Area</span><strong>${sqft}</strong></div>
            <div class="spec-box"><span>Type</span><strong style="text-transform:capitalize">${esc(labelize(home.type))}</strong></div>
          </div>

          <section class="card detail-block">
            <h2>Property Overview</h2>
            <p class="prose">${esc(home.description || 'Move-in-ready residence coordinated through Manrealestate and Logistics LLC.')}</p>
          </section>

          <section class="card detail-block">
            <h3>Amenities &amp; Features</h3>
            <div class="feature-list">
              ${(home.amenities || []).map((a) => `<span class="badge b-info">${esc(a)}</span>`).join('') || '<span class="badge">Standard amenities</span>'}
            </div>
          </section>

          <section class="card detail-block">
            <h3>Accessibility &amp; Safety</h3>
            <div class="feature-list">
              ${(home.accessibility || []).map((f) => `<span class="badge b-ok">${esc(FEATURES[f] || labelize(f))}</span>`).join('') || '<span class="badge">Standard access</span>'}
            </div>
            <p class="hint">${verified}</p>
            ${home.modificationNote ? `<p class="hint">${esc(home.modificationNote)}</p>` : ''}
            ${home.modificationEstimate ? `<p class="hint"><strong>Modification estimate:</strong> ${money(home.modificationEstimate, home.currency)} (estimate only).</p>` : ''}
          </section>

          <section class="card detail-block">
            <h3>Location &amp; Nearby Access</h3>
            <p>${esc(home.address || '')}${home.address ? ', ' : ''}${esc(home.city)}${home.region ? `, ${esc(home.region)}` : ''}
              ${home.lat ? ` · <a href="https://www.openstreetmap.org/?mlat=${home.lat}&mlon=${home.lng}" target="_blank" rel="noreferrer" style="color:var(--brand);font-weight:700">Open on Map ↗</a>` : ''}
            </p>
            ${(home.transit || []).length
              ? `<ul style="margin:0;padding-left:18px;color:var(--ink-soft)">${home.transit.map((t) => `<li><strong>${esc(t.name)}</strong> (${esc(t.mode)}, ${t.distanceM} m) — ${esc(t.note || '')}</li>`).join('')}</ul>`
              : '<p class="hint">Convenient road access and local services nearby.</p>'}
          </section>
        </div>

        <!-- Sticky Sidebar: Manrealestate & Logistics Direct Operations Contact + Property Enquiry -->
        <aside class="detail-sidebar">
          <div class="card owner-card">
            <div class="owner-top">
              <div class="owner-avatar" aria-hidden="true">ML</div>
              <div class="owner-meta">
                <strong>${esc(operator.name)}</strong>
                <small>${esc(operator.role)}</small>
                <div style="margin-top:4px;display:flex;gap:6px;flex-wrap:wrap">
                  <span class="badge b-ok">Direct Coordination</span>
                  <span class="badge">Nationwide US</span>
                </div>
              </div>
            </div>

            <div class="owner-contact-list">
              <div><span>Direct Phone</span><a href="tel:+${phoneDigits}">${esc(operator.phone)}</a></div>
              <div><span>Email</span><a href="mailto:${esc(operator.email)}?subject=${mailSubj}&body=${mailBody}">${esc(operator.email)}</a></div>
              <div><span>Headquarters</span><strong>${esc(operator.address)}</strong></div>
            </div>

            <div class="owner-quick-actions">
              <a class="btn btn-primary btn-sm" href="tel:+${phoneDigits}">Call Us</a>
              <a class="btn btn-emerald btn-sm" href="https://wa.me/${waDigits}?text=${smsText}" target="_blank" rel="noreferrer">WhatsApp</a>
              <a class="btn btn-line btn-sm" href="mailto:${esc(operator.email)}?subject=${mailSubj}&body=${mailBody}">Email Us</a>
            </div>
          </div>

          <div class="card owner-card">
            <div>
              <h3 style="margin:0 0 4px;font-size:18px">Enquire About This Property</h3>
              <p class="hint">Reach <strong>${esc(operator.name)}</strong> directly for availability, insurance ALE billing, corporate placement, or scheduling a viewing.</p>
            </div>

            <form id="enquiry-form" style="display:grid;gap:12px">
              <label class="field">
                <span>Who is enquiring?</span>
                <select name="clientType">
                  <option value="displaced_family">Displaced Family</option>
                  <option value="insurance_company">Insurance Company / Adjuster</option>
                  <option value="business">Business / Corporate Relocation</option>
                  <option value="individual">Individual</option>
                </select>
              </label>
              <label class="field">
                <span>Your name <b class="req">*</b></span>
                <input name="name" required placeholder="Full name or company contact">
              </label>
              <div class="grid-2" style="gap:10px">
                <label class="field">
                  <span>Email <b class="req">*</b></span>
                  <input name="email" type="email" required placeholder="you@example.com">
                </label>
                <label class="field">
                  <span>Phone <b class="req">*</b></span>
                  <input name="phone" type="tel" required placeholder="+1 (555) 000-0000">
                </label>
              </div>
              <label class="field">
                <span>Enquiry details <b class="req">*</b></span>
                <textarea name="message" required placeholder="Share your preferred move-in date, length of stay, number of occupants, or any questions about ${esc(home.title)}."></textarea>
              </label>
              <div class="check-stack">
                <label class="check-item">
                  <input type="checkbox" name="callback">
                  <span>Call me back as soon as possible</span>
                </label>
                <label class="check-item">
                  <input type="checkbox" name="needsTransport">
                  <span>I also need move-in or viewing transportation</span>
                </label>
              </div>
              <button class="btn btn-primary btn-block" type="submit">Submit Property Enquiry</button>
              <a class="btn btn-line btn-sm btn-block" href="/apply.html?property=${home.id}&city=${encodeURIComponent(home.city)}&state=${encodeURIComponent(home.region || '')}&beds=${home.bedrooms}&type=${home.type}">Open Full Housing Request Form →</a>
              <div class="sent-thread" id="enquiry-thread"></div>
            </form>
          </div>
        </aside>
      </div>`;

    document.title = `${home.title} (${home.city}${home.region ? `, ${home.region}` : ''}) | Manrealestate and Logistics LLC`;
    const canonicalUrl = `https://manrealestateandlogisticsllc.com/property.html?id=${encodeURIComponent(home.id)}`;
    const descText = `${home.bedrooms}-bedroom, ${home.bathrooms}-bathroom furnished ${labelize(home.type)} in ${home.city}${home.region ? `, ${home.region}` : ''}. ${(home.description || 'Move-in-ready furnished housing coordinated by Manrealestate and Logistics LLC.').slice(0, 120)}`;
    const setMetaTag = (selector, attr, val) => {
      let el = document.head.querySelector(selector);
      if (!el) {
        el = document.createElement('meta');
        const m = selector.match(/\[(name|property)="([^"]+)"\]/);
        if (m) el.setAttribute(m[1], m[2]);
        document.head.appendChild(el);
      }
      el.setAttribute(attr, val);
    };
    setMetaTag('meta[name="description"]', 'content', descText);
    setMetaTag('meta[name="robots"]', 'content', 'index, follow, max-image-preview:large');
    setMetaTag('meta[property="og:title"]', 'content', document.title);
    setMetaTag('meta[property="og:description"]', 'content', descText);
    setMetaTag('meta[property="og:url"]', 'content', canonicalUrl);
    setMetaTag('meta[property="og:image"]', 'content', optimizeImageUrl(home.coverImage, 1100, 78) || FALLBACK_PROPERTY_IMAGE);
    const canonEl = document.head.querySelector('link[rel="canonical"]');
    if (canonEl) canonEl.href = canonicalUrl;
    let ldEl = document.getElementById('property-jsonld');
    if (!ldEl) {
      ldEl = document.createElement('script');
      ldEl.type = 'application/ld+json';
      ldEl.id = 'property-jsonld';
      document.head.appendChild(ldEl);
    }
    ldEl.textContent = JSON.stringify({
      '@context': 'https://schema.org',
      '@graph': [
        {
          '@type': 'Residence',
          name: home.title,
          url: canonicalUrl,
          description: home.description || descText,
          image: optimizeImageUrl(home.coverImage, 1100, 78) || FALLBACK_PROPERTY_IMAGE,
          numberOfBedrooms: home.bedrooms,
          numberOfBathroomsTotal: home.bathrooms,
          address: {
            '@type': 'PostalAddress',
            streetAddress: home.address || undefined,
            addressLocality: home.city,
            addressRegion: home.region || undefined,
            addressCountry: 'US'
          }
        },
        {
          '@type': 'BreadcrumbList',
          itemListElement: [
            { '@type': 'ListItem', position: 1, name: 'Home', item: 'https://manrealestateandlogisticsllc.com/' },
            { '@type': 'ListItem', position: 2, name: 'Properties', item: 'https://manrealestateandlogisticsllc.com/properties.html' },
            { '@type': 'ListItem', position: 3, name: home.title, item: canonicalUrl }
          ]
        }
      ]
    });

    const enqForm = root.querySelector('#enquiry-form');
    enqForm.onsubmit = async (event) => {
      event.preventDefault();
      const btn = enqForm.querySelector('[type=submit]');
      const fd = new FormData(enqForm);
      const body = Object.fromEntries(fd);
      body.callback = enqForm.elements.callback.checked;
      body.needsTransport = enqForm.elements.needsTransport.checked;
      btn.disabled = true;
      try {
        const res = await api('/api/public/enquiries', {
          method: 'POST',
          body: {
            ...body,
            kind: 'housing_enquiry',
            recipientType: 'organization',
            propertyId: home.id,
            subject: `Property Enquiry (${labelize(body.clientType)}): ${home.title}`
          }
        });
        toast('Enquiry sent to Manrealestate and Logistics LLC.');
        const thread = root.querySelector('#enquiry-thread');
        thread.insertAdjacentHTML('afterbegin', `
          <div class="sent-bubble">
            <strong>Enquiry Submitted (#${res.id})</strong>
            <p>${esc(res.message)}</p>
          </div>`);
        enqForm.reset();
      } catch (error) {
        toast(error.message);
      } finally {
        btn.disabled = false;
      }
    };
  } catch (error) {
    root.innerHTML = `<div class="empty card"><h3>Property not available</h3><p class="hint">${esc(error.message)}</p><p style="margin-top:16px"><a class="btn btn-primary" href="/properties.html">Back to Properties</a></p></div>`;
  }

  if (!window.__mrlPropLiveBound) {
    window.__mrlPropLiveBound = true;
    window.addEventListener('mrl:live-update', () => {
      const hasInput = Array.from(root.querySelectorAll('input[type="text"], input[type="email"], input[type="tel"], textarea'))
        .some((el) => el.value && el.value.trim().length > 0);
      if (!hasInput) init();
    });
  }
}
