/**
 * 🏛️ Sopralluoghi PA: cruscotto dell'agente, verbale, foto e allegati, invio all'Ente.
 * Accesso, PIN, passkey e blocco automatico restano quelli del Panzer-Core-Framework (app.js).
 * Licenza: EUPL v1.2.
 */
import * as store from './store.js';
import { VaultLockedError, uuid } from './store.js';
import { STEPS, stepsFor } from './schema.js';
import { PdfDocument, buildZip } from './report.js';
import { sendPratica, ping } from './invio.js';

const $ = (sel, root = document) => root.querySelector(sel);
const MAX_FILE = 25 * 1024 * 1024;
const MAX_FILES = 60;
const STATUS = { bozza: 'Bozza', in_coda: 'In attesa di invio', inviata: 'Inviata' };
const DOC_TYPES = /\.(pdf|jpe?g|png|webp|heic|docx?|xlsx?|odt|ods|txt|p7m|eml|mp4|mov|m4a|mp3)$/i;

let bridge = null;
let unlocked = false;
let lastAsk = 0;
let current = null;      // pratica aperta
let step = 0;
let dirty = false;
let saveTimer = null;
let saveChain = Promise.resolve();
let profile = null;
let cache = [];          // elenco pratiche decifrate (svuotato al blocco)
const pendingPicks = []; // file scelti mentre il caveau era chiuso (es. dopo la fotocamera)
let adding = 0;
let sending = false;
const blocked = new Map(); // invii rifiutati dal server: inutile ripeterli finché non cambia qualcosa
let gpsFix = null;

/* ───────────────────────── utilità DOM ───────────────────────── */
function h(tag, attrs = {}, ...children) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
        if (v === undefined || v === null || v === false) continue;
        if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
        else if (k === 'class') el.className = v;
        else if (k === 'value') el.value = v;
        else if (k === 'checked') el.checked = v;
        else el.setAttribute(k, v === true ? '' : v);
    }
    el.append(...children.flat().filter((c) => c !== null && c !== undefined && c !== false));
    return el;
}

function toast(message, kind = 'info') {
    const box = h('div', { class: `toast toast-${kind}` }, message);
    $('#toasts').append(box);
    setTimeout(() => box.remove(), kind === 'error' ? 7000 : 4000);
}

/** Modale di conferma. Restituisce il valore del pulsante scelto (null = annullato). */
function ask(title, body, buttons) {
    return new Promise((resolve) => {
        const dlg = $('#app-modal');
        const close = (value) => { dlg.close(); resolve(value); };
        dlg.replaceChildren(
            h('h3', {}, title),
            typeof body === 'string' ? h('p', {}, body) : body,
            h('div', { class: 'modal-actions' }, buttons.map((b) => h('button', { type: 'button', class: `btn ${b.class || ''}`, onclick: () => close(b.value) }, b.text)))
        );
        dlg.oncancel = () => resolve(null);
        if (!dlg.open) dlg.showModal();
    });
}
const closeDialogs = () => document.querySelectorAll('dialog[open]').forEach((d) => d.close());

