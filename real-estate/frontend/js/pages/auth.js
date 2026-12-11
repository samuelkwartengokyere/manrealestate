import { api, toast } from '../api.js';
import { brandLogoSvg } from '../brand.js';

function sun() {
  return '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2"/><path d="M12 20v2"/><path d="m4.93 4.93 1.41 1.41"/><path d="m17.66 17.66 1.41 1.41"/><path d="M2 12h2"/><path d="M20 12h2"/><path d="m6.34 17.66-1.41 1.41"/><path d="m19.07 4.93-1.41 1.41"/></svg>';
}
function moon() {
  return '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/></svg>';
}
function eyeIcon() {
  return '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/></svg>';
}
function eyeOffIcon() {
  return '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9.88 9.88a3 3 0 1 0 4.24 4.24"/><path d="M10.73 5.08A10.43 10.43 0 0 1 12 5c7 0 10 7 10 7a13.16 13.16 0 0 1-1.67 2.68"/><path d="M6.61 6.61A13.526 13.526 0 0 0 2 12s3 7 10 7a9.74 9.74 0 0 0 5.39-1.61"/><line x1="2" y1="2" x2="22" y2="22"/></svg>';
}

export function init() {
  const logoWrap = document.querySelector('#login-logo');
  if (logoWrap) logoWrap.innerHTML = brandLogoSvg(42);

  const themeBtn = document.querySelector('#login-theme-btn');
  if (themeBtn) {
    const paintTheme = () => {
      const dark = document.documentElement.dataset.theme === 'dark';
      themeBtn.innerHTML = dark ? sun() : moon();
      themeBtn.title = dark ? 'Switch to light mode' : 'Switch to dark mode';
    };
    paintTheme();
    themeBtn.onclick = () => {
      const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
      document.documentElement.dataset.theme = next;
      localStorage.setItem('ih-theme', next);
      paintTheme();
    };
  }

  const pwInput = document.querySelector('#login-password');
  const pwToggle = document.querySelector('#pw-toggle');
  if (pwInput && pwToggle) {
    const paintPwIcon = () => {
      const visible = pwInput.type === 'text';
      pwToggle.innerHTML = visible ? eyeOffIcon() : eyeIcon();
      pwToggle.setAttribute('aria-label', visible ? 'Hide password' : 'Show password');
      pwToggle.setAttribute('title', visible ? 'Hide password' : 'Show password');
      pwToggle.setAttribute('aria-pressed', String(visible));
    };
    paintPwIcon();
    pwToggle.onclick = () => {
      pwInput.type = pwInput.type === 'password' ? 'text' : 'password';
      paintPwIcon();
      pwInput.focus();
    };
  }

  const login = document.querySelector('#login');
  if (!login) return;

  const demoBtn = document.querySelector('#demo-admin');
  if (demoBtn) {
    demoBtn.onclick = () => {
      login.email.value = 'manrealestate@manrealestateandlogisticsllc.com';
      login.password.value = 'manrealestate@manrealestateandlogisticsllc.com';
      login.requestSubmit();
    };
  }

  login.onsubmit = async (event) => {
    event.preventDefault();
    const btn = document.querySelector('#login-submit');
    btn.disabled = true;
    try {
      await api('/api/auth/login', {
        method: 'POST',
        body: {
          email: login.email.value,
          password: login.password.value
        }
      });
      toast('Welcome back, System Administrator!');
      location.href = new URLSearchParams(location.search).get('next') || '/portal.html#/overview';
    } catch (error) {
      toast(error.message);
      btn.disabled = false;
    }
  };
}

init();
