/**
 * 📋 Struttura del verbale di sopralluogo. Per adattare il modulo al proprio Ente
 * basta modificare questo file: maschera, controlli, PDF e pagina ufficio seguono.
 * I riferimenti normativi sono indicativi e vanno verificati dall'ufficio competente.
 * Licenza: EUPL v1.2.
 */
import { NORME, LISTE, VIOLAZIONI, PROVVEDIMENTI } from './norme.js';

const combo = (id) => ({ type: 'combo', options: LISTE[id] });
const persona = (prefix, title) => ({
    title,
    fields: [
        { id: `${prefix}_nome`, label: 'Cognome e nome / Ragione sociale' },
        { id: `${prefix}_cf`, label: 'Codice fiscale / P. IVA', type: 'cf' },
        { id: `${prefix}_nascita`, label: 'Luogo e data di nascita' },
        { id: `${prefix}_residenza`, label: 'Residenza / Sede' }
    ]
});

export const STEPS = [
    { id: 'intervento', label: 'Intervento', groups: [{ title: 'Dati dell\'intervento', fields: [
        { id: 'data_ora', label: 'Data e ora del sopralluogo', type: 'datetime-local', required: true },
        { id: 'tipo', label: 'Oggetto del sopralluogo', type: 'select', required: true,
          options: ['Immobile abusivo', 'Terreno abusivo', 'Cantiere edilizio', 'Occupazione di suolo pubblico', 'Deposito o abbandono di rifiuti', 'Altro'] },
        { id: 'origine', label: 'Origine dell\'intervento', type: 'select',
          options: ['Iniziativa d\'ufficio', 'Segnalazione di cittadino', 'Esposto', 'Richiesta dell\'Ufficio Tecnico', 'Delega dell\'Autorità Giudiziaria'] },
        { id: 'riferimento', label: 'Protocollo o riferimento della segnalazione' },
        { id: 'urgenza', label: 'Priorità', type: 'select', options: ['Ordinaria', 'Alta', 'Urgente (pericolo o lavori in corso)'] },
        { id: 'operatori', label: 'Altro personale intervenuto', ...combo('operatori') }
    ] }] },
    { id: 'luogo', label: 'Luogo', groups: [
        { title: 'Ubicazione', fields: [
            { id: 'indirizzo', label: 'Via / Piazza / Contrada', required: true, wide: true },
            { id: 'civico', label: 'Numero civico' },
            { id: 'localita', label: 'Località / Frazione' }
        ] },
        { title: 'Posizione GPS', gps: true, fields: [
            { id: 'lat', label: 'Latitudine', inputmode: 'decimal' },
            { id: 'lon', label: 'Longitudine', inputmode: 'decimal' },
            { id: 'precisione', label: 'Precisione (metri)', inputmode: 'decimal' }
        ] },
        { title: 'Dati catastali e vincoli', fields: [
            { id: 'foglio', label: 'Foglio', inputmode: 'numeric' },
            { id: 'particella', label: 'Particella / Mappale' },
            { id: 'subalterno', label: 'Subalterno' },
            { id: 'destinazione', label: 'Destinazione urbanistica', ...combo('destinazione') },
            { id: 'vincoli', label: 'Vincoli sull\'area', type: 'checks', wide: true,
              options: ['Paesaggistico', 'Idrogeologico', 'Sismico', 'Archeologico / culturale', 'Area naturale protetta', 'Fascia di rispetto', 'Demanio'] }
        ] }
    ] },
    { id: 'persone', label: 'Persone', groups: [
        persona('proprietario', 'Proprietario'),
        persona('responsabile', 'Responsabile dell\'abuso / Committente'),
        { title: 'Altri soggetti', fields: [
            { id: 'impresa', label: 'Impresa esecutrice' },
            { id: 'direttore', label: 'Direttore dei lavori' },
            { id: 'presenti', label: 'Persone presenti e documenti di identificazione', type: 'textarea', wide: true },
            { id: 'dichiarazioni', label: 'Dichiarazioni rese sul posto', type: 'textarea', wide: true }
        ] }
    ] },
    { id: 'accertamenti', label: 'Accertamenti', groups: [
        { title: 'Violazioni riscontrate (da verificare)', fields: [
            { id: 'violazioni', label: 'Seleziona tutte quelle pertinenti', type: 'checks', wide: true, required: true, options: VIOLAZIONI },
            { id: 'violazioni_altro', label: 'Altra violazione non in elenco (scrivi a mano)', wide: true }
        ] },
        { title: 'Stato dei luoghi', fields: [
            { id: 'stato_lavori', label: 'Stato dei lavori', type: 'select', options: ['In corso', 'Sospesi', 'Ultimati', 'Non determinabile'] },
            { id: 'superficie', label: 'Superficie stimata (m²)', inputmode: 'decimal' },
            { id: 'volume', label: 'Volume stimato (m³)', inputmode: 'decimal' },
            { id: 'altezza', label: 'Altezza / Piani' },
            { id: 'materiali', label: 'Materiali e tipologia costruttiva', ...combo('materiali'), wide: true },
            { id: 'titolo', label: 'Titoli edilizi esibiti o verificati', ...combo('titolo'), wide: true },
            { id: 'descrizione', label: 'Descrizione dei fatti accertati', type: 'textarea', required: true, minLength: 30, wide: true, rows: 8 }
        ] },
        { title: 'Provvedimenti', fields: [
            { id: 'provvedimenti', label: 'Atti compiuti o proposti', type: 'checks', wide: true, options: PROVVEDIMENTI },
            { id: 'note', label: 'Note per l\'ufficio', type: 'textarea', wide: true }
        ] }
    ] },
    { id: 'allegati', label: 'Foto e allegati', groups: [] },
    { id: 'invio', label: 'Firma e invio', groups: [] }
];

