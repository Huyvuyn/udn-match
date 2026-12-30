import net from 'node:net';
import tls from 'node:tls';

const IS_PRODUCTION =
  process.env.NODE_ENV === 'production' || process.env.VERCEL_ENV === 'production';
const ALLOW_DEV_OTP =
  process.env.ALLOW_DEV_OTP !== undefined
    ? process.env.ALLOW_DEV_OTP.toLowerCase() === 'true'
    : !IS_PRODUCTION;

export function getActiveMailProvider() {
  if (process.env.RESEND_API_KEY) return 'resend';
  if (process.env.BREVO_API_KEY) return 'brevo';
  if (process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS) return 'smtp';
  if (process.env.UDN_OTP_WEBHOOK_URL) return 'webhook';
  return ALLOW_DEV_OTP ? 'local_inbox' : 'unconfigured';
}

function buildOtpEmailHtml({ code, schoolFullName, email }) {
  return `<!doctype html>
<html lang="vi">
<body style="margin:0;padding:24px;background:#09090d;font-family:Helvetica,Arial,sans-serif;color:#ffffff;">
  <div style="max-width:460px;margin:0 auto;background:#111118;border:1px solid #2b2b38;border-radius:6px;padding:28px;">
    <div style="font-size:22px;letter-spacing:-0.02em;margin-bottom:6px;">
      <strong style="color:#ffffff;">udnmatch</strong>
      <span style="color:#ff3b5c;font-size:12px;margin-left:6px;letter-spacing:0.14em;">ĐHĐN</span>
    </div>
    <p style="margin:0 0 18px;font-size:13px;color:#a1a1b5;">
      Xác thực tài khoản sinh viên ${schoolFullName}
    </p>
    <p style="margin:0 0 12px;font-size:14px;line-height:1.5;color:#e4e4ee;">
      Xin chào, đây là mã xác thực OTP 6 chữ số để đăng nhập vào <strong>UDN Match</strong> bằng email <strong>${email}</strong>:
    </p>
    <div style="margin:20px 0;padding:16px;text-align:center;background:#050508;border:1px dashed #ff3b5c;border-radius:4px;font-family:Consolas,monospace;font-size:30px;font-weight:700;letter-spacing:0.32em;color:#ffffff;">
      ${code}
    </div>
    <p style="margin:0;font-size:12px;line-height:1.5;color:#8e8ea3;">
      Mã có hiệu lực trong <strong>5 phút</strong>. Không chia sẻ mã này cho bất kỳ ai. Nếu bạn không yêu cầu đăng nhập, hãy bỏ qua email này.
    </p>
  </div>
</body>
</html>`;
}

function encodeMimeHeaderUtf8(str) {
  return `=?UTF-8?B?${Buffer.from(str, 'utf8').toString('base64')}?=`;
}

/**
 * Minimal zero-dependency TLS / STARTTLS SMTP client (supports Gmail App Password, Outlook, Zoho, University SMTP).
 */
async function sendViaSmtp({ to, subject, html, text }) {
  const host = process.env.SMTP_HOST;
  const port = Number(process.env.SMTP_PORT || 465);
  const user = process.env.SMTP_USER;
  const pass = process.env.SMTP_PASS;
  const from = process.env.MAIL_FROM || user;
  const useImplicitTls = port === 465 || process.env.SMTP_SECURE === 'true';

  const openSocket = () =>
    new Promise((resolve, reject) => {
      const sock = useImplicitTls
        ? tls.connect({ host, port, servername: host, rejectUnauthorized: true })
        : net.connect({ host, port });
      sock.setTimeout(15000);
      sock.once('error', reject);
      sock.once('timeout', () => {
        sock.destroy();
        reject(new Error('Hết thời gian kết nối tới máy chủ SMTP.'));
      });
      sock.once(useImplicitTls ? 'secureConnect' : 'connect', () => resolve(sock));
    });

  let sock = await openSocket();

  const readResponse = (s) =>
    new Promise((resolve, reject) => {
      let buf = '';
      const onData = (chunk) => {
        buf += chunk.toString('utf8');
        const lines = buf.split('\r\n').filter(Boolean);
        const last = lines[lines.length - 1] || '';
        if (/^\d{3} /.test(last)) {
          cleanup();
          resolve({ code: Number(last.slice(0, 3)), raw: buf });
        }
      };
      const onErr = (e) => {
        cleanup();
        reject(e);
      };
      const cleanup = () => {
        s.off('data', onData);
        s.off('error', onErr);
      };
      s.on('data', onData);
      s.on('error', onErr);
    });

  const cmd = async (line, expectedCodes) => {
    sock.write(`${line}\r\n`);
    const resp = await readResponse(sock);
    if (!expectedCodes.includes(resp.code)) {
      throw new Error(`SMTP error (${resp.code}): ${resp.raw.trim()}`);
    }
    return resp;
  };

  try {
    const greet = await readResponse(sock);
    if (greet.code !== 220) throw new Error(`SMTP greeting failed: ${greet.raw}`);

    await cmd('EHLO udnmatch.local', [250]);

    if (!useImplicitTls) {
      await cmd('STARTTLS', [220]);
      sock = await new Promise((resolve, reject) => {
        const upgraded = tls.connect({
          socket: sock,
          servername: host,
          rejectUnauthorized: true
        });
        upgraded.once('secureConnect', () => resolve(upgraded));
        upgraded.once('error', reject);
      });
      await cmd('EHLO udnmatch.local', [250]);
    }

    await cmd('AUTH LOGIN', [334]);
    await cmd(Buffer.from(user, 'utf8').toString('base64'), [334]);
    await cmd(Buffer.from(pass, 'utf8').toString('base64'), [235]);

    const envelopeFrom = (from.match(/<([^>]+)>/)?.[1] || from).trim();
    await cmd(`MAIL FROM:<${envelopeFrom}>`, [250]);
    await cmd(`RCPT TO:<${to}>`, [250, 251]);
    await cmd('DATA', [354]);

    const boundary = `udn_${Date.now().toString(16)}`;
    const messageBody = [
      `From: ${from}`,
      `To: <${to}>`,
      `Subject: ${encodeMimeHeaderUtf8(subject)}`,
      'MIME-Version: 1.0',
      `Content-Type: multipart/alternative; boundary="${boundary}"`,
      '',
      `--${boundary}`,
      'Content-Type: text/plain; charset=UTF-8',
      'Content-Transfer-Encoding: base64',
      '',
      Buffer.from(text, 'utf8').toString('base64'),
      `--${boundary}`,
      'Content-Type: text/html; charset=UTF-8',
      'Content-Transfer-Encoding: base64',
      '',
      Buffer.from(html, 'utf8').toString('base64'),
      `--${boundary}--`,
      '.'
    ].join('\r\n');

    await cmd(messageBody, [250]);
    await cmd('QUIT', [221, 250]).catch(() => {});
  } finally {
    sock.end();
  }
}

