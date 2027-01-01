/**
 * ⚖️ Elenchi precompilati (indicativi: l'ufficio competente li deve verificare). Licenza: EUPL v1.2.
 *
 * Struttura:
 * - NORME: gruppi { g: titolo, v: string[] } per il campo «Norma violata» (multa)
 * - VIOLAZIONI: gruppi per le checkbox del sopralluogo (selezionabili, con ricerca)
 * - PROVVEDIMENTI: gruppi per gli atti compiuti o proposti
 * - LISTE: elenchi semplici per i combo
 */

/** Voce leggibile: "Art. X SIGLA — descrizione". Se sigla è vuota, la parte articolo resta così com'è. */
const voce = (articolo, sigla, desc) => {
    const a = String(articolo).trim();
    const s = String(sigla || '').trim();
    const d = String(desc).trim();
    if (!s) return a.includes('Art.') || a.includes('art.') ? `${a} — ${d}` : `Art. ${a} — ${d}`;
    return `Art. ${a} ${s} — ${d}`;
};

/** Gruppo da stringa compatta "art|desc;art|desc" */
const g = (titolo, sigla, testo) => ({
    g: titolo,
    v: testo.split(';').map((r) => {
        const i = r.indexOf('|');
        if (i < 0) return r.trim();
        return voce(r.slice(0, i), sigla, r.slice(i + 1));
    }).filter(Boolean)
});

