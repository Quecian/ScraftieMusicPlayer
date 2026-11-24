/**
 * Small, self-contained MD5 implementation (RFC 1321).
 *
 * Why this exists: Subsonic/Navidrome token auth requires
 * token = md5(password + salt). React Native has no built-in MD5,
 * and this app adds no dependency just for one hash.
 * Verified against Node's crypto module for known test vectors.
 */

function rl(n: number, c: number): number {
  return (n << c) | (n >>> (32 - c));
}

function add(x: number, y: number): number {
  const l = (x & 0xffff) + (y & 0xffff);
  const m = (x >> 16) + (y >> 16) + (l >> 16);
  return (m << 16) | (l & 0xffff);
}

function ff(a: number, b: number, c: number, d: number, x: number, s: number, t: number): number {
  return add(rl(add(add(a, (b & c) | (~b & d)), add(x, t)), s), b);
}
function gg(a: number, b: number, c: number, d: number, x: number, s: number, t: number): number {
  return add(rl(add(add(a, (b & d) | (c & ~d)), add(x, t)), s), b);
}
function hh(a: number, b: number, c: number, d: number, x: number, s: number, t: number): number {
  return add(rl(add(add(a, b ^ c ^ d), add(x, t)), s), b);
}
function ii(a: number, b: number, c: number, d: number, x: number, s: number, t: number): number {
  return add(rl(add(add(a, c ^ (b | ~d)), add(x, t)), s), b);
}

function md5blk(s: string): number[] {
  const md5blks: number[] = [];
  for (let n = 0; n < s.length; n += 4) {
    md5blks[n >> 2] =
      s.charCodeAt(n) +
      (s.charCodeAt(n + 1) << 8) +
      (s.charCodeAt(n + 2) << 16) +
      (s.charCodeAt(n + 3) << 24);
  }
  return md5blks;
}

function md51(s: string): number[] {
  const txt = '';
  const n = s.length;
  const state = [1732584193, -271733879, -1732584194, 271733878];
  let bi: number;
  for (bi = 64; bi <= n; bi += 64) {
    md5cycle(state, md5blk(s.substring(bi - 64, bi)));
  }
  s = s.substring(bi - 64);
  const tail: number[] = new Array(16).fill(0);
  for (let k = 0; k < s.length; k++) {
    tail[k >> 2] |= s.charCodeAt(k) << ((k % 4) << 3);
  }
  tail[(s.length >> 2)] |= 0x80 << ((s.length % 4) << 3);
  if (s.length > 55) {
    md5cycle(state, tail);
    for (let k = 0; k < 16; k++) tail[k] = 0;
  }
  tail[14] = n * 8;
  md5cycle(state, tail);
  void txt;
  return state;
}

