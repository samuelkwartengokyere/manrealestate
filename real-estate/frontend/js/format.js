export function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

export function money(amount, currency) {
  if (amount == null || amount === '' || !currency) return '—';
  try {
    return new Intl.NumberFormat(undefined, {
      style: 'currency', currency, maximumFractionDigits: Number(amount) % 1 ? 2 : 0
    }).format(Number(amount));
  } catch {
    return `${currency} ${Number(amount).toLocaleString()}`;
  }
}

export function when(value) {
  if (!value) return '—';
  const date = new Date(String(value).length === 10 ? `${value}T00:00:00` : value);
  if (Number.isNaN(date.getTime())) return esc(value);
  return new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short', year: 'numeric' }).format(date);
}

export function labelize(value) {
  return String(value || '').replaceAll('_', ' ');
}

const BADGES = {
  available: ['Move-in Ready', 'b-ok'],
  occupied: ['Occupied', 'b-info'],
  reserved: ['Reserved', 'b-warn'],
  maintenance: ['In Maintenance', 'b-bad'],
  archived: ['Archived', ''],
  published: ['Published', 'b-ok'],
  unpublished: ['Unpublished', ''],
  pending: ['Pending', 'b-warn'],
  verified: ['Verified', 'b-ok'],
  rejected: ['Needs Changes', 'b-bad'],
  submitted: ['New Request', 'b-info'],
  under_review: ['In Review', 'b-info'],
  info_requested: ['Info Needed', 'b-warn'],
  assessed: ['Assessed', 'b-info'],
  approved: ['Approved', 'b-ok'],
  declined: ['Declined', 'b-bad'],
  offered: ['Offer Sent', 'b-warn'],
  allocated: ['Placed', 'b-ok'],
  withdrawn: ['Withdrawn', ''],
  paid: ['Paid', 'b-ok'],
  partial: ['Part Paid', 'b-warn'],
  open: ['Open', 'b-info'],
  replied: ['Replied', 'b-ok'],
  overdue: ['Overdue', 'b-bad'],
  void: ['Void', ''],
  active: ['Active', 'b-ok'],
  expiring: ['Ending Soon', 'b-warn'],
  ended: ['Ended', ''],
  exited: ['Exited', ''],
  completed: ['Complete', 'b-ok'],
  confirmed: ['Confirmed', 'b-ok'],
  in_progress: ['In Progress', 'b-info'],
  assigned: ['Assigned', 'b-info'],
  scheduled: ['Scheduled', 'b-info'],
  reviewed: ['Reviewed', 'b-info'],
  emergency: ['Emergency', 'b-bad'],
  high: ['Urgent', 'b-bad'],
  medium: ['Standard', 'b-warn'],
  low: ['Flexible', ''],
  urgent: ['Urgent', 'b-bad'],
  commercial: ['Standard', ''],
  subsidised: ['Family / Affordable', 'b-ok'],
  sponsored: ['Insurance / Partner', 'b-info'],
  corporate: ['Luxury / Corporate', 'b-info'],
  intake: ['Intake', 'b-bad'],
  temporary: ['Temporary', 'b-warn'],
  transitioning: ['Transitioning', 'b-info'],
  permanent: ['Permanent', 'b-ok'],
  closed: ['Closed', ''],
  quote_requested: ['Quote Requested', 'b-warn'],
  quoted: ['Quoted', 'b-info'],
  in_transit: ['In Transit', 'b-info'],
  delivered: ['Delivered', 'b-ok'],
  cancelled: ['Cancelled', 'b-bad'],
  owner_message: ['Message to Owner', 'b-info'],
  housing_enquiry: ['Property Enquiry', 'b-ok'],
  viewing: ['Viewing Request', 'b-info'],
  callback: ['Callback Requested', 'b-warn']
};

export function badge(status) {
  const [text, cls] = BADGES[status] || [labelize(status), ''];
  return `<span class="badge ${cls}"><i></i>${esc(text)}</span>`;
}

export const FALLBACK_PROPERTY_IMAGE = 'https://images.unsplash.com/photo-1600585154340-be6161a56a0c?auto=format&fit=crop&fm=webp&w=760&q=75';

export function optimizeImageUrl(url, width = 800, quality = 75) {
  const raw = String(url || '').trim();
  if (!raw || !raw.includes('images.unsplash.com/')) return raw;
  try {
    const parsed = new URL(raw);
    parsed.searchParams.set('auto', 'format');
    parsed.searchParams.set('fit', 'crop');
    parsed.searchParams.set('fm', 'webp');
    parsed.searchParams.set('w', String(width));
    parsed.searchParams.set('q', String(quality));
    return parsed.toString();
  } catch {
    return raw;
  }
}

export function homeCard(property) {
  const low = document.documentElement.getAttribute('data-data') === 'low';
  const imgUrl = !low ? (optimizeImageUrl(property.coverImage, 760, 75) || FALLBACK_PROPERTY_IMAGE) : '';
  const isFurnished = (property.amenities || []).some((a) => String(a).toLowerCase().includes('furnished'));
  const regionPart = property.region ? `, ${property.region}` : '';
  return `<a class="card home-card" href="/property.html?id=${property.id}">
    <div class="photo">
      ${imgUrl ? `<img src="${esc(imgUrl)}" alt="${esc(property.title)}" loading="lazy" decoding="async" width="760" height="475" onerror="this.onerror=null;this.src='${FALLBACK_PROPERTY_IMAGE}'">` : ''}
      <div class="float-badges">
        ${badge(property.status)}
        ${isFurnished ? '<span class="badge b-info">Furnished</span>' : ''}
        ${property.programme && property.programme !== 'commercial' ? badge(property.programme) : ''}
      </div>
    </div>
    <div class="body">
      <div class="card-loc">
        <span>${esc(property.city)}${esc(regionPart)}</span>
        <span>${esc(labelize(property.type))}</span>
      </div>
      <h3>${esc(property.title)}</h3>
      <div class="price price-note">Flexible &amp; Negotiable <small>· Contact for rates</small></div>
      <div class="card-specs">
        <span>${property.bedrooms} Bed${property.bedrooms === 1 ? '' : 's'}</span>
        <span>${property.bathrooms} Bath${property.bathrooms === 1 ? '' : 's'}</span>
        ${property.sizeSqm ? `<span>${Math.round(property.sizeSqm * 10.764).toLocaleString()} sq ft</span>` : ''}
      </div>
      <div class="card-foot">
        <span>Manrealestate &amp; Logistics</span>
        <span class="view-link">View Details &amp; Enquire →</span>
      </div>
    </div>
  </a>`;
}
