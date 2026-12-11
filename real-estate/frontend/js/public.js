import { mountChrome } from './chrome.js';

mountChrome();
const page = document.body.dataset.page;
const pages = {
  home: () => import('./pages/home.js'),
  catalog: () => import('./pages/catalog.js'),
  property: () => import('./pages/property.js'),
  apply: () => import('./pages/apply.js'),
  contact: () => import('./pages/contact.js'),
  transport: () => import('./pages/transport.js'),
  auth: () => import('./pages/auth.js')
};
if (pages[page]) pages[page]().then((mod) => mod.init()).catch((error) => console.error(error));