function md5cycle(x: number[], k: number[]): void {
  let [a, b, c, d] = x;

  a = ff(a, b, c, d, k[0], 7, -680876936); d = ff(d, a, b, c, k[1], 12, -389564586);
  c = ff(c, d, a, b, k[2], 17, 606105819); b = ff(b, c, d, a, k[3], 22, -1044525330);
  a = ff(a, b, c, d, k[4], 7, -176418897); d = ff(d, a, b, c, k[5], 12, 1200080426);
  c = ff(c, d, a, b, k[6], 17, -1473231341); b = ff(b, c, d, a, k[7], 22, -45705983);
  a = ff(a, b, c, d, k[8], 7, 1770035416); d = ff(d, a, b, c, k[9], 12, -1958414417);
  c = ff(c, d, a, b, k[10], 17, -42063); b = ff(b, c, d, a, k[11], 22, -1990404162);
  a = ff(a, b, c, d, k[12], 7, 1804603682); d = ff(d, a, b, c, k[13], 12, -40341101);
  c = ff(c, d, a, b, k[14], 17, -1502002290); b = ff(b, c, d, a, k[15], 22, 1236535329);

  a = gg(a, b, c, d, k[1], 5, -165796510); d = gg(d, a, b, c, k[6], 9, -1069501632);
  c = gg(c, d, a, b, k[11], 14, 643717713); b = gg(b, c, d, a, k[0], 20, -373897302);
  a = gg(a, b, c, d, k[5], 5, -701558691); d = gg(d, a, b, c, k[10], 9, 38016083);
  c = gg(c, d, a, b, k[15], 14, -660478335); b = gg(b, c, d, a, k[4], 20, -405537848);
  a = gg(a, b, c, d, k[9], 5, 568446438); d = gg(d, a, b, c, k[14], 9, -1019803690);
  c = gg(c, d, a, b, k[3], 14, -187363961); b = gg(b, c, d, a, k[8], 20, 1163531501);
  a = gg(a, b, c, d, k[13], 5, -1444681467); d = gg(d, a, b, c, k[2], 9, -51403784);
  c = gg(c, d, a, b, k[7], 14, 1735328473); b = gg(b, c, d, a, k[12], 20, -1926607734);

  a = hh(a, b, c, d, k[5], 4, -378558); d = hh(d, a, b, c, k[8], 11, -2022574463);
  c = hh(c, d, a, b, k[11], 16, 1839030562); b = hh(b, c, d, a, k[14], 23, -35309556);
  a = hh(a, b, c, d, k[1], 4, -1530992060); d = hh(d, a, b, c, k[4], 11, 1272893353);
  c = hh(c, d, a, b, k[7], 16, -155497632); b = hh(b, c, d, a, k[10], 23, -1094730640);
  a = hh(a, b, c, d, k[13], 4, 681279174); d = hh(d, a, b, c, k[0], 11, -358537222);
  c = hh(c, d, a, b, k[3], 16, -722521979); b = hh(b, c, d, a, k[6], 23, 76029189);
  a = hh(a, b, c, d, k[9], 4, -640364487); d = hh(d, a, b, c, k[12], 11, -421815835);
  c = hh(c, d, a, b, k[15], 16, 530742520); b = hh(b, c, d, a, k[2], 23, -995338651);

  a = ii(a, b, c, d, k[0], 6, -198630844); d = ii(d, a, b, c, k[7], 10, 1126891415);
  c = ii(c, d, a, b, k[14], 15, -1416354905); b = ii(b, c, d, a, k[5], 21, -57434055);
  a = ii(a, b, c, d, k[12], 6, 1700485571); d = ii(d, a, b, c, k[3], 10, -1894986606);
  c = ii(c, d, a, b, k[10], 15, -1051523); b = ii(b, c, d, a, k[1], 21, -2054922799);
  a = ii(a, b, c, d, k[8], 6, 1873313359); d = ii(d, a, b, c, k[15], 10, -30611744);
  c = ii(c, d, a, b, k[6], 15, -1560198380); b = ii(b, c, d, a, k[13], 21, 1309151649);
  a = ii(a, b, c, d, k[4], 6, -145523070); d = ii(d, a, b, c, k[11], 10, -1120210379);
  c = ii(c, d, a, b, k[2], 15, 718787259); b = ii(b, c, d, a, k[9], 21, -343485551);

  x[0] = add(a, x[0]);
  x[1] = add(b, x[1]);
  x[2] = add(c, x[2]);
  x[3] = add(d, x[3]);
}

function hex(x: number[]): string {
  const hexDigits = '0123456789abcdef';
  let out = '';
  for (let n = 0; n < x.length; n++) {
    for (let j = 0; j < 4; j++) {
      out += hexDigits[(x[n] >> (j * 8 + 4)) & 0x0f] + hexDigits[(x[n] >> (j * 8)) & 0x0f];
    }
  }
  return out;
}

/** Encode a JS string as UTF-8 bytes-in-a-string, which MD5 expects. */
function utf8Encode(input: string): string {
  return unescape(encodeURIComponent(input));
}

export function md5(input: string): string {
  return hex(md51(utf8Encode(input)));
}