const fmtDate = (v) => v ? new Date(v).toLocaleString('it-IT', { dateStyle: 'short', timeStyle: 'short' }) : '—';
const fmtSize = (n) => n > 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`;
const localNow = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16);
const hex = (buf) => Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, '0')).join('');
const sha256 = async (bytes) => hex(await crypto.subtle.digest('SHA-256', bytes));
const placeOf = (d) => [d.indirizzo, d.civico, d.localita].filter(Boolean).join(', ') || (d.lat ? `GPS ${d.lat}, ${d.lon}` : 'Luogo da indicare');

function validCf(value) {
    const v = value.toUpperCase().replace(/\s/g, '');
    if (/^\d{11}$/.test(v)) return true;
    if (!/^[A-Z]{6}[0-9LMNPQRSTUV]{2}[A-Z][0-9LMNPQRSTUV]{2}[A-Z][0-9LMNPQRSTUV]{3}[A-Z]$/.test(v)) return false;
    const odd = [1, 0, 5, 7, 9, 13, 15, 17, 19, 21, 2, 4, 18, 20, 11, 3, 6, 8, 12, 14, 16, 10, 22, 25, 24, 23];
    let sum = 0;
    for (let i = 0; i < 15; i++) {
        const c = v.charCodeAt(i);
        const n = c <= 57 ? c - 48 : c - 65;
        sum += i % 2 === 0 ? odd[n] : n;
    }
    return String.fromCharCode(65 + (sum % 26)) === v[15];
}

/* ───────────────────────── navigazione ───────────────────────── */
function show(view) {
    document.querySelectorAll('.view').forEach((s) => { s.hidden = s.id !== `view-${view}`; });
    const navView = view === 'editor' ? 'pratiche' : view;
    document.querySelectorAll('.nav button').forEach((b) => b.toggleAttribute('aria-current', b.dataset.view === navView));
    window.scrollTo(0, 0);
}
async function go(view) {
    if (current && view !== 'editor') { await flush(); current = null; }
    show(view);
    if (view === 'home' || view === 'pratiche') await refresh();
}

/* ───────────────────────── blocco / sblocco ───────────────────────── */
function setLockBanner() {
    const waiting = pendingPicks.length > 0 || dirty;
    const banner = $('#lock-banner');
    banner.hidden = unlocked || !waiting;
    $('#lock-text').textContent = waiting
        ? 'Caveau chiuso: ci sono modifiche o foto in attesa. Sblocca per salvarle, non chiudere l\'app.'
        : 'Caveau chiuso: sblocca per vedere e modificare le pratiche.';
}

async function onUnlocked() {
    unlocked = true;
    setLockBanner();
    try {
        profile = await store.getProfile();
        fillProfileForm();
        if (dirty) await flush();
        await drainPicks();
        if (current) renderStep(); else await refresh();
        processQueue();
    } catch (err) { handleError(err); }
}

function onLocked() {
    unlocked = false;
    cache = [];
    profile = null;
    closeDialogs();
    $('#profile-form').reset();
    for (const id of ['#home-list', '#pratiche-list', '#home-stats']) $(id).replaceChildren();
    setLockBanner();
}

function handleError(err) {
    if (err instanceof VaultLockedError) {
        unlocked = false;
        setLockBanner();
        // Risorsa richiesta a caveau chiuso: mostra subito PIN / Passkey (max una volta ogni 3 s).
        if (Date.now() - lastAsk > 3000) { lastAsk = Date.now(); bridge?.unlock(); }
        return;
    }
    console.error(err);
    toast(err?.name === 'QuotaExceededError' ? 'Memoria del dispositivo piena.' : (err?.message || 'Errore imprevisto.'), 'error');
}

/* ───────────────────────── salvataggio ───────────────────────── */
function setSaveState(text, kind = '') {
    const el = $('#editor-save-state');
    el.textContent = text;
    el.dataset.kind = kind;
}
function markDirty() {
    if (!current || current.stato !== 'bozza') return;
    dirty = true;
    setSaveState('Modifiche da salvare…');
    bridge?.touch();
    clearTimeout(saveTimer);
    saveTimer = setTimeout(flush, 700);
}
/** Scritture serializzate: una vecchia non può sovrascrivere una più recente. */
function persist(p) {
    const task = saveChain.then(() => store.savePratica(p));
    saveChain = task.catch(() => {});
    return task;
}
async function flush() {
    clearTimeout(saveTimer);
    if (!current || !dirty) return true;
    dirty = false;
    try {
        await persist(current);
        setSaveState('Salvato sul dispositivo (cifrato)', 'ok');
        return true;
    } catch (err) {
        dirty = true;
        setSaveState('Non salvato: caveau chiuso', 'warn');
        handleError(err);
        return false;
    }
}

/* ───────────────────────── cruscotto ed elenco ───────────────────────── */
async function refresh() {
    if (!unlocked) return;
    try { cache = await store.listPratiche(); }
    catch (err) { return handleError(err); }
    renderHome();
    renderList();
}

function card(p) {
    if (p.unreadable) {
        return h('li', { class: 'pratica unreadable' },
            h('div', {}, h('strong', {}, 'Pratica non leggibile'), h('span', {}, 'Cifrata con un caveau precedente, non più recuperabile.')),
            h('button', { type: 'button', class: 'btn btn-danger btn-sm', onclick: async () => { await store.deletePratica(p.id); refresh(); } }, 'Elimina'));
    }
    const cover = p.files.find((f) => f.thumb);
    return h('li', { class: 'pratica-row' },
        h('button', { type: 'button', class: 'pratica', onclick: () => openPratica(p.id) },
            cover ? h('img', { src: cover.thumb, alt: '' }) : h('span', { class: 'ph', 'aria-hidden': 'true' }, '📍'),
            h('div', {},
                h('strong', {}, placeOf(p.data)),
                h('span', {}, `${p.data.tipo || 'Oggetto da indicare'} · ${fmtDate(p.data.data_ora)}`),
                h('span', { class: 'meta' }, `${p.files.filter((f) => f.kind !== 'verbale').length} file${p.ricevuta ? ' · ' + p.ricevuta.numero : ''}`)),
            h('span', { class: `tag tag-${p.stato}` }, STATUS[p.stato])),
        p.stato === 'bozza' ? h('button', { type: 'button', class: 'btn btn-danger btn-sm', 'aria-label': `Elimina bozza ${placeOf(p.data)}`, onclick: () => deleteDraft(p) }, '🗑️') : null);
}

function renderHome() {
    const ok = cache.filter((p) => !p.unreadable);
    const stat = (n, label, filter) => h('button', { type: 'button', class: 'stat', onclick: () => { $('#pratiche-filter').value = filter; go('pratiche'); } },
        h('b', {}, String(n)), h('span', {}, label));
    $('#home-stats').replaceChildren(
        stat(ok.filter((p) => p.stato === 'bozza').length, 'Bozze', 'bozza'),
        stat(ok.filter((p) => p.stato === 'in_coda').length, 'Da inviare', 'in_coda'),
        stat(ok.filter((p) => p.stato === 'inviata').length, 'Inviate', 'inviata'));
    $('#home-list').replaceChildren(...(cache.length ? cache.slice(0, 5).map(card)
        : [h('li', { class: 'empty' }, 'Nessun sopralluogo registrato. Tocca "Nuovo sopralluogo" per iniziare.')]));
    $('#profile-warning').hidden = Boolean(profile?.nome && profile?.matricola);
}

function renderList() {
    const q = $('#pratiche-search').value.trim().toLowerCase();
    const f = $('#pratiche-filter').value;
    const rows = cache.filter((p) => {
        if (p.unreadable) return !q && !f;
        if (f && p.stato !== f) return false;
        const text = [placeOf(p.data), p.data.tipo, p.data.proprietario_nome, p.data.responsabile_nome, p.data.foglio, p.data.particella, p.ricevuta?.numero].join(' ').toLowerCase();
        return !q || text.includes(q);
    });
    $('#pratiche-list').replaceChildren(...(rows.length ? rows.map(card) : [h('li', { class: 'empty' }, 'Nessuna pratica corrisponde alla ricerca.')]));
}

/* ───────────────────────── editor ───────────────────────── */
async function newPratica() {
    if (!unlocked) return bridge?.unlock();
    const modello = await ask('Nuovo verbale', 'Che cosa devi redigere?',
        [{ text: 'Annulla', value: null, class: 'btn-outline' }, { text: 'Sopralluogo', value: 'sopralluogo', class: 'btn-primary' }, { text: 'Multa', value: 'sanzione', class: 'btn-primary' }]);
    if (!modello) return;
    current = { id: uuid(), stato: 'bozza', createdAt: Date.now(), data: { data_ora: localNow(), ...(modello === 'sanzione' ? { modello } : { urgenza: 'Ordinaria' }) }, files: [], firma: null };
    step = 0;
    dirty = true;
    if (!(await flush())) { current = null; return; }
    openEditor();
    captureGps(true);
}
async function openPratica(id) {
    try {
        await saveChain;
        const p = await store.getPratica(id);
        if (!p) return toast('Pratica non trovata.', 'error');
        current = p;
        step = p.stato === 'bozza' ? 0 : stepsFor(p.data).length - 1;
        dirty = false;
        openEditor();
    } catch (err) { handleError(err); }
}
function openEditor() {
    show('editor');
    setSaveState(current.stato === 'bozza' ? 'Salvataggio automatico attivo' : STATUS[current.stato], current.stato === 'inviata' ? 'ok' : '');
    renderStep();
}

function missing(p) {
    const out = [];
    const d = p.data;
    for (const f of stepsFor(d).flatMap((s) => s.groups.flatMap((g) => g.fields.map((x) => ({ ...x, step: s.id }))))) {
        if (!f.required) continue;
        const v = d[f.id];
        if (f.id === 'indirizzo') { if (!v && !(d.lat && d.lon)) out.push({ step: f.step, text: 'Indirizzo oppure posizione GPS' }); }
        else if (f.id === 'violazioni' && d.violazioni_altro?.trim()) continue;
        else if (!v || (Array.isArray(v) && !v.length)) out.push({ step: f.step, text: f.type === 'checks' ? 'Almeno una violazione riscontrata' : f.label });
        else if (f.minLength && v.trim().length < f.minLength) out.push({ step: f.step, text: `${f.label} (almeno ${f.minLength} caratteri)` });
    }
    if (d.modello === 'sanzione' && d.contestazione === 'No' && !d.motivo_mancata) out.push({ step: 'accertamenti', text: 'Motivo della mancata contestazione' });
    if (d.modello !== 'sanzione' && !p.files.some((f) => f.kind === 'foto')) out.push({ step: 'allegati', text: 'Almeno una fotografia' });
    if (!p.firma) out.push({ step: 'invio', text: 'Firma dell\'agente' });
    if (!d.dichiarazione) out.push({ step: 'invio', text: 'Conferma della dichiarazione' });
    if (!profile?.nome || !profile?.matricola) out.push({ step: 'profilo', text: 'Dati dell\'agente (sezione Profilo)' });
    return out;
}

/** Opzioni piatte da lista semplice o da gruppi { g, v }. */
function flatOptions(options) {
    return (options || []).flatMap((o) => (o && Array.isArray(o.v) ? o.v : o));
}

function fieldControl(f) {
    const d = current.data;
    const ro = current.stato !== 'bozza';
    const id = `f-${f.id}`;
    const set = (v) => { d[f.id] = v; markDirty(); };
    if (f.type === 'checks') return checksControl(f, set, ro);
    const common = { id, disabled: ro, value: d[f.id] || '', oninput: (e) => { set(e.target.value); check(e.target); } };
    const hint = h('small', { class: 'hint', hidden: true });
    function check(el) {
        if (f.type !== 'cf') return;
        const bad = el.value.trim() !== '' && !validCf(el.value);
        hint.hidden = !bad;
        hint.textContent = 'Codice non valido: controlla (puoi comunque proseguire).';
    }
    if (f.type === 'combo') return comboControl(f, common, set);
    let control;
    if (f.type === 'textarea') control = h('textarea', { ...common, rows: f.rows || 3, maxlength: 20000 });
    else if (f.type === 'select') {
        control = h('select', { ...common, onchange: common.oninput }, h('option', { value: '' }, 'Seleziona…'), f.options.map((o) => h('option', { value: o }, o)));
        control.value = d[f.id] || '';
    } else control = h('input', { ...common, type: f.type === 'datetime-local' ? f.type : 'text', inputmode: f.inputmode, maxlength: 250, autocomplete: 'off' });
    if (f.type === 'cf') { control.setAttribute('autocapitalize', 'characters'); check(control); }
    return h('div', { class: `field${f.wide ? ' wide' : ''}` }, h('label', { for: id }, f.label, f.required ? h('em', {}, ' *') : null), control, hint);
}

const filterBox = (run) => h('input', { type: 'search', class: 'checks-filter', placeholder: '🔎 Cerca nell’elenco…', 'aria-label': 'Cerca nell’elenco', oninput: (e) => run(e.target.value.trim().toLowerCase(), e.target) });

/**
 * Checkbox professionali: supportano lista piatta o gruppi { g, v }.
 * Ricerca, intestazioni di sezione, voci sempre selezionabili.
 */
function checksControl(f, set, ro) {
    const all = flatOptions(f.options);
    const selected = new Set((current.data[f.id] || []).filter((x) => typeof x === 'string'));
    // conserva voci già salvate non più in elenco (pratiche vecchie)
    const extras = [...selected].filter((x) => !all.includes(x));

    const apply = () => {
        const ordered = [...all.filter((x) => selected.has(x)), ...extras.filter((x) => selected.has(x))];
        set(ordered);
    };

    const item = (o) => h('label', { class: 'check-item', 'data-text': o.toLowerCase() },
        h('input', {
            type: 'checkbox',
            checked: selected.has(o),
            disabled: ro,
            onchange: (e) => {
                e.target.checked ? selected.add(o) : selected.delete(o);
                apply();
            }
        }),
        h('span', {}, o)
    );

    const sections = [];
    const isGrouped = f.options?.some((o) => o && Array.isArray(o.v));
    if (isGrouped) {
        for (const grp of f.options) {
            if (!grp?.v?.length) continue;
            sections.push(h('div', { class: 'check-group', 'data-group': grp.g },
                h('div', { class: 'check-group-title' }, grp.g),
                h('div', { class: 'check-list' }, grp.v.map(item))
            ));
        }
    } else {
        sections.push(h('div', { class: 'check-list' }, all.map(item)));
    }
    if (extras.length) {
        sections.push(h('div', { class: 'check-group' },
            h('div', { class: 'check-group-title' }, 'Già selezionate (non più in elenco)'),
            h('div', { class: 'check-list' }, extras.map(item))
        ));
    }

    const body = h('div', { class: 'checks-body' }, ...sections);
    const filter = all.length > 8 && !ro
        ? filterBox((q) => {
            body.querySelectorAll('.check-item').forEach((l) => {
                l.hidden = q !== '' && !(l.dataset.text || '').includes(q);
            });
            body.querySelectorAll('.check-group').forEach((g) => {
                const any = [...g.querySelectorAll('.check-item')].some((l) => !l.hidden);
                g.hidden = q !== '' && !any;
            });
        })
        : null;

    return h('fieldset', { class: 'field wide checks' },
        h('legend', {}, f.label, f.required ? h('em', {}, ' *') : null),
        filter,
        body
    );
}

/**
 * Elenco precompilato.
 * - Liste brevi / piatte: <select> classico + «Altro».
 * - Liste lunghe o a gruppi (normative): picker a lista ricercabile (niente bug optgroup/search).
 */
function comboControl(f, common, set) {
    const all = flatOptions(f.options);
    const grouped = (f.options || []).some((o) => o && Array.isArray(o.v));
    if (grouped || all.length > 20) return comboPicker(f, common, set, all);
    return comboSelect(f, common, set, all);
}

/** Select nativo per elenchi corti. */
function comboSelect(f, common, set, all) {
    const value = current.data[f.id] || '';
    const manual = value !== '' && !all.includes(value);
    const input = h('input', { type: 'text', value: manual ? value : '', disabled: common.disabled, maxlength: 500, placeholder: 'Scrivi qui', 'aria-label': `${f.label} (a mano)`, hidden: !manual, oninput: (e) => set(e.target.value) });
    const select = h('select', { id: common.id, disabled: common.disabled, onchange: (e) => {
        const other = e.target.value === '__altro';
        input.hidden = !other;
        set(other ? input.value : e.target.value);
        if (other) input.focus();
    } },
        h('option', { value: '' }, 'Seleziona…'),
        ...(f.options || []).map((o) => h('option', { value: o }, o)),
        h('option', { value: '__altro' }, 'Altro (scrivi a mano)')
    );
    select.value = manual ? '__altro' : value;
    return h('div', { class: `field${f.wide ? ' wide' : ''}` },
        h('label', { for: common.id }, f.label, f.required ? h('em', {}, ' *') : null),
        select, input);
}

/**
 * Picker professionale per normative: ricerca istantanea, gruppi, tap per selezionare.
 * Una sola voce attiva; «Altro» apre il campo libero.
 */
function comboPicker(f, common, set, all) {
    const value = current.data[f.id] || '';
    const manual = value !== '' && !all.includes(value);
    let currentVal = value;
    const ro = !!common.disabled;

    const chosen = h('div', { class: 'combo-chosen', hidden: !currentVal || manual }, currentVal || '');
    const otherInput = h('input', {
        type: 'text',
        value: manual ? value : '',
        disabled: ro,
        maxlength: 500,
        placeholder: 'Scrivi la norma a mano…',
        'aria-label': `${f.label} (a mano)`,
        hidden: !manual,
        oninput: (e) => {
            otherMode = true;
            currentVal = e.target.value;
            set(currentVal);
            chosen.hidden = true;
            chosen.textContent = '';
        }
    });

    const list = h('div', { class: 'combo-list', role: 'listbox', 'aria-label': f.label });

    let otherMode = manual;

    const paint = (q = '') => {
        const qq = q.trim().toLowerCase();
        const nodes = [];
        const match = (s) => !qq || s.toLowerCase().includes(qq);

        if (!ro) {
            nodes.push(h('button', {
                type: 'button', class: 'combo-row combo-clear', role: 'option',
                onclick: () => pick('')
            }, '— Nessuna / deseleziona —'));
        }

        let hits = 0;
        for (const o of f.options || []) {
            if (o && Array.isArray(o.v)) {
                const kids = o.v.filter(match);
                if (!kids.length) continue;
                nodes.push(h('div', { class: 'combo-group-title' }, o.g));
                for (const v of kids) {
                    hits++;
                    nodes.push(row(v));
                }
            } else if (typeof o === 'string' && match(o)) {
                hits++;
                nodes.push(row(o));
            }
        }

        if (hits === 0 && qq) {
            nodes.push(h('div', { class: 'combo-empty' }, 'Nessun risultato. Prova un’altra parola o usa «Altro».'));
        }

        nodes.push(h('button', {
            type: 'button',
            class: `combo-row combo-altro${otherMode ? ' is-on' : ''}`,
            role: 'option',
            disabled: ro,
            onclick: () => {
                otherMode = true;
                otherInput.hidden = false;
                chosen.hidden = true;
                currentVal = otherInput.value || '';
                set(currentVal);
                paint(search.value);
                otherInput.focus();
            }
        }, '✏️ Altro (scrivi a mano)'));

        list.replaceChildren(...nodes);

        function row(v) {
            const on = !otherMode && v === currentVal;
            return h('button', {
                type: 'button',
                class: `combo-row${on ? ' is-on' : ''}`,
                role: 'option',
                'aria-selected': on ? 'true' : 'false',
                disabled: ro,
                onclick: () => pick(v)
            }, v);
        }
    };

    function pick(v) {
        otherMode = false;
        currentVal = v;
        set(v);
        otherInput.hidden = true;
        otherInput.value = '';
        chosen.hidden = !v;
        chosen.textContent = v || '';
        paint(search.value);
    }

    const search = h('input', {
        type: 'search',
        class: 'combo-search',
        placeholder: '🔎 Cerca articolo, numero o parola…',
        'aria-label': `Cerca in ${f.label}`,
        disabled: ro,
        oninput: (e) => paint(e.target.value)
    });

    paint();

    return h('div', { class: `field wide combo-picker` },
        h('label', {}, f.label, f.required ? h('em', {}, ' *') : null),
        chosen,
        ro ? null : search,
        list,
        otherInput
    );
}

function renderStep() {
    if (!current) return;
    const steps = stepsFor(current.data);
    const s = steps[step];
    $('#editor-title').textContent = placeOf(current.data);
    const gaps = new Set(missing(current).map((m) => m.step));
    $('#editor-steps').replaceChildren(...steps.map((x, i) => h('li', {}, h('button', {
        type: 'button', 'aria-current': i === step ? 'step' : null, class: gaps.has(x.id) ? 'todo' : 'done',
        onclick: async () => { step = i; await flush(); renderStep(); window.scrollTo(0, 0); }
    }, h('b', {}, String(i + 1)), h('span', {}, x.label)))));
    $('#editor-steps [aria-current]')?.scrollIntoView({ block: 'nearest', inline: 'center' });

    const body = $('#editor-body');
    body.replaceChildren(...s.groups.map((g) => h('section', { class: 'card' },
        h('h3', {}, g.title),
        g.gps ? gpsBar() : null,
        h('div', { class: 'grid' }, g.fields.map(fieldControl)))));
    if (s.id === 'allegati') body.append(renderFiles());
    if (s.id === 'invio') body.append(...renderSubmit());
    $('#btn-prev').disabled = step === 0;
    $('#btn-next').hidden = step === steps.length - 1;
}

/* ───────────────────────── GPS ───────────────────────── */
function gpsBar() {
    const d = current.data;
    return h('div', { class: 'gps' },
        current.stato === 'bozza' ? h('button', { type: 'button', class: 'btn btn-outline', onclick: () => captureGps(false) }, '📡 Rileva posizione') : null,
        d.lat && d.lon ? h('a', { class: 'btn btn-outline', href: `geo:${encodeURIComponent(d.lat)},${encodeURIComponent(d.lon)}` }, '🗺️ Apri nella mappa') : null);
}
function captureGps(silent) {
    if (!navigator.geolocation) return silent || toast('GPS non disponibile.', 'error');
    const target = current;
    if (!silent) toast('Rilevamento della posizione…');
    navigator.geolocation.getCurrentPosition((pos) => {
        gpsFix = { lat: pos.coords.latitude.toFixed(6), lon: pos.coords.longitude.toFixed(6), acc: Math.round(pos.coords.accuracy), at: Date.now() };
        if (current !== target || !target || target.stato !== 'bozza' || (silent && target.data.lat)) return;
        Object.assign(target.data, { lat: gpsFix.lat, lon: gpsFix.lon, precisione: String(gpsFix.acc) });
        markDirty();
        if (stepsFor(current.data)[step].id === 'luogo') renderStep();
        if (!silent) toast(`Posizione acquisita (±${gpsFix.acc} m).`, 'ok');
    }, (err) => {
        if (!silent) toast(err.code === 1 ? 'Permesso di posizione negato: abilitalo nelle impostazioni del browser.' : 'Posizione non disponibile: riprova all\'aperto.', 'error');
    }, { enableHighAccuracy: true, timeout: 20000, maximumAge: 10000 });
}

/* ───────────────────────── foto e allegati ───────────────────────── */
async function toJpeg(blob, maxSide, quality = 0.82) {
    const bmp = await createImageBitmap(blob, { imageOrientation: 'from-image' });
    const scale = Math.min(1, maxSide / Math.max(bmp.width, bmp.height));
    const canvas = h('canvas', { width: Math.max(1, Math.round(bmp.width * scale)), height: Math.max(1, Math.round(bmp.height * scale)) });
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(bmp, 0, 0, canvas.width, canvas.height);
    bmp.close();
    return { url: canvas.toDataURL('image/jpeg', quality), w: canvas.width, h: canvas.height };
}
const dataUrlBytes = (url) => Uint8Array.from(atob(url.split(',')[1]), (c) => c.charCodeAt(0));

function onPick(event) {
    const input = event.target;
    const list = Array.from(input.files || []);
    input.value = '';
    if (!current || current.stato !== 'bozza') return;
    const source = input.id === 'file-camera' ? 'fotocamera' : 'archivio';
    const gps = source === 'fotocamera' && gpsFix && Date.now() - gpsFix.at < 5 * 60000 ? { ...gpsFix } : null;
    pendingPicks.push(...list.map((file) => ({ file, praticaId: current.id, source, gps, pickedAt: Date.now() })));
    drainPicks().catch(handleError);
}

/** Cifra e registra i file in coda; se il caveau è chiuso restano in attesa dello sblocco. */
async function drainPicks() {
    if (adding) return;
    adding = 1;
    try {
        while (pendingPicks.length) {
            const { file, praticaId, source, gps, pickedAt } = pendingPicks[0];
            const open = current?.id === praticaId;
            const p = open ? current : await store.getPratica(praticaId);
            const drop = (why) => { pendingPicks.shift(); if (why) toast(`${file.name}: ${why}`, 'error'); };
            if (!p || p.stato !== 'bozza') { drop(); continue; }
            const isImage = /^image\/(jpeg|png|webp)$/.test(file.type);
            if (!DOC_TYPES.test(file.name)) { drop('formato non ammesso.'); continue; }
            if (file.size > MAX_FILE) { drop('supera il limite di 25 MB.'); continue; }
            if (!file.size) { drop('il file è vuoto.'); continue; }
            if (p.files.filter((f) => f.kind !== 'verbale').length >= MAX_FILES) { drop(`limite di ${MAX_FILES} file raggiunto.`); continue; }
            const buffer = await file.arrayBuffer();
            const hash = await sha256(buffer);
            if (p.files.some((f) => f.sha256 === hash)) { drop('già allegato.'); continue; }
            let thumb = null;
            if (isImage) { try { thumb = (await toJpeg(file, 320, 0.7)).url; } catch (_) { /* immagine non decodificabile */ } }
            const meta = {
                id: uuid(), name: file.name.slice(-120), mime: file.type || 'application/octet-stream', size: file.size, sha256: hash,
                kind: isImage || /\.heic$/i.test(file.name) ? 'foto' : 'allegato', caption: '', source,
                addedAt: new Date(pickedAt).toISOString(), lastModified: new Date(file.lastModified).toISOString(), gps, thumb
            };
            await store.saveFile(meta.id, p.id, buffer);
            // La pratica può essere stata aperta mentre il file veniva cifrato: si aggiorna la copia viva
            const target = current?.id === praticaId ? current : p;
            target.files.push(meta);
            await persist(target);
            if (current?.id === praticaId && current !== target && !current.files.some((f) => f.id === meta.id)) {
                current.files.push(meta);
                await persist(current);
            }
            pendingPicks.shift();
            if (open) { setSaveState('Salvato sul dispositivo (cifrato)', 'ok'); if (stepsFor(current.data)[step].id === 'allegati') renderStep(); }
        }
    } finally {
        adding = 0;
        setLockBanner();
    }
}

function renderFiles() {
    const ro = current.stato !== 'bozza';
    const files = current.files.filter((f) => f.kind !== 'verbale');
    return h('section', { class: 'card' },
        h('h3', {}, `Foto e allegati (${files.length})`),
        ro ? null : h('div', { class: 'pickers' },
            h('button', { type: 'button', class: 'btn btn-primary', onclick: () => $('#file-camera').click() }, '📷 Scatta foto'),
            h('button', { type: 'button', class: 'btn btn-outline', onclick: () => $('#file-gallery').click() }, '🖼️ Dalla galleria'),
            h('button', { type: 'button', class: 'btn btn-outline', onclick: () => $('#file-docs').click() }, '📎 Allega documento')),
        h('p', { class: 'note' }, 'I file originali sono conservati senza modifiche, cifrati, con impronta SHA-256. Massimo 25 MB ciascuno.'),
        h('ul', { class: 'files' }, files.length ? files.map((f) => h('li', {},
            h('button', { type: 'button', class: 'preview', 'aria-label': `Apri ${f.name}`, onclick: () => openFile(f) },
                f.thumb ? h('img', { src: f.thumb, alt: f.caption || f.name }) : h('span', { class: 'ph' }, '📄')),
            h('input', { type: 'text', placeholder: 'Didascalia (es. facciata nord)', value: f.caption, maxlength: 200, disabled: ro, 'aria-label': `Didascalia di ${f.name}`, oninput: (e) => { f.caption = e.target.value; markDirty(); } }),
            h('small', {}, `${f.name} · ${fmtSize(f.size)}${f.gps ? ' · 📍' : ''}`),
            ro ? null : h('button', { type: 'button', class: 'btn btn-danger btn-sm', 'aria-label': `Elimina ${f.name}`, onclick: () => removeFile(f) }, '🗑️ Elimina')
        )) : h('li', { class: 'empty' }, 'Nessun file allegato.')));
}

async function removeFile(f) {
    if (current?.stato !== 'bozza') return;
    if (!(await ask('Rimuovere il file?', f.name, [{ text: 'Annulla', value: null, class: 'btn-outline' }, { text: 'Rimuovi', value: true, class: 'btn-danger' }]))) return;
    const before = current.files;
    current.files = before.filter((x) => x.id !== f.id);
    try {
        await persist(current);
        await store.deleteFile(f.id);
    } catch (err) {
        current.files = before;
        return handleError(err);
    }
    renderStep();
}

async function openFile(f) {
    try {
        const bytes = await store.readFile(f.id);
        const viewable = /^image\/(jpeg|png|webp)$/.test(f.mime);
        const url = URL.createObjectURL(new Blob([bytes], { type: viewable ? f.mime : 'application/octet-stream' }));
        const body = h('div', { class: 'lightbox' },
            viewable ? h('img', { src: url, alt: f.caption || f.name }) : h('p', {}, 'Anteprima non disponibile per questo formato.'),
            h('dl', {},
                h('dt', {}, 'File'), h('dd', {}, `${f.name} (${fmtSize(f.size)})`),
                h('dt', {}, 'Acquisito'), h('dd', {}, fmtDate(f.addedAt)),
                f.gps ? [h('dt', {}, 'Posizione'), h('dd', {}, `${f.gps.lat}, ${f.gps.lon} (±${f.gps.acc} m)`)] : null,
                h('dt', {}, 'SHA-256'), h('dd', { class: 'mono' }, f.sha256)));
        const buttons = [{ text: 'Scarica copia', value: 'save', class: 'btn-outline' }, { text: 'Chiudi', value: null, class: 'btn-primary' }];
        if (current?.stato === 'bozza') buttons.unshift({ text: 'Rimuovi', value: 'delete', class: 'btn-danger' });
        const choice = await ask(f.caption || f.name, body, buttons);
        if (choice === 'save') download(f.name, bytes, f.mime);
        if (choice === 'delete') await removeFile(f);
        setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (err) { handleError(err); }
}

function download(name, bytes, mime) {
    const url = URL.createObjectURL(new Blob([bytes], { type: mime }));
    const a = h('a', { href: url, download: name });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
}

/* ───────────────────────── firma e invio ───────────────────────── */
function signaturePad() {
    if (current.stato !== 'bozza') return h('img', { class: 'signature', src: current.firma, alt: 'Firma dell\'agente' });
    const canvas = h('canvas', { class: 'signature', width: 900, height: 300, 'aria-label': 'Riquadro per la firma' });
    const ctx = canvas.getContext('2d');
    const clear = () => { ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, 900, 300); };
    clear();
    if (current.firma) {
        const img = new Image();
        img.onload = () => ctx.drawImage(img, 0, 0);
        img.src = current.firma;
    }
    let drawing = false;
    const point = (e) => { const r = canvas.getBoundingClientRect(); return [(e.clientX - r.left) * 900 / r.width, (e.clientY - r.top) * 300 / r.height]; };
    canvas.addEventListener('pointerdown', (e) => {
        drawing = true;
        canvas.setPointerCapture(e.pointerId);
        ctx.lineWidth = 4; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.strokeStyle = '#0b1f4d';
        ctx.beginPath();
        ctx.moveTo(...point(e));
    });
    canvas.addEventListener('pointermove', (e) => { if (drawing) { ctx.lineTo(...point(e)); ctx.stroke(); } });
    const end = () => {
        if (!drawing) return;
        drawing = false;
        current.firma = canvas.toDataURL('image/jpeg', 0.9);
        markDirty();
        updateChecklist();
    };
    canvas.addEventListener('pointerup', end);
    canvas.addEventListener('pointercancel', end);
    return h('div', {}, canvas, h('button', { type: 'button', class: 'btn btn-outline btn-sm', onclick: () => { clear(); current.firma = null; markDirty(); updateChecklist(); } }, 'Cancella firma'));
}

function updateChecklist() {
    const box = $('#checklist');
    if (!box || !current || current.stato !== 'bozza') return;
    const gaps = missing(current);
    box.replaceChildren(gaps.length
        ? h('div', { class: 'alert alert-warn' }, h('strong', {}, 'Per inviare mancano:'),
            h('ul', {}, gaps.map((g) => h('li', {}, h('button', { type: 'button', class: 'link', onclick: () => {
                if (g.step === 'profilo') return go('impostazioni');
                step = stepsFor(current.data).findIndex((s) => s.id === g.step);
                renderStep();
            } }, g.text)))))
        : h('div', { class: 'alert alert-ok' }, 'Verbale completo: puoi inviarlo all\'Ente.'));
    $('#btn-send').disabled = gaps.length > 0;
}

function renderSubmit() {
    const p = current;
    const draft = p.stato === 'bozza';
    const sign = h('section', { class: 'card' },
        h('h3', {}, 'Firma dell\'agente'),
        h('p', { class: 'note' }, 'Firma grafica apposta sul dispositivo: non sostituisce la firma digitale qualificata, se richiesta dall\'Ente.'),
        signaturePad(),
        h('label', { class: 'declaration' }, h('input', { type: 'checkbox', checked: Boolean(p.data.dichiarazione), disabled: !draft,
            onchange: (e) => { p.data.dichiarazione = e.target.checked; markDirty(); updateChecklist(); } }),
            h('span', {}, 'Dichiaro che quanto riportato corrisponde a quanto accertato nel corso del servizio.')));

    const actions = h('section', { class: 'card' },
        h('h3', {}, 'Invio all\'Ente'),
        p.ricevuta ? h('div', { class: 'alert alert-ok' }, h('strong', {}, `Ricevuta ${p.ricevuta.numero}`), h('p', {}, `Acquisita dal server il ${fmtDate(p.ricevuta.ricevutaIl)}`), h('p', { class: 'mono' }, `SHA-256 ${p.ricevuta.sha256}`)) : null,
        p.errore && p.stato !== 'inviata' ? h('div', { class: 'alert alert-error' }, p.errore) : null,
        draft ? h('div', { id: 'checklist' }) : null,
        h('progress', { id: 'send-progress', max: 1, value: 0, hidden: true }),
        h('div', { class: 'actions' },
            draft ? h('button', { type: 'button', id: 'btn-send', class: 'btn btn-primary btn-lg', onclick: submit }, '📤 Invia all\'Ente') : null,
            p.stato === 'in_coda' ? h('button', { type: 'button', class: 'btn btn-primary', onclick: () => processQueue(true) }, '🔁 Riprova ora') : null,
            p.stato === 'in_coda' ? h('button', { type: 'button', class: 'btn btn-outline', onclick: backToDraft }, '✏️ Riporta in bozza') : null,
            h('button', { type: 'button', class: 'btn btn-outline', onclick: () => exportPdf().catch(handleError) }, '📄 Scarica PDF'),
            h('button', { type: 'button', class: 'btn btn-outline', onclick: () => exportZip().catch(handleError) }, '🗜️ Pacchetto ZIP (per PEC)'),
            p.stato !== 'in_coda' ? h('button', { type: 'button', class: 'btn btn-danger', onclick: removeCurrent }, '🗑️ Elimina dal dispositivo') : null));
    queueMicrotask(updateChecklist);
    return [sign, actions];
}

async function deleteDraft(p) {
    if (p.stato !== 'bozza' || !unlocked) return;
    const fromEditor = current?.id === p.id;
    if (fromEditor && !(await flush())) return;
    if (!(await bridge?.reauth('🗑️🔑 Inserisci il PIN per eliminare la bozza:'))) return;
    const yes = await ask('Eliminare la bozza?', `${placeOf(p.data)}: dati, foto e documenti andranno persi definitivamente.`,
        [{ text: 'Annulla', value: null, class: 'btn-outline' }, { text: 'Elimina', value: true, class: 'btn-danger' }]);
    if (!yes) { if (!fromEditor) await refresh(); return; }
    try {
        clearTimeout(saveTimer);
        if (fromEditor) dirty = false;
        await saveChain;
        await store.deletePratica(p.id);
        if (fromEditor) { current = null; await go('pratiche'); } else await refresh();
        toast('Bozza eliminata.');
    } catch (err) { handleError(err); }
}

async function removeCurrent() {
    if (current?.stato === 'bozza') return deleteDraft(current);
    const sent = current.stato === 'inviata';
    const yes = await ask('Eliminare la pratica?', sent ? 'La copia già ricevuta dall\'Ente non viene toccata.' : 'La pratica non è stata inviata: dati e foto andranno persi definitivamente.',
        [{ text: 'Annulla', value: null, class: 'btn-outline' }, { text: 'Elimina', value: true, class: 'btn-danger' }]);
    if (!yes) return;
    try {
        clearTimeout(saveTimer);
        dirty = false;
        await saveChain;
        await store.deletePratica(current.id);
        current = null;
        await go('pratiche');
    } catch (err) { handleError(err); }
}

/* ───────────────────────── PDF e ZIP ───────────────────────── */
async function buildReport(p, author, password = '') {
    const d = p.data;
    const who = p.agente || author || {};
    const pdf = new PdfDocument(`${who.ente || 'Comune'}${who.ufficio ? ' - ' + who.ufficio : ''}`,
        'Documento riservato - contiene dati personali e può contenere atti di polizia giudiziaria.');
    pdf.title(d.modello === 'sanzione' ? 'VERBALE DI ACCERTAMENTO E CONTESTAZIONE' : 'VERBALE DI SOPRALLUOGO');
    pdf.paragraph(`Riferimento interno: ${p.id}`, 8.5);
    pdf.section('Agente verbalizzante');
    pdf.field('Cognome e nome', who.nome);
    pdf.field('Matricola', who.matricola);
    pdf.field('Qualifica', who.qualifica);
    for (const s of stepsFor(d)) {
        for (const g of s.groups) {
            const filled = g.fields.filter((f) => d[f.id] && (!Array.isArray(d[f.id]) || d[f.id].length));
            if (!filled.length) continue;
            pdf.section(g.title);
            for (const f of filled) {
                if (f.type === 'checks') d[f.id].forEach((v) => pdf.paragraph('• ' + v));
                else if (f.type === 'textarea') { pdf.paragraph(f.label, 9, true); pdf.paragraph(d[f.id]); }
                else pdf.field(f.label, f.type === 'datetime-local' ? fmtDate(d[f.id]) : d[f.id]);
            }
        }
    }
    const files = p.files.filter((f) => f.kind !== 'verbale');
    if (files.length) {
        pdf.section('Elenco dei file allegati e impronte');
        files.forEach((f, i) => {
            pdf.need(40);
            pdf.paragraph(`${i + 1}. ${f.name} (${fmtSize(f.size)})${f.caption ? ' - ' + f.caption : ''}`, 9, true);
            pdf.paragraph(`SHA-256 ${f.sha256} - acquisito il ${fmtDate(f.addedAt)}${f.gps ? ` - GPS ${f.gps.lat}, ${f.gps.lon}` : ''}`, 7.5);
        });
    }
    pdf.section('Sottoscrizione');
    pdf.paragraph(d.dichiarazione ? 'L\'agente dichiara che quanto riportato corrisponde a quanto accertato nel corso del servizio.' : 'BOZZA non sottoscritta.');
    if (p.firma) {
        const img = new Image();
        img.src = p.firma;
        await img.decode();
        pdf.image({ bytes: dataUrlBytes(p.firma), w: img.naturalWidth, h: img.naturalHeight }, 220, 75, who.nome || '');
    }
    const photos = files.filter((f) => f.thumb);
    if (photos.length) {
        pdf.newPage();
        pdf.section('Documentazione fotografica');
        for (const [i, f] of photos.entries()) {
            const bytes = await store.readFile(f.id);
            const jpg = await toJpeg(new Blob([bytes], { type: f.mime }), 1400, 0.8);
            pdf.image({ bytes: dataUrlBytes(jpg.url), w: jpg.w, h: jpg.h }, pdf.inner, 310, `Foto ${i + 1}: ${f.caption || f.name} - ${fmtDate(f.addedAt)}`);
        }
    }
    return password ? pdf.buildLocked(password) : pdf.build();
}

const baseName = (p) => `${p.data.modello === 'sanzione' ? 'multa' : 'sopralluogo'}_${(p.data.data_ora || '').slice(0, 10)}_${p.id.slice(0, 8)}`;

async function askPassword() {
    const field = () => h('input', { type: 'text', maxlength: 64, autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false' });
    const a = field(), b = field(), note = h('p', { class: 'note' }, 'Almeno 12 caratteri. Non viene salvata: se la perdi il file non si apre.');
    const gen = h('button', { type: 'button', class: 'btn btn-outline btn-sm', onclick: () => {
        const abc = 'ABCDEFGHJKMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789';
        a.value = b.value = Array.from(crypto.getRandomValues(new Uint32Array(16)), (n) => abc[n % abc.length]).join('');
    } }, '🎲 Genera');
    const body = h('div', { class: 'field' }, h('label', {}, 'Password', a), h('label', {}, 'Ripeti password', b), gen, note);
    for (;;) {
        if (!(await ask('🔐 Proteggi il file', body, [{ text: 'Annulla', value: null, class: 'btn-outline' }, { text: 'Crea', value: true, class: 'btn-primary' }]))) return null;
        if (a.value.length >= 12 && a.value === b.value) return a.value;
        note.textContent = '⚠️ Servono almeno 12 caratteri, uguali nei due campi.';
    }
}

async function deliver(name, bytes, mime, password) {
    const file = new File([bytes], name, { type: mime });
    const share = Boolean(navigator.canShare?.({ files: [file] }));
    const body = h('div', {},
        h('p', {}, 'Manda il file su un canale e la password su un altro (es. file su WhatsApp, password via SMS).'),
        h('p', { class: 'mono' }, password),
        h('a', { class: 'btn btn-outline btn-sm', href: `sms:?&body=${encodeURIComponent('Password del file: ' + password)}` }, '✉️ Password via SMS'));
    const choice = await ask('File protetto pronto', body, [{ text: 'Chiudi', value: null, class: 'btn-outline' }, { text: '💾 Scarica', value: 'save', class: 'btn-primary' },
        ...(share ? [{ text: '📤 Condividi', value: 'share', class: 'btn-primary' }] : [])]);
    if (choice === 'save') download(name, bytes, mime);
    if (choice === 'share') {
        try { await navigator.share({ files: [file] }); }
        catch (err) { if (err.name !== 'AbortError') { download(name, bytes, mime); toast('Condivisione non riuscita: file scaricato, allegalo a mano.'); } }
    }
}

async function exportPdf() {
    const password = await askPassword();
    if (!password) return;
    await flush();
    await deliver(`${baseName(current)}.pdf`, await buildReport(current, profile, password), 'application/pdf', password);
}

async function exportZip() {
    const password = await askPassword();
    if (!password) return;
    await flush();
    const p = current;
    const entries = [{ name: 'verbale.pdf', bytes: await buildReport(p, profile) }];
    const files = p.files.filter((f) => f.kind !== 'verbale');
    for (const [i, f] of files.entries()) {
        entries.push({ name: `allegati/${String(i + 1).padStart(2, '0')}${(f.name.match(/\.[a-z0-9]{1,5}$/i) || [''])[0]}`, bytes: await store.readFile(f.id) });
    }
    entries.push({ name: 'dati.json', bytes: new TextEncoder().encode(JSON.stringify(wireData(p, p.agente || profile), null, 2)) });
    const sums = [];
    for (const e of entries) sums.push(`${await sha256(e.bytes)}  ${e.name}`);
    entries.push({ name: 'SHA256SUMS.txt', bytes: new TextEncoder().encode(sums.join('\n') + '\n') });
    await deliver(`${baseName(p)}.zip`, await buildZip(entries, password), 'application/zip', password);
}

const wireData = (p, agente) => ({
    id: p.id,
    creata: new Date(p.createdAt).toISOString(),
    agente: agente && { nome: agente.nome, matricola: agente.matricola, qualifica: agente.qualifica, ente: agente.ente, ufficio: agente.ufficio },
    dati: p.data,
    sezioni: sections(p.data)
});

/** Vista leggibile (etichette e valori) usata dalla pagina ufficio. */
const sections = (d) => stepsFor(d).flatMap((s) => s.groups).map((g) => ({
    titolo: g.title,
    campi: g.fields.filter((f) => d[f.id] && (!Array.isArray(d[f.id]) || d[f.id].length))
        .map((f) => [f.label, f.type === 'datetime-local' ? fmtDate(d[f.id]) : Array.isArray(d[f.id]) ? d[f.id].join('\n') : d[f.id]])
})).filter((g) => g.campi.length);

/* ───────────────────────── invio ───────────────────────── */
async function submit() {
    const p = current;
    if (missing(p).length) return updateChecklist();
    const yes = await ask('Inviare il verbale?', profile.token ? 'Dopo l\'invio il verbale non sarà più modificabile.' : 'Senza codice ente arriverà marcato NON VERIFICATO. Dopo l\'invio non sarà più modificabile.',
        [{ text: 'Annulla', value: null, class: 'btn-outline' }, { text: 'Invia', value: true, class: 'btn-primary' }]);
    if (!yes) return;
    $('#btn-send').disabled = true;
    try {
        await flush();
        p.agente = { nome: profile.nome, matricola: profile.matricola, qualifica: profile.qualifica, ente: profile.ente, ufficio: profile.ufficio };
        // Il PDF è generato una sola volta: i tentativi successivi riprendono con la stessa impronta.
        const bytes = await buildReport(p, p.agente);
        const verbale = { id: uuid(), name: 'verbale.pdf', mime: 'application/pdf', size: bytes.length, sha256: await sha256(bytes), kind: 'verbale', caption: p.data.modello === 'sanzione' ? 'Verbale di contestazione' : 'Verbale di sopralluogo', addedAt: new Date().toISOString(), gps: null, thumb: null };
        await store.saveFile(verbale.id, p.id, bytes.buffer);
        p.files.push(verbale);
        p.stato = 'in_coda';
        p.errore = '';
        await persist(p);
        renderStep();
        setSaveState('In attesa di invio');
        await processQueue(true);
    } catch (err) {
        handleError(err);
        renderStep();
    }
}

async function backToDraft() {
    if (sending) return toast('Invio in corso: attendi.');
    const old = current.files.filter((f) => f.kind === 'verbale');
    current.files = current.files.filter((f) => f.kind !== 'verbale');
    current.stato = 'bozza';
    current.errore = '';
    try {
        await persist(current);
        for (const f of old) await store.deleteFile(f.id);
        openEditor();
    } catch (err) { handleError(err); }
}

async function processQueue(manual = false) {
    if (sending || !unlocked) return;
    if (!navigator.onLine) { if (manual) toast('Sei senza rete: il verbale partirà appena torni online.'); return; }
    if (!profile?.matricola) return;
    sending = true;
    try {
        const queue = (await store.listPratiche()).filter((p) => p.stato === 'in_coda');
        for (const item of queue) {
            const key = `${profile.matricola}:${profile.token || ''}`;
            if (!manual && blocked.get(item.id) === key) continue;
            const p = current?.id === item.id ? current : item;
            const files = p.files.map(({ thumb, ...f }) => f);
            const bar = () => current?.id === p.id ? $('#send-progress') : null;
            try {
                const receipt = await sendPratica(profile, wireData(p, p.agente), files, store.readFile, (ratio) => {
                    const el = bar();
                    if (el) { el.hidden = false; el.value = ratio; }
                    bridge?.touch();
                });
                p.stato = 'inviata';
                p.ricevuta = receipt;
                p.errore = '';
                await persist(p);
                toast(`Inviato all'Ente. Ricevuta ${receipt.numero}`, 'ok');
                bridge?.log('success', `📤 Verbale inviato all'Ente: ricevuta ${receipt.numero}`);
            } catch (err) {
                if (err instanceof VaultLockedError) throw err;
                // Rifiuto definitivo (codice errato, dati non validi): stop ai tentativi automatici.
                const refused = !err.retry && [400, 401, 403, 409, 413].includes(err.status);
                if (refused) blocked.set(p.id, key);
                const message = `Invio non riuscito: ${err.message}${refused ? ' Correggi e premi «Riprova ora».' : ' Verrà ritentato.'}`;
                const changed = p.errore !== message;
                p.errore = message;
                await persist(p);
                if (manual || changed) toast(message, 'error'); // niente avvisi ripetuti a ogni tentativo
            }
            // Pratica riaperta durante l'invio: la copia a schermo non deve restare "in attesa"
            if (current?.id === p.id) { current = p; renderStep(); setSaveState(STATUS[p.stato], p.stato === 'inviata' ? 'ok' : ''); }
        }
        if (!current) await refresh();
    } catch (err) { handleError(err); }
    finally { sending = false; }
}

