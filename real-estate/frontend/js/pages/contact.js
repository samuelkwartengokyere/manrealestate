import { api, toast } from '../api.js';
import { getSiteMeta } from '../chrome.js';
import { esc } from '../format.js';

function digits(phone) {
  return String(phone || '').replace(/[^\d]/g, '');
}

export async function init() {
  const applyMeta = (meta) => {
    const company = meta?.company || {};
    const phone = company.phone || '+1 (484) 406-5788';
    const email = company.email || 'manrealestate@manrealestateandlogisticsllc.com';
    const actions = document.querySelector('#company-actions');
    if (actions) {
      const d = digits(phone);
      actions.innerHTML = `
        <a class="btn btn-primary btn-sm" href="tel:+${d}">Call</a>
        <a class="btn btn-emerald btn-sm" href="sms:+${d}">Text (SMS)</a>
        <a class="btn btn-ghost btn-sm" href="https://wa.me/${d}" target="_blank" rel="noreferrer">WhatsApp</a>
        <a class="btn btn-ghost btn-sm" href="mailto:${esc(email)}">Email</a>`;
    }
    return { phone, email };
  };

  const meta = (await getSiteMeta()) || { company: {}, countries: [] };
  let { phone } = applyMeta(meta);
  window.addEventListener('mrl:live-update', (e) => {
    const updated = applyMeta(e.detail || {});
    phone = updated.phone;
  });

  const whitestown = meta.countries.flatMap((c) => c.branches).find((b) => b.name === 'Whitestown')
    || meta.countries.flatMap((c) => c.branches)[0];
  const form = document.querySelector('#contact');
  if (whitestown && form.elements.branchId) {
    form.elements.branchId.value = whitestown.id;
  }

  form.onsubmit = async (event) => {
    event.preventDefault();
    const btn = form.querySelector('[type=submit]');
    const body = Object.fromEntries(new FormData(form));
    body.callback = form.elements.callback.checked;
    body.smsOptIn = form.elements.smsOptIn.checked;
    body.needsTransport = form.elements.needsTransport.checked;
    body.kind = body.callback ? 'callback' : 'contact';
    btn.disabled = true;
    try {
      const res = await api('/api/public/enquiries', { method: 'POST', body });
      toast('Message sent to Manrealestate and Logistics LLC.');
      document.querySelector('#contact-wrap').innerHTML = `
        <div class="card form-card">
          <div class="confirm-box">
            <h3>Message Received</h3>
            <p>${esc(res.message)}</p>
            <div class="row-actions" style="margin-top:8px">
              <a class="btn btn-primary" href="tel:+${digits(phone)}">Call ${esc(phone)}</a>
              <a class="btn btn-line" href="/contact.html">Send Another Message</a>
            </div>
          </div>
        </div>`;
    } catch (error) {
      toast(error.message);
      btn.disabled = false;
    }
  };
}
