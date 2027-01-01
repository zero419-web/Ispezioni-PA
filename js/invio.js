/**
 * 📤 Trasmissione all'Ente: a blocchi, ripristinabile, con verifica SHA-256 lato server.
 * Licenza: EUPL v1.2.
 */
const API = './api/index.php';
const CHUNK = 768 * 1024;

export class SendError extends Error {
    constructor(message, retry, status = 0) { super(message); this.retry = retry; this.status = status; }
}

async function call(action, profile, { params = {}, body, type, timeout = 90000 } = {}) {
    const query = new URLSearchParams({ a: action, ...params });
    let res;
    // L'invio passa solo dal Service Worker: se non controlla la pagina, non si trasmette.
    if (!navigator.serviceWorker?.controller) throw new SendError('Motore di sicurezza non attivo: ricarica la pagina.', true);
    try {
        res = await fetch(`${API}?${query}`, {
            method: 'POST',
            headers: { 'X-Matricola': profile.matricola, 'X-Token': profile.token || '', ...(type ? { 'Content-Type': type } : {}) },
            body,
            cache: 'no-store',
            credentials: 'omit',
            signal: AbortSignal.timeout(timeout)
        });
    } catch (_) {
        throw new SendError('Server dell\'Ente non raggiungibile.', true);
    }
    const json = await res.json().catch(() => null);
    if (!res.ok || !json?.ok) {
        const message = json?.error || (json ? `Errore ${res.status}` : 'Il server non ha risposto correttamente: verifica che PHP sia attivo.');
        throw new SendError(message, res.status >= 500 || res.status === 429 || res.status === 409 && json?.retry, res.status);
    }
    return json;
}

export const ping = (profile) => call('ping', profile, { timeout: 15000 });

/**
 * @param {object} profile  { matricola, token, ... }
 * @param {object} pratica  dati del verbale (senza miniature)
 * @param {Array}  files    [{ id, name, mime, size, sha256, caption, kind }]
 * @param {(id:string)=>Promise<Uint8Array>} read
 */
export async function sendPratica(profile, pratica, files, read, onProgress) {
    const init = await call('init', profile, { type: 'application/json', body: JSON.stringify({ pratica, files }) });
    if (init.receipt) return init.receipt;
    const total = files.reduce((n, f) => n + f.size, 0) || 1;
    let done = files.reduce((n, f) => n + Math.min(init.offsets[f.id] || 0, f.size), 0);
    onProgress?.(done / total);
    for (const file of files) {
        let offset = init.offsets[file.id] || 0;
        if (offset >= file.size) continue;
        const bytes = await read(file.id);
        while (offset < file.size) {
            // Blocchi di dimensione casuale (metà-intero CHUNK) per non avere un traffico sempre uguale.
            const size = CHUNK / 2 + (crypto.getRandomValues(new Uint32Array(1))[0] % (CHUNK / 2));
            const slice = bytes.subarray(offset, offset + size);
            const res = await call('chunk', profile, {
                params: { p: pratica.id, f: file.id, offset: String(offset) },
                type: 'application/octet-stream',
                body: slice
            });
            done += res.offset - offset;
            offset = res.offset;
            onProgress?.(done / total);
        }
        bytes.fill(0);
    }
    return (await call('commit', profile, { params: { p: pratica.id }, timeout: 180000 })).receipt;
}
