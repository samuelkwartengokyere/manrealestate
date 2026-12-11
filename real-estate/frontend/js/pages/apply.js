import { api, toast } from '../api.js';
import { getSiteMeta } from '../chrome.js';
import { esc } from '../format.js';

const steps = ['1. Who & Urgency', '2. Contact Info', '3. Housing Needs'];

export async function init() {
  const meta = (await getSiteMeta()) || { countries: [] };
  const query = new URLSearchParams(location.search);
  const form = document.querySelector('#apply');
  const wrap = document.querySelector('#apply-wrap');
  let step = 0;

  const branches = meta.countries.flatMap((c) => c.branches.map((b) => ({ ...b, country: c.name })));
  form.branchId.innerHTML = branches.map((b) => `<option value="${b.id}" ${b.name === 'Whitestown' ? 'selected' : ''}>${esc(b.city)}, ${esc(b.country)}</option>`).join('');

  if (query.get('city')) form.preferredCity.value = query.get('city');
  if (query.get('budget')) form.budget.value = query.get('budget');
  if (query.get('beds')) form.bedrooms.value = query.get('beds');
  if (query.get('type')) form.preferredType.value = query.get('type');
  if (query.get('property')) form.propertyId.value = query.get('property');
  if (query.get('category')) form.category.value = query.get('category');

  const paint = () => {
    document.querySelector('#steps').innerHTML = steps.map((name, i) => `
      <button type="button" class="${i === step ? 'on' : ''} ${i < step ? 'done' : ''}" data-jump="${i}">${name}</button>
    `).join('');
    document.querySelectorAll('#steps [data-jump]').forEach((btn) => {
      btn.onclick = () => {
        const target = Number(btn.dataset.jump);
        if (target < step) { step = target; paint(); }
      };
    });
    [...form.querySelectorAll('[data-step]')].forEach((el) => { el.hidden = Number(el.dataset.step) !== step; });
    document.querySelector('#back').hidden = step === 0;
    document.querySelector('#next').textContent = step === steps.length - 1 ? 'Submit Housing Request' : 'Continue →';
  };

  form.querySelector('#back').onclick = () => {
    step = Math.max(0, step - 1);
    paint();
  };

  form.onsubmit = async (event) => {
    event.preventDefault();
    const currentFields = [...form.querySelectorAll(`[data-step="${step}"] input, [data-step="${step}"] select, [data-step="${step}"] textarea`)];
    const invalid = currentFields.find((el) => !el.checkValidity());
    if (invalid) {
      invalid.reportValidity();
      return;
    }
    if (step < steps.length - 1) {
      step += 1;
      paint();
      window.scrollTo({ top: 140, behavior: 'smooth' });
      return;
    }

    if (!form.consent.checked) {
      toast('Please check the consent box so our team can contact you.');
      return;
    }

    const fd = new FormData(form);
    const body = Object.fromEntries(fd);
    body.preferences = fd.getAll('pref');
    body.needsTransport = form.needsTransport.checked;
    body.consent = form.consent.checked;
    body.clientType = body.category;

    const btn = document.querySelector('#next');
    btn.disabled = true;
    try {
      const result = await api('/api/public/applications', { method: 'POST', body });
      toast(`Request ${result.reference} received!`);
      wrap.innerHTML = `
        <div class="card form-card">
          <div class="confirm-box">
            <h3>Housing Request Received</h3>
            <div class="ref-pill">Reference: ${esc(result.reference)}</div>
            <p>${esc(result.message)}</p>
            <p class="hint"><strong>Summary:</strong> ${esc(body.fullName)} · ${esc(body.preferredCity)} · ${esc(body.bedrooms)} bed(s) · Budget $${esc(body.budget)}/mo</p>
            <div class="row-actions" style="margin-top:8px">
              <a class="btn btn-primary" href="/properties.html">Browse Properties</a>
              <a class="btn btn-emerald" href="tel:+14844065788">Call +1 (484) 406-5788</a>
              <a class="btn btn-line" href="/apply.html">Submit Another Request</a>
            </div>
          </div>
        </div>`;
      window.scrollTo({ top: 120, behavior: 'smooth' });
    } catch (error) {
      btn.disabled = false;
      toast(error.message);
    }
  };

  paint();
}
