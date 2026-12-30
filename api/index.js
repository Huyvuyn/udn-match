import { handleApi, sendJson } from '../server/apiHandler.mjs';

export const config = {
  api: {
    bodyParser: false
  }
};

export default async function handler(req, res) {
  try {
    const host = req.headers['x-forwarded-host'] || req.headers.host || 'localhost';
    const proto = String(req.headers['x-forwarded-proto'] || 'https').split(',')[0].trim();
    const parsedUrl = new URL(req.url || '/api/health', `${proto}://${host}`);
    await handleApi(req, res, parsedUrl);
  } catch (err) {
    console.error('[UDN Match Vercel API Error]', err);
    if (!res.headersSent) {
      sendJson(res, 500, { error: err?.message || 'Lỗi máy chủ nội bộ.' });
    }
  }
}
