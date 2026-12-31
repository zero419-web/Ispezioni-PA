# Changelog

## 1.1.0 - 2026-12-31
### Aggiunto
- Modello **Multa** (verbale di accertamento e contestazione), scelto dal pulsante **Nuovo**.
- Cifratura dell'invio verso l'Ente nel Service Worker, con chiave usa e getta negoziata col server (AES-256-GCM).

### Compatibilità
- Le pratiche esistenti restano sopralluoghi.
- Il server accetta ancora le app senza cifratura.

### Da verificare
- Invio completo con PHP non ancora provato.
