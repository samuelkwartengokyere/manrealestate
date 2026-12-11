function verifyCharge({ provider, method, countryMethods }) {
  const enabled = countryMethods || [];
  if (provider === 'adjustment') return { ok: true, provider: 'adjustment' };
  if (!enabled.includes(method) && method !== 'adjustment') {
    return { ok: false, error: 'That payment method is not enabled for this country.' };
  }
  if (provider === 'manual') {
    if (!['momo', 'bank', 'card', 'cash'].includes(method)) {
      return { ok: false, error: 'Choose a payment method.' };
    }
    return { ok: true, provider: 'manual' };
  }
  if (provider === 'demo') {
    if (method === 'cash') {
      return { ok: false, error: 'Cash is recorded by a finance officer.' };
    }
    if (!['momo', 'bank', 'card'].includes(method)) {
      return { ok: false, error: 'Choose Mobile Money, card or bank transfer.' };
    }
    return { ok: true, provider: 'demo' };
  }
  return { ok: false, error: 'This payment provider is not available.' };
}

module.exports = { verifyCharge };