/** Norma violata (modello Multa): picker a gruppi + ricerca + «Altro» */
export const NORME = [
    g('Codice della Strada — circolazione e comportamento', 'CdS',
        '6|Obblighi e divieti fuori dai centri abitati;' +
        '7|Divieti e limitazioni nei centri abitati (sosta, ZTL);' +
        '9|Competizioni sportive su strada;' +
        '9-bis|Gare non autorizzate;' +
        '9-ter|Gare di velocità;' +
        '15|Atti vietati sulle strade;' +
        '20|Occupazione della sede stradale;' +
        '21|Opere e cantieri stradali;' +
        '23|Pubblicità sulle strade;' +
        '25|Attraversamenti e uso della sede stradale;' +
        '29|Piantagioni e siepi;' +
        '30|Fabbricati e muri pericolanti;' +
        '40|Segnaletica orizzontale;' +
        '41|Semaforo;' +
        '42|Segnaletica verticale;' +
        '45|Omologazione ed installazione dispositivi di controllo;' +
        '46|Nozione di veicolo;' +
        '140|Principio informatore della circolazione;' +
        '141|Velocità non adeguata;' +
        '142|Limiti di velocità;' +
        '143|Posizione sulla carreggiata;' +
        '144|Circolazione nei centri abitati;' +
        '145|Precedenza;' +
        '146|Violazione della segnaletica e del semaforo;' +
        '147|Passaggi a livello;' +
        '148|Sorpasso;' +
        '149|Distanza di sicurezza;' +
        '150|Incrocio tra veicoli;' +
        '152|Uso dei fari;' +
        '153|Dispositivi di segnalazione e illuminazione;' +
        '154|Cambio di direzione e manovre;' +
        '155|Rumori e segnalazioni acustiche;' +
        '156|Rallentatori di velocità;' +
        '157|Fermata e sosta;' +
        '158|Divieto di fermata e sosta;' +
        '159|Rimozione del veicolo;' +
        '161|Ingombro della carreggiata;' +
        '162|Segnalazione di veicolo fermo;' +
        '164|Sistemazione del carico;' +
        '167|Sovraccarico;' +
        '168|Merci pericolose;' +
        '169|Trasporto di persone e animali;' +
        '170|Conducenti e passeggeri a due ruote;' +
        '171|Casco;' +
        '172|Cinture e seggiolini;' +
        '173|Lenti e uso del telefono;' +
        '174|Tempi di guida e riposo;' +
        '175|Autostrade: condizioni di circolazione;' +
        '176|Autostrade: comportamenti;' +
        '177|Veicoli di soccorso e precedenza;' +
        '179|Cronotachigrafo e limitatore;' +
        '180|Documenti di circolazione non esibiti;' +
        '181|Contrassegno di assicurazione;' +
        '182|Circolazione delle biciclette;' +
        '185|Trasporto di cose su veicoli;' +
        '186|Guida in stato di ebbrezza;' +
        '186-bis|Alcol: neopatentati e professionali;' +
        '187|Guida dopo uso di stupefacenti;' +
        '188|Veicoli al servizio di persone con disabilità;' +
        '189|Incidente: obbligo di fermarsi e soccorrere;' +
        '190|Comportamento dei pedoni;' +
        '191|Precedenza ai pedoni;' +
        '192|Obblighi verso gli agenti (alt);' +
        '193|Mancanza di assicurazione;' +
        '196|Responsabilità solidale;' +
        '201|Contestazione e notificazione;' +
        '202|Pagamento in misura ridotta;' +
        '203|Ricorso al Prefetto;' +
        '204-bis|Ricorso al Giudice di Pace;' +
        '213|Violazione del sequestro;' +
        '214|Violazione del fermo;' +
        '216|Documenti ritirati;' +
        '217|Circolazione con carta di circolazione sospesa;' +
        '218|Circolazione con patente sospesa'
    ),
    g('Codice della Strada — veicolo, patente, documenti', 'CdS',
        '72|Dispositivi di equipaggiamento;' +
        '75|Accertamento dei requisiti di idoneità;' +
        '78|Modifiche non autorizzate;' +
        '79|Efficienza dei veicoli;' +
        '80|Revisione;' +
        '93|Immatricolazione;' +
        '93-bis|Veicoli con targa estera;' +
        '94|Passaggio di proprietà;' +
        '97|Circolazione dei ciclomotori;' +
        '100|Targhe;' +
        '116|Guida senza patente o con categoria errata;' +
        '117|Limitazioni per neopatentati;' +
        '122|Esercitazioni di guida;' +
        '125|Patente di guida: requisiti;' +
        '126|Patente scaduta;' +
        '126-bis|Punti: mancata comunicazione del conducente;' +
        '135|Patenti estere;' +
        '116-bis|Guida con patente estera non convertita'
    ),
    g('Edilizia e urbanistica', 'DPR 380/2001',
        '6|Edilizia libera;' +
        '6-bis|CILA;' +
        '10|Permesso di costruire;' +
        '22|SCIA;' +
        '23|SCIA alternativa al permesso;' +
        '24|Agibilità;' +
        '27|Vigilanza sull\'attività urbanistico-edilizia;' +
        '30|Lottizzazione abusiva;' +
        '31|Interventi eseguiti in assenza di permesso o in totale difformità;' +
        '32|Variazioni essenziali;' +
        '33|Interventi di ristrutturazione edilizia in assenza di permesso o in difformità;' +
        '34|Interventi eseguiti in parziale difformità;' +
        '37|Interventi eseguiti in assenza o difformità dalla SCIA;' +
        '44|Sanzioni penali (reato edilizio);' +
        '65|Opere in conglomerato cementizio armato;' +
        '71|Denuncia dei lavori in cemento armato;' +
        '93|Denuncia dei lavori in zona sismica;' +
        '94|Autorizzazione sismica;' +
        '95|Sanzioni in materia sismica'
    ),
    g('Paesaggio e beni culturali', '',
        '146 D.Lgs. 42/2004|Autorizzazione paesaggistica;' +
        '167 D.Lgs. 42/2004|Interventi abusivi in area vincolata;' +
        '181 D.Lgs. 42/2004|Sanzioni penali per lavori su beni paesaggistici;' +
        '21 D.Lgs. 42/2004|Interventi soggetti ad autorizzazione su beni culturali;' +
        '169 D.Lgs. 42/2004|Sanzioni per interventi su beni culturali;' +
        '734 c.p.|Distruzione o deturpamento di bellezze naturali'
    ),
    g('Occupazione suolo pubblico e demanio', '',
        '20 CdS|Occupazione della sede stradale;' +
        '21 CdS|Opere e cantieri stradali;' +
        '7-bis D.Lgs. 267/2000|Violazione di regolamento comunale (occupazione suolo);' +
        '1161 cod. nav.|Occupazione di demanio marittimo;' +
        '823 c.c.|Demanio pubblico;' +
        '633 c.p.|Invasione di terreni o edifici;' +
        '639-bis c.p.|Deturpamento e imbrattamento di cose di interesse storico o artistico'
    ),
    g('Commercio e pubblici esercizi', 'D.Lgs. 114/1998',
        '7|Esercizi di vicinato;' +
        '8|Medie strutture di vendita;' +
        '14|Pubblicità dei prezzi;' +
        '15|Vendite straordinarie e sottocosto;' +
        '18|Vendita per corrispondenza e tv;' +
        '19|Vendita a domicilio;' +
        '22|Sanzioni e revoca;' +
        '28|Commercio su aree pubbliche;' +
        '29|Sanzioni per commercio su aree pubbliche'
    ),
    g('Somministrazione, spettacoli, TULPS', '',
        '64 D.Lgs. 59/2010|Somministrazione di alimenti e bevande;' +
        '17-bis TULPS|Violazioni amministrative;' +
        '68 TULPS|Pubblico spettacolo senza licenza;' +
        '69 TULPS|Spettacoli viaggianti;' +
        '80 TULPS|Agibilità dei locali di spettacolo;' +
        '86 TULPS|Esercizio senza licenza;' +
        '110 TULPS|Apparecchi da gioco;' +
        '115 TULPS|Agenzie di affari;' +
        '14-ter L. 125/2001|Vendita di alcol a minori;' +
        '51 L. 3/2003|Divieto di fumo'
    ),
    g('Rifiuti e ambiente', 'D.Lgs. 152/2006',
        '192|Divieto di abbandono di rifiuti;' +
        '193|Trasporto senza formulario;' +
        '208|Autorizzazione impianti di smaltimento e recupero;' +
        '212|Albo gestori ambientali;' +
        '226|Imballaggi;' +
        '255|Abbandono di rifiuti;' +
        '255-bis|Abbandono in casi particolari;' +
        '256|Gestione non autorizzata di rifiuti;' +
        '256-bis|Combustione illecita di rifiuti;' +
        '258|Registri e formulari;' +
        '261|Imballaggi: sanzioni;' +
        '674 c.p.|Getto pericoloso di cose'
    ),
    g('Animali e anagrafe canina', '',
        '672 c.p.|Omessa custodia di animali;' +
        '727 c.p.|Abbandono di animali;' +
        '544-ter c.p.|Maltrattamento di animali;' +
        '544-quater c.p.|Spettacoli o manifestazioni vietati con animali;' +
        '5 L. 281/1991|Anagrafe canina e abbandono;' +
        '1 L. 189/2004|Divieto di combattimenti tra animali;' +
        '2 ord. sind. / reg. locale|Obbligo di guinzaglio e museruola'
    ),
    g('Rumore, immissioni e quiete pubblica', '',
        '659 c.p.|Disturbo delle occupazioni o del riposo delle persone;' +
        '844 c.c.|Immissioni;' +
        '10 L. 447/1995|Controlli e sanzioni in materia di rumore;' +
        '6-bis D.Lgs. 267/2000 / reg. comunale|Orari e limiti acustici locali;' +
        '674 c.p.|Getto pericoloso di cose (fumi, esalazioni)'
    ),
    g('Regolamenti comunali e ordinanze del Sindaco', '',
        '7-bis D.Lgs. 267/2000|Violazione di regolamenti comunali;' +
        '50 D.Lgs. 267/2000|Ordinanza del Sindaco;' +
        '54 D.Lgs. 267/2000|Ordinanza contingibile e urgente;' +
        '650 c.p.|Inosservanza dei provvedimenti dell\'Autorità;' +
        '9 D.L. 14/2017|Ordine di allontanamento dal centro urbano;' +
        '10 D.L. 14/2017|Divieto di accesso urbano (DASPO urbano);' +
        '639 c.p.|Deturpamento e imbrattamento di cose altrui'
    ),
    g('Pubblicità, insegne e affissioni', '',
        '23 CdS|Pubblicità sulle strade;' +
        '7-bis D.Lgs. 267/2000|Violazione regolamento comunale pubblicità;' +
        '3 D.Lgs. 507/1993|Imposta comunale sulla pubblicità;' +
        '8 D.Lgs. 507/1993|Affissioni;' +
        '23 D.Lgs. 507/1993|Sanzioni in materia di pubblicità e affissioni'
    ),
    g('Mercati, fiere e commercio su aree pubbliche', '',
        '28 D.Lgs. 114/1998|Commercio su aree pubbliche;' +
        '29 D.Lgs. 114/1998|Sanzioni commercio su aree pubbliche;' +
        '7-bis D.Lgs. 267/2000|Violazione regolamento mercati;' +
        '16 D.Lgs. 114/1998|Forme speciali di vendita'
    ),
    g('Sicurezza cantieri e luoghi di lavoro', '',
        '99 D.Lgs. 81/2008|Notifica preliminare di cantiere;' +
        '26 D.Lgs. 81/2008|Obblighi connessi ai contratti d\'appalto;' +
        '90 D.Lgs. 81/2008|Obblighi del committente;' +
        '96 D.Lgs. 81/2008|Obblighi dei datori di lavoro esecutori;' +
        '18 D.Lgs. 81/2008|Obblighi del datore di lavoro'
    ),
    g('Aree naturali protette e vincoli idrogeologici', '',
        '13 L. 394/1991|Nulla osta dell\'ente di gestione;' +
        '30 L. 394/1991|Sanzioni nelle aree protette;' +
        '1 R.D. 3267/1923|Vincolo idrogeologico;' +
        '20 R.D. 3267/1923|Lavori vietati in zona di vincolo idrogeologico'
    ),
    g('Codice penale — fattispecie frequenti per la PL', '',
        '610 c.p.|Violenza privata;' +
        '612 c.p.|Minaccia;' +
        '635 c.p.|Danneggiamento;' +
        '624 c.p.|Furto;' +
        '624-bis c.p.|Furto in abitazione o con strappo;' +
        '349 c.p.|Violazione di sigilli;' +
        '414 c.p.|Istigazione a delinquere;' +
        '726 c.p.|Atti contrari alla pubblica decenza;' +
        '731 c.p.|Inosservanza dell\'obbligo dell\'istruzione elementare dei minori'
    ),
    g('Sanzioni amministrative (quadro generale)', '',
        '1 L. 689/1981|Principio di legalità;' +
        '3 L. 689/1981|Non trasmissibilità dell\'obbligazione;' +
        '13 L. 689/1981|Sequestro amministrativo;' +
        '14 L. 689/1981|Contestazione e notificazione;' +
        '16 L. 689/1981|Pagamento in misura ridotta;' +
        '18 L. 689/1981|Scritti difensivi e udienza;' +
        '20 L. 689/1981|Confisca;' +
        '22 L. 689/1981|Opposizione all\'ordinanza-ingiunzione'
    )
];

