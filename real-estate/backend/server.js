const fs = require('fs');
const path = require('path');

// Load .env file if present (zero-dependency)
const envFile = path.join(__dirname, '..', '.env');
if (fs.existsSync(envFile)) {
  for (const rawLine of fs.readFileSync(envFile, 'utf8').split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq <= 0) continue;
    const k = line.slice(0, eq).trim();
    const v = line.slice(eq + 1).trim().replace(/^(['"])(.*)\1$/, '$2');
    if (k && !(k in process.env)) process.env[k] = v;
  }
}

const express = require('express');
const cookieParser = require('cookie-parser');
const { readSession } = require('./lib');
const { get } = require('./db');
const { ensureFreshFromSupabase } = require('./integrations');
const { mount } = require('./routes');

const app = express();
const port = Number(process.env.PORT || 4317);
const isVercel = Boolean(process.env.VERCEL);
const root = path.join(__dirname, '..', 'frontend');
const publicMediaDir = isVercel
  ? path.join('/tmp', 'mrl-uploads', 'public')
  : path.join(__dirname, '..', 'uploads', 'public');
fs.mkdirSync(publicMediaDir, { recursive: true });

app.set('trust proxy', 1);
app.disable('x-powered-by');
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  next();
});
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: false, limit: '512kb' }));
app.use(cookieParser());
app.use((req, res, next) => {
  const data = readSession(req.cookies?.ihpms_session);
  if (!data) return next();
  const user = get('SELECT * FROM users WHERE id = ?', [data.uid]);
  if (user && user.status === 'active') req.user = user;
  next();
});

app.use('/api', async (req, res, next) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
  if (req.method === 'GET' && req.path !== '/health') {
    try {
      await ensureFreshFromSupabase({ includeOps: !req.path.startsWith('/public') });
    } catch { /* never block request */ }
  }
  next();
});

mount(app);

app.use('/api', (req, res) => {
  res.status(404).json({ error: 'That request does not match an action in Manrealestate and Logistics LLC.' });
});
app.use((err, req, res, next) => {
  if (!req.originalUrl.startsWith('/api')) return next(err);
  const status = err.status || (err.code === 'LIMIT_FILE_SIZE' ? 400 : 500);
  if (status >= 500) console.error(err);
  const message = err.publicMessage
    || (err.code === 'LIMIT_FILE_SIZE' ? 'Files need to be under 5 MB.' : 'Something went wrong. Please try again.');
  res.status(status).json({ error: message });
});

app.get(['/admin', '/admin/', '/admin-access', '/admin-access/'], (req, res) => {
  res.sendFile(path.join(root, 'login.html'));
});

app.use('/media', express.static(publicMediaDir, { maxAge: '7d' }));
app.use('/media', (req, res) => {
  res.status(404).send('Media file not found.');
});
app.use(express.static(root, {
  extensions: ['html'],
  setHeaders: (res, filePath) => {
    if (filePath.endsWith('.js') || filePath.endsWith('.css') || filePath.endsWith('.html')) {
      res.setHeader('Cache-Control', 'no-cache');
    }
  }
}));
app.use((req, res) => {
  const notFoundPage = path.join(root, '404.html');
  if (fs.existsSync(notFoundPage)) {
    return res.status(404).sendFile(notFoundPage);
  }
  res.status(404).send('Not found');
});

if (!isVercel && require.main === module) {
  app.listen(port, () => {
    console.log(`Manrealestate and Logistics LLC is running at http://localhost:${port}`);
  });
}

module.exports = app;