/* ───────────────────────── profilo ───────────────────────── */
function fillProfileForm() {
    const form = $('#profile-form');
    for (const el of form.elements) if (el.name) el.value = profile?.[el.name] || '';
}
async function saveProfileForm(event) {
    event.preventDefault();
    if (!unlocked) return bridge?.unlock();
    const data = Object.fromEntries(new FormData(event.target));
    for (const k of Object.keys(data)) data[k] = data[k].trim();
    try {
        await store.saveProfile(data);
        profile = data;
        toast('Profilo salvato.', 'ok');
        processQueue();
    } catch (err) { handleError(err); }
}
async function testConnection() {
    const data = Object.fromEntries(new FormData($('#profile-form')));
    if (!data.matricola) return toast('Inserisci la matricola.', 'error');
    try {
        const res = await ping({ matricola: data.matricola.trim(), token: data.token.trim() });
        toast(`Collegamento riuscito: ${res.ente}`, 'ok');
    } catch (err) { toast(err.message, 'error'); }
}

/* ───────────────────────── avvio ───────────────────────── */
function updateNet() {
    const chip = $('#net-chip');
    chip.textContent = navigator.onLine ? 'Online' : 'Senza rete';
    chip.dataset.online = navigator.onLine;
}

window.Sopralluoghi = Object.freeze({
    countUnsent: async () => {
        try {
            return await store.countUnsent();
        } catch (_) { return 0; }
    },
    destroyAll: store.destroyAll
});

