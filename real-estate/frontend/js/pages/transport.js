import { api, toast } from '../api.js';
import { getSiteMeta } from '../chrome.js';
import { esc } from '../format.js';

export async function init() {
  const meta = (await getSiteMeta()) || { countries: [] };
  const form = document.querySelector('#quote');
  const wrap = document.querySelector('#quote-wrap');
  form.branchId.innerHTML = meta.countries.flatMap((c) => c.branches.map((b) => `<option value="${b.id}" ${b.name === 'Whitestown' ? 'selected' : ''}>${esc(b.city)}, ${esc(c.name)}</option>`)).join('');

  form.onsubmit = async (event) => {
    event.preventDefault();
    const button = form.querySelector('[type=submit]');
    const fd = new FormData(form);
    const body = Object.fromEntries(fd);
    body.serviceOptions = fd.getAll('serviceOption');
    button.disabled = true;
    try {
      const result = await api('/api/public/transport-quotes', { method: 'POST', body });
      toast(`${result.reference} received.`);
      wrap.innerHTML = `
        <div class="card form-card">
          <div class="confirm-box">
            <h3>Expedited Logistics Request Received</h3>
            <div class="ref-pill">Dispatch Ref: ${esc(result.reference)}</div>
            <p>${esc(result.message)}</p>
            <p class="hint"><strong>Route:</strong> ${esc(body.pickup)} → ${esc(body.dropoff)} (${esc(body.window)})</p>
            <div class="row-actions" style="margin-top:8px">
              <a class="btn btn-emerald" href="tel:+14844065788">Call Dispatch +1 (484) 406-5788</a>
              <a class="btn btn-line" href="/transport.html">Request Another Quote</a>
            </div>
          </div>
        </div>`;
      window.scrollTo({ top: 120, behavior: 'smooth' });
    } catch (error) {
      toast(error.message);
      button.disabled = false;
    }
  };
}
