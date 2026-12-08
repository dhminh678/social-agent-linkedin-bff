'use strict';

/**
 * Số proxy tin cậy đứng trước BFF (dùng để lấy IP thật từ X-Forwarded-For).
 * Chuỗi rỗng, toàn khoảng trắng, số âm hoặc không phải số nguyên được coi là chưa đặt và dùng mặc định:
 * 3 khi chạy trên Render (biến RENDER có giá trị), 0 ở nơi khác.
 *
 * Giá trị 3 trên Render do đo thực tế ngày 18/11: với 1 giới hạn tần suất không có tác dụng (mỗi request mang một IP
 * khác nhau); với 3 một mạng bị 429 ở lần thứ 21 còn mạng khác vẫn dùng được. Số proxy phụ thuộc hạ tầng của Render
 * nên cần đo lại nếu Render đổi kiến trúc.
 */
const RENDER_DEFAULT_PROXY_HOPS = 3;

// Phải khớp Manifest và LinkedInBffAuth.APP_REDIRECT_URI của Android (#90).
const ANDROID_APP_REDIRECT_URI = 'https://social-agent-linkedin-bff.onrender.com/oauth/linkedin/app-callback';
const APP_CALLBACK_PATH = '/oauth/linkedin/app-callback';

/** Đích chỉ do người quản trị cấu hình; HTTPS và path phải giữ hợp đồng App Links. */
function parseAppRedirectUri(raw) {
  if (raw === undefined) return ANDROID_APP_REDIRECT_URI;
  try {
    if (typeof raw !== 'string') throw new Error();
    const uri = new URL(raw.trim());
    if (uri.protocol !== 'https:' || !uri.hostname || uri.username || uri.password ||
        uri.pathname !== APP_CALLBACK_PATH || uri.search || uri.hash) {
      throw new Error();
    }
    return uri.href;
  } catch (_) {
    // Không đưa giá trị cấu hình vào lỗi/log vì có thể chứa query nhạy cảm.
    throw new Error('APP_REDIRECT_URI phải là HTTPS App Link không có query, fragment hoặc thông tin đăng nhập (#90)');
  }
}

/** Đọc cấu hình mà không thay đổi biến môi trường; không ghi log các giá trị. */
function readConfig(env = process.env) {
  return {
    clientId: env.LINKEDIN_MEMBER_CLIENT_ID,
    clientSecret: env.LINKEDIN_MEMBER_CLIENT_SECRET,
    publicUrl: env.BFF_PUBLIC_URL,
    appRedirectUri: parseAppRedirectUri(env.APP_REDIRECT_URI),
    trustedProxyHops: parseTrustedProxyHops(env.TRUSTED_PROXY_HOPS, Boolean(env.RENDER)),
    appLinkSha256Fingerprints: (env.ANDROID_APP_LINK_SHA256_FINGERPRINTS || '')
      .split(/[,\s]+/)
      .map((value) => value.trim().toUpperCase())
      .filter(Boolean),
  };
}

function parseTrustedProxyHops(raw, onRender) {
  const fallback = onRender ? RENDER_DEFAULT_PROXY_HOPS : 0;
  if (raw === undefined || raw === null) return fallback;
  const text = String(raw).trim();
  if (!/^\d+$/.test(text)) return fallback;
  return Number(text);
}

module.exports = { parseTrustedProxyHops, RENDER_DEFAULT_PROXY_HOPS, ANDROID_APP_REDIRECT_URI, APP_CALLBACK_PATH, parseAppRedirectUri, readConfig };