document.querySelectorAll('[data-view]').forEach((b) => b.addEventListener('click', () => go(b.dataset.view)));
document.querySelectorAll('[data-new]').forEach((b) => b.addEventListener('click', newPratica));
$('#btn-prev').addEventListener('click', async () => { step--; await flush(); renderStep(); window.scrollTo(0, 0); });
$('#btn-next').addEventListener('click', async () => { step++; await flush(); renderStep(); window.scrollTo(0, 0); });
$('#btn-close-editor').addEventListener('click', () => go('pratiche'));
$('#btn-unlock').addEventListener('click', () => bridge?.unlock());
$('#pratiche-search').addEventListener('input', renderList);
$('#pratiche-filter').addEventListener('change', renderList);
$('#profile-form').addEventListener('submit', saveProfileForm);
$('#btn-ping').addEventListener('click', testConnection);

// Tema chiaro/scuro: segue il dispositivo finché non si sceglie con il pulsante in alto.
const THEME_KEY = 'sopralluoghi_tema';
const darkQuery = matchMedia('(prefers-color-scheme: dark)');
let theme = null;
try { theme = localStorage.getItem(THEME_KEY); } catch (_) {}
const isDark = () => theme ? theme === 'dark' : darkQuery.matches;
function applyTheme() {
    if (theme) document.documentElement.dataset.theme = theme;
    const dark = isDark();
    $('#btn-theme').textContent = dark ? '☀️' : '🌙';
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#0f1317' : '#0a3a75');
}
$('#btn-theme').addEventListener('click', () => {
    theme = isDark() ? 'light' : 'dark';
    try { localStorage.setItem(THEME_KEY, theme); } catch (_) {}
    applyTheme();
});
darkQuery.addEventListener('change', applyTheme);
applyTheme();
for (const id of ['#file-camera', '#file-gallery', '#file-docs']) $(id).addEventListener('change', onPick);

window.addEventListener('pa:unlocked', onUnlocked);
window.addEventListener('pa:locked', onLocked);
window.addEventListener('online', () => { updateNet(); processQueue(); });
// Al ritorno in primo piano ritenta subito (in background i timer vengono rallentati).
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && unlocked) processQueue(); });
window.addEventListener('offline', updateNet);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flush(); });
window.addEventListener('beforeunload', (e) => { if (dirty || pendingPicks.length) e.preventDefault(); });
setInterval(() => { if (unlocked && navigator.onLine) processQueue(); }, 90000);
updateNet();
show('home');

(async () => {
    bridge = window.PanzerBridge;
    // Se la sessione è già aperta (ricarica pagina) l'evento di sblocco può precedere o seguire.
    for (let i = 0; i < 10 && !unlocked; i++) {
        const state = await bridge.vaultState();
        if (state.unlocked) return onUnlocked();
        if (state.configured) break;
        await new Promise((r) => setTimeout(r, 1000));
    }
    setLockBanner();
})();

window.__sopralluoghiOk = true;
