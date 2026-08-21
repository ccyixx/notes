// TOTP 服务（RFC 6238 合规）—— 基于 Node 内置 crypto，无第三方依赖
// 算法与 TOTP登录项目 js/totp.js 保持一致：Base32 + HmacSHA1 + 8字节大端 counter + 动态截断 + mod 10^6
const crypto = require('crypto');

const BASE32_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const DEFAULT_DIGITS = 6;
const DEFAULT_PERIOD = 30;
const DEFAULT_WINDOW = 1; // ±1 时间窗（30s 容错）

// Base32 编码（含 = padding，与 Google Authenticator 兼容）
function base32Encode(buffer) {
  let bits = 0;
  let value = 0;
  let output = '';
  for (let i = 0; i < buffer.length; i++) {
    value = (value << 8) | buffer[i];
    bits += 8;
    while (bits >= 5) {
      output += BASE32_CHARS[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) {
    output += BASE32_CHARS[(value << (5 - bits)) & 31];
  }
  while (output.length % 8 !== 0) {
    output += '=';
  }
  return output;
}

// Base32 解码（忽略 padding 与非法字符）
function base32Decode(input) {
  const str = String(input || '').replace(/=+$/, '').toUpperCase();
  let bits = 0;
  let value = 0;
  const out = [];
  for (let i = 0; i < str.length; i++) {
    const idx = BASE32_CHARS.indexOf(str[i]);
    if (idx === -1) continue;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}

// 生成 16 字节随机密钥的 Base32 表示（去除 = padding，与主流验证器 App 兼容）
function generateSecret(bytesLen = 16) {
  return base32Encode(crypto.randomBytes(bytesLen)).replace(/=+$/, '');
}

// 按 counter 生成 6 位 TOTP 码
function generateTOTP(secret, counter, digits = DEFAULT_DIGITS) {
  const buf = Buffer.alloc(8);
  // 8 字节大端 counter
  const high = Math.floor(counter / 0x100000000);
  const low = counter >>> 0;
  buf.writeUInt32BE(high, 0);
  buf.writeUInt32BE(low, 4);

  const key = base32Decode(secret);
  const hmac = crypto.createHmac('sha1', key).update(buf).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const bin =
    ((hmac[offset] & 0x7f) << 24) |
    ((hmac[offset + 1] & 0xff) << 16) |
    ((hmac[offset + 2] & 0xff) << 8) |
    (hmac[offset + 3] & 0xff);
  const code = bin % Math.pow(10, digits);
  return String(code).padStart(digits, '0');
}

// 校验 6 位码：±1 时间窗，常量时间比较防侧信道
function verifyTOTP(secret, token, window = DEFAULT_WINDOW) {
  if (!token || !/^\d+$/.test(String(token))) return false;
  const normalized = String(token).trim();
  if (normalized.length !== DEFAULT_DIGITS) return false;

  const now = Math.floor(Date.now() / 1000);
  const counter = Math.floor(now / DEFAULT_PERIOD);
  for (let i = -window; i <= window; i++) {
    const expected = generateTOTP(secret, counter + i);
    const a = Buffer.from(expected);
    const b = Buffer.from(normalized);
    if (a.length === b.length && crypto.timingSafeEqual(a, b)) {
      return true;
    }
  }
  return false;
}

// 生成 otpauth URL（供验证器 App 扫码）
function buildOtpauthUrl(username, secret, issuer = 'My留言板') {
  const label = encodeURIComponent(`${issuer}:${username || 'user'}`);
  const params = new URLSearchParams({
    secret,
    issuer,
    digits: String(DEFAULT_DIGITS),
    period: String(DEFAULT_PERIOD)
  });
  return `otpauth://totp/${label}?${params.toString()}`;
}

// ==================== AES-256-GCM 加密/解密 ====================

// 使用 AES-256-GCM 加密 TOTP secret
// 返回格式：hex(iv) + ':' + hex(authTag) + ':' + hex(ciphertext)
function encryptSecret(plainSecret, encryptionKey) {
  const key = Buffer.from(encryptionKey, 'hex');
  if (key.length !== 32) {
    throw new Error('加密密钥必须是 64 位十六进制（32 字节）');
  }
  const iv = crypto.randomBytes(16);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plainSecret, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return iv.toString('hex') + ':' + authTag.toString('hex') + ':' + encrypted.toString('hex');
}

// 解密
function decryptSecret(encryptedData, encryptionKey) {
  const key = Buffer.from(encryptionKey, 'hex');
  if (key.length !== 32) {
    throw new Error('加密密钥必须是 64 位十六进制（32 字节）');
  }
  const parts = String(encryptedData || '').split(':');
  if (parts.length !== 3) {
    throw new Error('加密数据格式无效');
  }
  const iv = Buffer.from(parts[0], 'hex');
  const authTag = Buffer.from(parts[1], 'hex');
  const encrypted = Buffer.from(parts[2], 'hex');
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(authTag);
  return decipher.update(encrypted, null, 'utf8') + decipher.final('utf8');
}

module.exports = {
  base32Encode,
  base32Decode,
  generateSecret,
  generateTOTP,
  verifyTOTP,
  buildOtpauthUrl,
  encryptSecret,
  decryptSecret,
  DEFAULT_PERIOD,
  DEFAULT_DIGITS
};