const F = (id, label, o = {}) => ({ id, label, ...o });
export const SANZIONE = [
    { id: 'intervento', label: 'Violazione', groups: [{ title: 'Accertamento', fields: [
        F('data_ora', 'Data e ora della violazione', { type: 'datetime-local', required: true }),
        F('tipo', 'Materia', { type: 'select', required: true, options: ['Codice della Strada', 'Regolamento comunale', 'Ordinanza sindacale', 'Commercio', 'Rifiuti e ambiente', 'Altro'] }),
        F('norma', 'Norma violata', { type: 'combo', options: NORME, required: true, wide: true }),
        F('comma', 'Comma / lettera'),
        F('descrizione', 'Fatto contestato', { type: 'textarea', required: true, minLength: 30, wide: true, rows: 6 })
    ] }] },
    { id: 'luogo', label: 'Luogo', groups: [STEPS[1].groups[0], STEPS[1].groups[1]] },
    { id: 'persone', label: 'Soggetti', groups: [
        { title: 'Veicolo', fields: [F('targa', 'Targa'), F('veicolo', 'Tipo, marca e modello')] },
        persona('responsabile', 'Trasgressore'), persona('proprietario', 'Obbligato in solido') ] },
    { id: 'accertamenti', label: 'Sanzione', groups: [
        { title: 'Contestazione', fields: [
            F('contestazione', 'Contestazione immediata', { type: 'select', required: true, options: ['Sì', 'No'] }),
            F('motivo_mancata', 'Motivo della mancata contestazione immediata', { wide: true, ...combo('motivo_mancata') }),
            F('dichiarazioni', 'Dichiarazioni del trasgressore', { type: 'textarea', wide: true }) ] },
        { title: 'Importi e pagamento (da verificare sulla norma)', fields: [
            F('importo', 'Importo in misura ridotta (€)', { required: true, inputmode: 'decimal' }),
            F('pagamento', 'Termini e modalità di pagamento', { ...combo('pagamento'), required: true, wide: true }),
            F('ricorso', 'Autorità e termini per ricorso o scritti difensivi', { ...combo('ricorso'), required: true, wide: true }),
            F('accessorie', 'Sanzioni accessorie', { wide: true, ...combo('accessorie') }), F('punti', 'Punti patente', { ...combo('punti') }) ] }
    ] },
    STEPS[4], STEPS[5]
];
export const stepsFor = (d) => d?.modello === 'sanzione' ? SANZIONE : STEPS;
export const ALL_FIELDS = STEPS.flatMap((s) => s.groups.flatMap((g) => g.fields.map((f) => ({ ...f, step: s.id, group: g.title }))));
