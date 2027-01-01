/**
 * 🔐 Protezione con password: PDF AES-256 (R6) e ZIP AES-256 (WinZip AE-2). Licenza: EUPL v1.2.
 */
const enc = new TextEncoder();
const rnd = (n) => crypto.getRandomValues(new Uint8Array(n));
export const join = (...a) => { const o = new Uint8Array(a.reduce((n, x) => n + x.length, 0)); let p = 0; for (const x of a) { o.set(x, p); p += x.length; } return o; };
const hex = (b) => Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');

async function cbc(key, iv, data) {
    const k = await crypto.subtle.importKey('raw', key, 'AES-CBC', false, ['encrypt']);
    return new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-CBC', iv }, k, data));
}
async function hashR6(pw, salt, udata) {
    let k = new Uint8Array(await crypto.subtle.digest('SHA-256', join(pw, salt, udata)));
    for (let round = 1; ; round++) {
        const one = join(pw, k, udata);
        const k1 = join(...Array(64).fill(one));
        const e = (await cbc(k.subarray(0, 16), k.subarray(16, 32), k1)).subarray(0, k1.length);
        const mod = e.subarray(0, 16).reduce((s, x) => s + x, 0) % 3;
        k = new Uint8Array(await crypto.subtle.digest(['SHA-256', 'SHA-384', 'SHA-512'][mod], e));
        if (round >= 64 && e[e.length - 1] <= round - 32) return k.subarray(0, 32);
    }
}
export async function pdfLock(password) {
    const key = rnd(32), zero = new Uint8Array(16), none = new Uint8Array(0);
    const entry = async (pw, udata) => {
        const v = rnd(8), s = rnd(8);
        return [join(await hashR6(pw, v, udata), v, s), (await cbc(await hashR6(pw, s, udata), zero, key)).subarray(0, 32)];
    };
    const [u, ue] = await entry(enc.encode(password).subarray(0, 127), none);
    const [o, oe] = await entry(enc.encode(hex(rnd(16))), u);
    const perms = (await cbc(key, zero, join(new Uint8Array([252, 255, 255, 255, 255, 255, 255, 255, 84, 97, 100, 98]), rnd(4)))).subarray(0, 16);
    return {
        dict: `<< /Filter /Standard /V 5 /R 6 /Length 256 /P -4 /CF << /StdCF << /CFM /AESV3 /Length 32 /AuthEvent /DocOpen >> >> /StmF /StdCF /StrF /StdCF /U <${hex(u)}> /UE <${hex(ue)}> /O <${hex(o)}> /OE <${hex(oe)}> /Perms <${hex(perms)}> >>`,
        id: hex(rnd(16)),
        seal: async (data) => { const iv = rnd(16); return join(iv, await cbc(key, iv, data)); }
    };
}

/* AES-256 (sola cifratura): WinZip usa un contatore little-endian che WebCrypto non offre. */
const SBOX = new Uint8Array(256), T = [0, 1, 2, 3].map(() => new Uint32Array(256));
const xt = (a) => ((a << 1) ^ (a & 128 ? 0x11b : 0)) & 255;
{
    let p = 1, q = 1;
    do {
        p ^= xt(p);
        q ^= q << 1; q ^= q << 2; q ^= q << 4; q &= 255; if (q & 128) q ^= 9;
        SBOX[p] = q ^ ((q << 1) | (q >> 7)) ^ ((q << 2) | (q >> 6)) ^ ((q << 3) | (q >> 5)) ^ ((q << 4) | (q >> 4)) ^ 0x63;
    } while (p !== 1);
    SBOX[0] = 0x63;
    for (let i = 0; i < 256; i++) {
        const s = SBOX[i], w = ((xt(s) << 24) | (s << 16) | (s << 8) | (xt(s) ^ s)) >>> 0;
        for (let t = 0; t < 4; t++) T[t][i] = (w >>> (8 * t)) | (w << (32 - 8 * t));
    }
}
const sub = (a, b, c, d) => (SBOX[a >>> 24] << 24) | (SBOX[(b >>> 16) & 255] << 16) | (SBOX[(c >>> 8) & 255] << 8) | SBOX[d & 255];
function ctrLE(key, data) {
    const w = new Uint32Array(60), kv = new DataView(key.buffer, key.byteOffset);
    for (let i = 0, rc = 1; i < 60; i++) {
        if (i < 8) { w[i] = kv.getUint32(i * 4); continue; }
        let t = w[i - 1];
        if (i % 8 === 0) { t = (t << 8) | (t >>> 24); t = sub(t, t, t, t) ^ (rc << 24); rc = xt(rc); }
        else if (i % 8 === 4) t = sub(t, t, t, t);
        w[i] = w[i - 8] ^ t;
    }
    const out = new Uint8Array(data.length), c = new DataView(new ArrayBuffer(16)), ks = new DataView(new ArrayBuffer(16)), s = new Uint32Array(4), n = new Uint32Array(4);
    for (let off = 0, block = 1; off < data.length; off += 16, block++) {
        c.setUint32(0, block, true);
        for (let i = 0; i < 4; i++) s[i] = c.getUint32(i * 4) ^ w[i];
        for (let r = 1; r < 14; r++) {
            for (let i = 0; i < 4; i++) n[i] = T[0][s[i] >>> 24] ^ T[1][(s[(i + 1) & 3] >>> 16) & 255] ^ T[2][(s[(i + 2) & 3] >>> 8) & 255] ^ T[3][s[(i + 3) & 3] & 255] ^ w[r * 4 + i];
            s.set(n);
        }
        for (let i = 0; i < 4; i++) ks.setUint32(i * 4, sub(s[i], s[(i + 1) & 3], s[(i + 2) & 3], s[(i + 3) & 3]) ^ w[56 + i]);
        for (let i = 0; i < 16 && off + i < data.length; i++) out[off + i] = data[off + i] ^ ks.getUint8(i);
    }
    return out;
}
export async function zipSeal(password, bytes) {
    const salt = rnd(16);
    const base = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
    const k = new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-1', salt, iterations: 1000 }, base, 528));
    const data = ctrLE(k.slice(0, 32), bytes);
    const mk = await crypto.subtle.importKey('raw', k.subarray(32, 64), { name: 'HMAC', hash: 'SHA-1' }, false, ['sign']);
    const mac = new Uint8Array(await crypto.subtle.sign('HMAC', mk, data)).subarray(0, 10);
    return join(salt, k.subarray(64, 66), data, mac);
}