export const VIOLAZIONI = [
    {
        g: 'Edilizia (DPR 380/2001)',
        v: [
            'Opere in assenza di permesso di costruire (art. 31 DPR 380/2001)',
            'Opere in totale difformità o con variazioni essenziali (artt. 31-32 DPR 380/2001)',
            'Opere in parziale difformità (art. 34 DPR 380/2001)',
            'Ristrutturazione edilizia abusiva (art. 33 DPR 380/2001)',
            'Interventi in assenza o difformità da SCIA (art. 37 DPR 380/2001)',
            'Lottizzazione abusiva (art. 30 DPR 380/2001)',
            'Reato edilizio (art. 44 DPR 380/2001)',
            'Mancata CILA (art. 6-bis DPR 380/2001)',
            'Mancanza di agibilità (art. 24 DPR 380/2001)',
            'Opere in cemento armato senza denuncia (artt. 65, 71-72 DPR 380/2001)',
            'Violazioni antisismiche (artt. 93-95 DPR 380/2001)'
        ]
    },
    {
        g: 'Paesaggio, beni culturali e aree protette',
        v: [
            'Opere in area vincolata senza autorizzazione paesaggistica (art. 181 D.Lgs. 42/2004)',
            'Intervento su bene culturale senza autorizzazione (artt. 21 e 169 D.Lgs. 42/2004)',
            'Opere in area protetta senza nulla osta (artt. 13 e 30 L. 394/1991)',
            'Distruzione o deturpamento di bellezze naturali (art. 734 c.p.)'
        ]
    },
    {
        g: 'Suolo pubblico, demanio e strade',
        v: [
            'Occupazione abusiva di suolo pubblico o demaniale',
            'Occupazione di demanio marittimo (art. 1161 cod. nav.)',
            'Occupazione della sede stradale (art. 20 CdS)',
            'Cantiere stradale irregolare (art. 21 CdS)',
            'Invasione di terreni o edifici (artt. 633 e 639-bis c.p.)'
        ]
    },
    {
        g: 'Rifiuti e ambiente (D.Lgs. 152/2006)',
        v: [
            'Deposito o abbandono di rifiuti (D.Lgs. 152/2006)',
            'Abbandono di rifiuti (artt. 192 e 255 D.Lgs. 152/2006)',
            'Gestione illecita di rifiuti (art. 256 D.Lgs. 152/2006)',
            'Combustione illecita di rifiuti (art. 256-bis D.Lgs. 152/2006)'
        ]
    },
    {
        g: 'Sicurezza cantiere e provvedimenti',
        v: [
            'Notifica preliminare di cantiere omessa (art. 99 D.Lgs. 81/2008)',
            'Violazione di sigilli (art. 349 c.p.)',
            'Inosservanza di provvedimento dell\'Autorità (art. 650 c.p.)',
            'Altra violazione (descrivere)'
        ]
    }
];

