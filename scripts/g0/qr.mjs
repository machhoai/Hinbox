import { createServer } from 'node:http';
import { randomBytes } from 'node:crypto';
import { spawn } from 'node:child_process';

export function openBrowser(url) {
  if (!/^http:\/\/127\.0\.0\.1:\d+\/[a-f0-9]+$/.test(url)) throw new Error('INVALID_LOCAL_URL');
  const child = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command',
    `Start-Process -FilePath '${url}'`], { windowsHide: true, stdio: 'ignore' });
  child.on('error', () => {});
}

// QR is kept in memory. Only a random route on loopback can read it; no access logs.
export async function createQRViewer() {
  const route = '/' + randomBytes(24).toString('hex');
  let image = null;
  let state = 'Đang lấy mã QR từ Zalo…';
  const server = createServer((req, res) => {
    if (req.headers.host !== `127.0.0.1:${server.address().port}` || req.url !== route) {
      res.writeHead(404).end(); return;
    }
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store',
      'Referrer-Policy': 'no-referrer', 'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'none'; img-src data:; style-src 'unsafe-inline'; frame-ancestors 'none'" });
    const picture = image ? `<img width="320" height="320" alt="Quét mã bằng Zalo trên điện thoại" src="data:image/png;base64,${image}">` : '';
    res.end(`<!doctype html><html lang="vi"><meta charset="utf-8"><meta http-equiv="refresh" content="3"><title>UnifiedInbox · Xác thực Zalo G0</title><body style="font-family:system-ui;max-width:640px;margin:48px auto;padding:24px"><h1>Đăng nhập Zalo · G0</h1><p>${state}</p>${picture}<p>Chỉ xác thực tài khoản bạn muốn thử. Connector không tự gửi tin. Sau khi đăng nhập, quay lại cửa sổ terminal.</p><p>Đây là connector không chính thức. Upstream cảnh báo khả năng tài khoản bị hạn chế. Không mở thêm Zalo Web trong khi thử listener.</p></body></html>`);
  });
  await new Promise((accept, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', accept); });
  return {
    url: `http://127.0.0.1:${server.address().port}${route}`,
    update(value, label) {
      if (value !== null && !/^[A-Za-z0-9+/=\r\n]+$/.test(value)) throw new Error('INVALID_QR_IMAGE');
      image = value;
      // Only fixed labels controlled by the harness, never account display names.
      state = ({ ready: 'Dùng Zalo trên điện thoại quét mã và xác nhận đăng nhập.',
        scanned: 'Đã quét. Hãy xác nhận trên điện thoại.', expired: 'Mã hết hạn. Khởi động lại lệnh thử để lấy mã mới.',
        complete: 'Đã xác thực. Quay lại terminal để tiếp tục.', declined: 'Đã từ chối đăng nhập.' })[label] ?? 'Đang chờ…';
    },
    close: () => { image = null; server.closeAllConnections(); server.close(); },
  };
}
