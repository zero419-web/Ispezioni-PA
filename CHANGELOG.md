# Changelog

## 1.2.1 - 2027-01-01
### Corretto / migliorato
- Violazioni e provvedimenti del sopralluogo: **checkbox selezionabili**, raggruppate per materia (edilizia, paesaggio, suolo pubblico, rifiuti, sicurezza), con ricerca e layout professionale.
- **Norma violata (multa):** sostituito il select nativo (ricerca rotta con gli optgroup) con un **picker a lista** ricercabile in tempo reale, gruppi sticky, tap per selezionare, «Altro» a mano.
- Elenchi normativi ampliati (~200 voci, 17 materie): CdS, edilizia, paesaggio, suolo pubblico, commercio, TULPS, rifiuti, animali, rumore, ordinanze del Sindaco, pubblicità, mercati, cantieri, aree protette, codice penale ricorrente, L. 689/1981.
- `js/norme.js` riorganizzato: un solo posto per normative, violazioni e provvedimenti; niente duplicati nell’elenco.
- Pratiche già salvate: le voci non più in elenco restano visibili e deselezionabili.

### Documentazione
- README aggiornato (sezione *Normative e elenchi selezionabili*, tabella file).

### Da verificare
- PHP non eseguito. Riferimenti normativi da controllare dall’ufficio competente.

## 1.2.0 - 2027-01-01
### Aggiunto
- Invio senza codice ente: marcato NON VERIFICATO (NV-…), salvato in `panzer_data`.
- Elenchi precompilati con articoli di legge e voce «Altro».
- PDF e ZIP protetti da password (AES-256).

### Da verificare
- PHP non eseguito. Riferimenti normativi da controllare.

## 1.1.0 - 2026-12-31
### Aggiunto
- Modello **Multa** (verbale di accertamento e contestazione), scelto dal pulsante **Nuovo**.
- Cifratura dell'invio verso l'Ente nel Service Worker, con chiave usa e getta negoziata col server (AES-256-GCM).

### Compatibilità
- Le pratiche esistenti restano sopralluoghi.
- Il server accetta ancora le app senza cifratura.

### Da verificare
- Invio completo con PHP non ancora provato.