/** Elenco piatto (compatibilità / export PDF): tutte le voci in ordine. */
export const VIOLAZIONI_EXTRA = VIOLAZIONI.flatMap((x) => x.v);

export const PROVVEDIMENTI = [
    {
        g: 'Atti penali e di polizia giudiziaria',
        v: [
            'Comunicazione di notizia di reato (art. 347 c.p.p.)',
            'Sequestro (art. 321 c.p.p.)',
            'Sequestro probatorio (art. 354 c.p.p.)',
            'Identificazione ed elezione di domicilio (artt. 161 e 349 c.p.p.)',
            'Sommarie informazioni (art. 351 c.p.p.)'
        ]
    },
    {
        g: 'Atti amministrativi e segnalazioni',
        v: [
            'Proposta di sospensione dei lavori (art. 27 DPR 380/2001)',
            'Proposta di ordine di demolizione (art. 31 DPR 380/2001)',
            'Sequestro amministrativo (art. 13 L. 689/1981)',
            'Verbale di sanzione amministrativa (L. 689/1981)',
            'Segnalazione all\'Ufficio Tecnico',
            'Diffida / invito a presentare documentazione'
        ]
    }
];

export const PROVVEDIMENTI_EXTRA = PROVVEDIMENTI.flatMap((x) => x.v);

