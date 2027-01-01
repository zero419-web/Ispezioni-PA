# 👮‍♂️ Sopralluoghi PA 🏛️

> [!TIP]
> 🌐 [https://zero419-web.github.io/Ispezioni-PA/?spia](https://zero419-web.github.io/Ispezioni-PA/?spia)
>
> `spia.js` è un pannello di diagnostica. Non serve al funzionamento normale: si attiva solo se aggiungi ?spia in fondo all'indirizzo.
>
> Compare un riquadro nero con scritte verdi che mostra:
> 
> • se il motore PIN e il modulo sopralluoghi sono partiti
>
> • se i file principali vengono scaricati, e quanto pesano
> • gli errori, gli ultimi tocchi e se qualcosa copre il pulsante "Profilo"
>

App per 👮‍♂️ l'agente comunale 🏛️ che redige **verbali di sopralluogo** (immobili, terreni e cantieri abusivi) e **multe** (verbali di accertamento e contestazione): compilazione guidata, foto e allegati, firma, invio all'Ente.

Opera derivata da [⚙️🪖 Panzer-Core-Framework](https://github.com/zero419-web/Panzer-Core-Framework) di Valentino Aglianò, distribuita con la stessa licenza **EUPL v1.2** (`LICENSE`). Le note sui componenti di terze parti sono in `LICENSE.md`.

## Cosa fa
**Agente (telefono, tablet, PC)**
- Due modelli da **Nuovo**: sopralluogo oppure multa (verbale di accertamento e contestazione: violazione, veicolo, trasgressore, obbligato in solido, importo, pagamento, ricorso; foto facoltative)
- Invio cifrato verso l'Ente, oltre all'HTTPS: il Service Worker negozia una chiave usa e getta, AES-256-GCM
- PIN di 16–32 caratteri, passkey, blocco automatico, cambio PIN (dal framework originale)
- Cruscotto con bozze, verbali in attesa e inviati; ricerca
- Verbale in 6 passi, con GPS, dati catastali, soggetti, violazioni, provvedimenti
- Foto da fotocamera o galleria, documenti, didascalie, impronta SHA-256
- Firma sul dispositivo, PDF del verbale, pacchetto ZIP per la PEC
- Salvataggio automatico cifrato (AES-256), funzionamento senza rete, invio automatico al ritorno della connessione
- Documenti di servizio consultabili nel visore protetto

**Ufficio (`api/ufficio.php`)**
- Elenco dei verbali ricevuti, dettaglio, foto, scarico ZIP, stato della pratica

## Prova sul proprio PC
Serve PHP 8.1 o superiore con le estensioni `mbstring` e `zip`. Dalla cartella del progetto:

```bash
php api/gestione.php ente "Comune di ..."
php api/gestione.php agente PL001 "Rossi Mario"    # stampa il codice di invio
php api/gestione.php ufficio protocollo            # stampa la password dell'ufficio
php -S localhost:8080
```
- App: `http://localhost:8080`
- Ufficio: `http://localhost:8080/api/ufficio.php`

Nell'app: crea il PIN, apri **Profilo**, inserisci matricola e codice di invio, premi **Verifica collegamento**.

## Messa in esercizio
1. **HTTPS obbligatorio.** Senza certificato l'app non si avvia sul telefono (vale solo l'eccezione `localhost`).
2. Copiare il progetto sul server (Apache o XAMPP) ed eseguire i comandi `gestione.php` sul server.
3. I dati ricevuti vanno in `sopralluoghi_dati`, accanto alla cartella del progetto. È consigliato spostarli fuori dalla radice web con la variabile d'ambiente `SOPRALLUOGHI_DATI`, impostata sia per il web server sia per la riga di comando. Con nginx è necessario: il file `.htaccess` di protezione vale solo per Apache.
4. Prevedere copie di sicurezza e cifratura del disco: **sul server i file non sono cifrati**.
5. Telefono smarrito o agente cessato: `php api/gestione.php revoca PL001`.

## Da sapere prima di usarla sul campo
- Dopo **3 PIN errati** il caveau viene cancellato: le pratiche non inviate sono perse. Lo stesso se si cancellano i dati del browser. Inviare appena possibile.
- Il caveau si richiude dopo 10 minuti dallo sblocco o dopo 60 secondi in secondo piano. Le foto scattate nel frattempo restano in attesa: sbloccare senza chiudere l'app. Se il telefono chiude il browser mentre è aperta la fotocamera, lo scatto va ripetuto.
- Senza rete e a caveau chiuso compare la schermata di sblocco essenziale del framework: inserito il PIN si apre l'app. L'app va sincronizzata almeno una volta con la rete (**Documenti → Scarica e cifra**).
- La firma è grafica, non è una firma digitale qualificata. Il numero `SOP-…` è una ricevuta, non il protocollo dell'Ente.

- **Incognito:** il blocco «Modalità Protetta Richiesta» è quello originale del framework. `index.html` deve caricare solo `app.js`: il resto viene importato dopo, per non cambiare i tempi del controllo.
- **Sito protetto da password** (per esempio Netlify Drop): il `<link rel="manifest">` deve avere `crossorigin="use-credentials"`, altrimenti il manifest non viene scaricato e compare il blocco Incognito.

## Invio cifrato
Per ogni blocco il Service Worker chiede al server una chiave usa e getta (valida 5 minuti), ricifra con AES-256-GCM e invia. Non ci sono chiavi permanenti da gestire. La chiave viaggia sulla stessa connessione HTTPS, quindi la protezione dipende da HTTPS. Le app precedenti restano accettate. Aggiornare app e server insieme.

## Cosa deve validare l'Ente
- Modello di multa: campi, importi, termini, numerazione e notifica. L'app non calcola importi, non assegna la numerazione ufficiale, non notifica e non si collega a PagoPA.
- Testi delle violazioni e riferimenti normativi (`js/norme.js` e `js/schema.js`): sono **indicativi** e vanno controllati dall'ufficio competente prima dell'uso operativo.
- Trattamento dei dati personali (GDPR, D.Lgs. 51/2018 per le attività di polizia giudiziaria), tempi di conservazione, informativa.
- Verifica di sicurezza indipendente prima dell'uso con dati reali.

## Normative e elenchi selezionabili
- **Sopralluogo** — passo *Accertamenti*: violazioni e provvedimenti a **checkbox**, organizzati per materia (edilizia, paesaggio, suolo pubblico, rifiuti, sicurezza). Ricerca nell'elenco se le voci sono molte. Campo libero «Altra violazione» se manca la fattispecie.
- **Multa** — campo *Norma violata*: elenco a gruppi (Codice della Strada, commercio, TULPS, rifiuti, ordinanze, …) con ricerca e voce «Altro (scrivi a mano)».
- Tutte le liste vive in `js/norme.js`: si aggiornano lì senza toccare la logica del verbale. I riferimenti restano indicativi.

## File principali
| File | Contenuto |
|---|---|
| `js/schema.js` | campi di sopralluogo e multa (modificare qui) |
| `js/norme.js` | elenchi di legge, violazioni e provvedimenti (checkbox e combo) |
| `js/sopralluoghi.js` | cruscotto e verbale |
| `js/store.js` | archivio cifrato |
| `js/report.js`, `js/invio.js` | PDF, ZIP, trasmissione |
| `api/` | server dell'Ente |
| `js/app.js`, `js/SDK.js`, `ServiceWorker.js` | framework originale, con modifiche minime (cifratura dei record, esclusione di `/api/`, GPS, ricifratura dell'invio con chiave usa e getta) |

`PANZER_BREAK_GLASS_VAULT_EXTRACTOR.html` e `PANZER_ANALISI_FORENSE_DEMO.html` sono gli strumenti originali: non leggono le pratiche di sopralluogo. In produzione valutare se rimuoverli.

## ⚖️ Licenza

<details>
<summary><strong>⚖️ Espandi Licenza EUPL v1.2 e Riuso PA</strong></summary>
<br>

- ⚙️📑 Progetto rilasciato sotto licenza aperta **🇪🇺 EUPL v1.2** (*European Union Public Licence*) e metadati `publiccode.yml` secondo le **Linee Guida AgID sull'acquisizione e il riuso di software per le PA (Art. 68 e 69 del CAD)**, rendendolo idoneo alla valutazione comparativa e all'adozione da parte delle amministrazioni.

- 📜 La legalità del riuso, la trasparenza del codice e la conformità ai framework normativi dell'Unione Europea sono garantiti. Consulta i file : 

   - [`LICENSE`](/LICENSE)

   - [`LICENSE.md`](/LICENSE.md)

</details>

### 🇮🇹🛰️ Proposta a catalogo N...

[https://github.com/italia/catalogo-software/issues/73](https://github.com/italia/catalogo-software/issues/73)
