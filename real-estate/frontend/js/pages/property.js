import { api, toast } from '../api.js';
import { badge, esc, labelize, money, optimizeImageUrl } from '../format.js';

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

function initials(name) {
  return String(name || 'M').split(' ').filter(Boolean).slice(0, 2).map((s) => s[0]).join('').toUpperCase();
}

export async function init() {
  const id = new URLSearchParams(location.search).get('id');
  const root = document.querySelector('#detail');
  if (!id) {
    root.innerHTML = `<div class="empty card"><h3>Choose a property</h3><p class="hint">Select a listing from our properties page to view owner details and make an enquiry.</p><p style="margin-top:16px"><a class="btn btn-primary" href="/properties.html">Browse Properties</a></p></div>`;
    return;
  }

  try {
    const home = await api(`/api/public/properties/${id}`);
    const owner = home.owner || {
      name: 'Manrealestate and Logistics LLC',
      organisation: 'Managed Furnished Portfolio',
      role: 'Property Manager',
      phone: '+1 (484) 406-5788',
      email: 'manrealestate@manrealestateandlogisticsllc.com',
      whatsapp: '+14844065788',
      verified: true
    };
    const ownerDigits = digits(owner.phone);
    const smsText = encodeURIComponent(`Hi ${owner.name}, I'm interested in ${home.title} (${home.code}) in ${home.city}. Is it available?`);
    const verified = home.accessibilityVerifiedAt
      ? `Verified on site by ${esc(home.accessibilityVerifiedBy)} on ${esc(home.accessibilityVerifiedAt)}.`
      : 'Accessibility features listed from owner intake.';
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
        <div class="photo" style="background-image:url('${esc(optimizeImageUrl(home.coverImage, 1100, 78))}')"></div>
        <div class="photo" style="background-image:url('${esc(optimizeImageUrl(home.images?.[1]?.url || home.coverImage, 900, 75))}')"></div>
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
              <div class="price" style="font-size:32px">${money(home.rentAmount, home.currency)} <small>/ month</small></div>
              <p class="hint">Deposit ${money(home.depositAmount, home.currency)} · ${esc(labelize(home.frequency))}</p>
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

        <!-- Sticky Sidebar: Owner Details + Direct Texting & Property Enquiries -->
        <aside class="detail-sidebar">
          <div class="card owner-card">
            <div class="owner-top">
              <div class="owner-avatar" aria-hidden="true">${esc(initials(owner.name))}</div>
              <div class="owner-meta">
                <strong>${esc(owner.name)}</strong>
                <small>${esc(owner.organisation)}</small>
                <div style="margin-top:4px;display:flex;gap:6px;flex-wrap:wrap">
                  <span class="badge b-ok">Verified ${esc(owner.role)}</span>
                  ${owner.propertiesCount ? `<span class="badge">${owner.propertiesCount} Listing${owner.propertiesCount === 1 ? '' : 's'}</span>` : ''}
                </div>
              </div>
            </div>

            <div class="owner-contact-list">
              <div><span>Direct Phone</span><a href="tel:${ownerDigits}">${esc(owner.phone)}</a></div>
              <div><span>Email</span><a href="mailto:${esc(owner.email)}">${esc(owner.email)}</a></div>
              <div><span>Office / Branch</span><strong>${esc(owner.branchName || 'Whitestown, IN')}</strong></div>
            </div>

            <div class="owner-quick-actions">
              <a class="btn btn-primary btn-sm" href="sms:+${ownerDigits}?body=${smsText}">Text Owner</a>
              <a class="btn btn-emerald btn-sm" href="https://wa.me/${ownerDigits}?text=${smsText}" target="_blank" rel="noreferrer">WhatsApp</a>
              <a class="btn btn-line btn-sm" href="tel:+${ownerDigits}">Call</a>
            </div>
          </div>

          <div class="card owner-card">
            <div class="action-tabs" role="tablist">
              <button type="button" class="on" data-tab="text-owner">Text / Message Owner</button>
              <button type="button" data-tab="make-enquiry">Make Enquiry</button>
            </div>

            <!-- Tab 1: Direct Message / Text to Owner -->
            <form id="text-owner-form" style="display:grid;gap:12px">
              <p class="hint">Send a direct message to <strong>${esc(owner.name)}</strong> about <strong>${esc(home.title)}</strong>. Our team also logs your message to ensure a fast reply.</p>
              <label class="field">
                <span>Your name <b class="req">*</b></span>
                <input name="name" required placeholder="Full name">
              </label>
              <div class="grid-2" style="gap:10px">
                <label class="field">
                  <span>Phone (for text reply) <b class="req">*</b></span>
                  <input name="phone" type="tel" required placeholder="+1 (555) 000-0000">
                </label>
                <label class="field">
                  <span>Email <b class="req">*</b></span>
                  <input name="email" type="email" required placeholder="you@example.com">
                </label>
              </div>
              <label class="field">
                <span>Message to owner <b class="req">*</b></span>
                <textarea name="message" required placeholder="Hi ${esc(owner.name)}, I'd like to ask about availability, move-in dates, or viewing ${esc(home.title)}."></textarea>
              </label>
              <div class="check-stack">
                <label class="check-item">
                  <input type="checkbox" name="smsOptIn" checked>
                  <span>Reply to me by text / SMS on my phone number</span>
                </label>
                <label class="check-item">
                  <input type="checkbox" name="callback">
                  <span>Request a quick phone call from the owner</span>
                </label>
              </div>
              <button class="btn btn-primary btn-block" type="submit">Send Message to Owner</button>
              <div class="sent-thread" id="owner-thread"></div>
            </form>

            <!-- Tab 2: Property Enquiry / Housing Placement -->
            <form id="enquiry-form" style="display:grid;gap:12px" hidden>
              <p class="hint">Submit an official enquiry to <strong>Manrealestate and Logistics LLC</strong> for placement, insurance ALE billing, or scheduling a viewing.</p>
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
                  <span>Phone</span>
                  <input name="phone" type="tel" placeholder="+1 (555) 000-0000">
                </label>
              </div>
              <label class="field">
                <span>Enquiry details <b class="req">*</b></span>
                <textarea name="message" required placeholder="Share your preferred move-in date, length of stay, number of occupants, or any questions."></textarea>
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
              <button class="btn btn-emerald btn-block" type="submit">Submit Property Enquiry</button>
              <a class="btn btn-line btn-sm btn-block" href="/apply.html?property=${home.id}&city=${encodeURIComponent(home.city)}&budget=${home.rentAmount}&beds=${home.bedrooms}&type=${home.type}">Open Full Housing Request Form →</a>
              <div class="sent-thread" id="enquiry-thread"></div>
            </form>
          </div>
        </aside>
      </div>`;

    document.title = `${home.title} · Manrealestate and Logistics LLC`;

    // Tab switching
    const tabBtns = root.querySelectorAll('[data-tab]');
    const textForm = root.querySelector('#text-owner-form');
    const enqForm = root.querySelector('#enquiry-form');
    tabBtns.forEach((btn) => {
      btn.onclick = () => {
        const target = btn.dataset.tab;
        tabBtns.forEach((b) => b.classList.toggle('on', b === btn));
        textForm.hidden = target !== 'text-owner';
        enqForm.hidden = target !== 'make-enquiry';
      };
    });

    // Submit Message to Owner
    textForm.onsubmit = async (event) => {
      event.preventDefault();
      const btn = textForm.querySelector('[type=submit]');
      const fd = new FormData(textForm);
      const body = Object.fromEntries(fd);
      body.smsOptIn = textForm.elements.smsOptIn.checked;
      body.callback = textForm.elements.callback.checked;
      btn.disabled = true;
      try {
        const res = await api('/api/public/enquiries', {
          method: 'POST',
          body: {
            ...body,
            kind: 'owner_message',
            recipientType: 'owner',
            propertyId: home.id,
            subject: `Message to ${owner.name}: ${home.title}`
          }
        });
        toast('Message sent to the property owner.');
        const thread = root.querySelector('#owner-thread');
        thread.insertAdjacentHTML('afterbegin', `
          <div class="sent-bubble">
            <strong>Sent to ${esc(owner.name)}</strong>
            <p>"${esc(body.message)}"</p>
            <p class="hint" style="margin-top:6px">${esc(res.message)}</p>
          </div>`);
        textForm.reset();
        textForm.elements.smsOptIn.checked = true;
      } catch (error) {
        toast(error.message);
      } finally {
        btn.disabled = false;
      }
    };

    // Submit Property Enquiry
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
        toast('Enquiry received by Manrealestate and Logistics LLC.');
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