export async function deliverOtpEmail({ email, school, code }) {
  const provider = getActiveMailProvider();
  const subject = `[UDN Match] Mã xác thực sinh viên ĐHĐN: ${code}`;
  const text = `Mã xác thực OTP đăng nhập UDN Match (${school.fullName}) của bạn là: ${code}. Mã có hiệu lực trong 5 phút.`;
  const html = buildOtpEmailHtml({ code, schoolFullName: school.fullName, email });
  const mailFrom = process.env.MAIL_FROM || 'UDN Match <no-reply@udnmatch.vn>';

  if (provider === 'resend') {
    const resp = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        from: mailFrom,
        to: [email],
        subject,
        html,
        text
      })
    });
    if (!resp.ok) {
      const detail = await resp.text().catch(() => '');
      throw new Error(`Không gửi được email qua Resend (${resp.status}): ${detail.slice(0, 160)}`);
    }
    return { deliveryMode: 'email', provider: 'resend' };
  }

  if (provider === 'brevo') {
    const senderMatch = mailFrom.match(/^(.*)<([^>]+)>$/);
    const senderName = senderMatch ? senderMatch[1].trim() || 'UDN Match' : 'UDN Match';
    const senderEmail = senderMatch ? senderMatch[2].trim() : mailFrom.trim();
    const resp = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: {
        'api-key': process.env.BREVO_API_KEY,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        sender: { name: senderName, email: senderEmail },
        to: [{ email }],
        subject,
        htmlContent: html,
        textContent: text
      })
    });
    if (!resp.ok) {
      const detail = await resp.text().catch(() => '');
      throw new Error(`Không gửi được email qua Brevo (${resp.status}): ${detail.slice(0, 160)}`);
    }
    return { deliveryMode: 'email', provider: 'brevo' };
  }

  if (provider === 'smtp') {
    await sendViaSmtp({ to: email, subject, html, text });
    return { deliveryMode: 'email', provider: 'smtp' };
  }

  if (provider === 'webhook') {
    const resp = await fetch(process.env.UDN_OTP_WEBHOOK_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(process.env.UDN_OTP_WEBHOOK_SECRET
          ? { 'X-Webhook-Secret': process.env.UDN_OTP_WEBHOOK_SECRET }
          : {})
      },
      body: JSON.stringify({
        secret: process.env.UDN_OTP_WEBHOOK_SECRET || undefined,
        to: email,
        schoolCode: school.code,
        schoolName: school.fullName,
        code,
        subject,
        html,
        text,
        expiresInMinutes: 5
      })
    });
    if (!resp.ok) {
      throw new Error(`Webhook gửi OTP trả về lỗi (${resp.status}).`);
    }
    const bodyResp = await resp.json().catch(() => null);
    if (bodyResp && bodyResp.ok === false) {
      throw new Error(bodyResp.error || 'Webhook gửi OTP từ chối yêu cầu.');
    }
    return { deliveryMode: 'email', provider: 'webhook' };
  }

  // Strictly block devOtp in production!
  if (IS_PRODUCTION || !ALLOW_DEV_OTP) {
    const err = new Error(
      'Máy chủ chưa cấu hình dịch vụ gửi email OTP thật (RESEND_API_KEY, BREVO_API_KEY hoặc SMTP_HOST). Vui lòng liên hệ quản trị viên.'
    );
    err.statusCode = 503;
    throw err;
  }

  console.log(`[UDN Match Local Dev OTP] ${email} (${school.code}) -> ${code} (hết hạn sau 5 phút)`);
  return { deliveryMode: 'local_inbox', provider: 'local_inbox', devOtp: code };
}