export const LISTE = {
    motivo_mancata: [
        'Impossibilità di raggiungere il veicolo in eccesso di velocità (art. 201 c.1-bis lett. a CdS)',
        'Attraversamento con semaforo rosso (art. 201 c.1-bis lett. b CdS)',
        'Sorpasso vietato (art. 201 c.1-bis lett. c CdS)',
        'Assenza del trasgressore e del proprietario (art. 201 c.1-bis lett. d CdS)',
        'Rilevamento con dispositivo automatico (art. 201 c.1-bis lett. e-f CdS)',
        'Accesso a ZTL rilevato da dispositivo (art. 201 c.1-bis lett. g CdS)'
    ],
    pagamento: [
        'CdS: entro 60 giorni in misura ridotta; riduzione del 30% entro 5 giorni dove ammessa (art. 202 CdS). PagoPA o comando.',
        'CdS: entro 60 giorni in misura ridotta, senza riduzione del 30% (art. 202 CdS). PagoPA o comando.',
        'Entro 60 giorni dalla contestazione o notifica, in misura ridotta (art. 16 L. 689/1981). PagoPA o tesoreria comunale.'
    ],
    ricorso: [
        'Ricorso al Prefetto entro 60 giorni (art. 203 CdS) oppure al Giudice di Pace entro 30 giorni (art. 204-bis CdS).',
        'Scritti difensivi all\'autorità competente entro 30 giorni (art. 18 L. 689/1981).'
    ],
    accessorie: [
        'Nessuna',
        'Rimozione del veicolo (art. 159 CdS)',
        'Fermo amministrativo (art. 214 CdS)',
        'Sequestro finalizzato alla confisca (art. 213 CdS)',
        'Ritiro di documenti (art. 216 CdS)',
        'Ritiro della patente (artt. 218-219 CdS)',
        'Ripristino dei luoghi',
        'Cessazione dell\'attività abusiva',
        'Confisca della merce (art. 20 L. 689/1981)'
    ],
    punti: ['Nessuno', '1', '2', '3', '4', '5', '6', '8', '10'],
    destinazione: [
        'Zona A - centro storico',
        'Zona B - completamento',
        'Zona C - espansione',
        'Zona D - produttiva',
        'Zona E - agricola',
        'Zona F - servizi e attrezzature'
    ],
    materiali: [
        'Muratura',
        'Cemento armato',
        'Struttura metallica',
        'Legno',
        'Prefabbricato',
        'Blocchi di cemento e lamiera'
    ],
    titolo: [
        'Nessun titolo esibito',
        'Permesso di costruire (art. 10 DPR 380/2001)',
        'SCIA (art. 22 DPR 380/2001)',
        'SCIA alternativa al permesso (art. 23 DPR 380/2001)',
        'CILA (art. 6-bis DPR 380/2001)',
        'Edilizia libera (art. 6 DPR 380/2001)',
        'Condono o sanatoria (art. 36 o 36-bis DPR 380/2001)',
        'Autorizzazione paesaggistica (art. 146 D.Lgs. 42/2004)'
    ],
    operatori: [
        'Nessuno',
        'Altro agente di Polizia Locale',
        'Tecnico comunale',
        'Carabinieri',
        'Carabinieri Forestali',
        'Polizia di Stato',
        'Guardia di Finanza',
        'Vigili del Fuoco',
        'Personale ASL / ARPA'
    ]
};
