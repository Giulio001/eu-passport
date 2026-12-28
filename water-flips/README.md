# Water Flips

Gioco di moto d'acqua 3D multiplayer per browser, su computer e telefono. È indipendente dal plugin WordPress di questo repository.

## Avvio

```bash
cd water-flips
npm install
npm start        # http://localhost:8080 (porta diversa: PORT=3000 npm start)
npm test         # prove della fisica
```

Per giocare in rete basta pubblicare questa cartella su un hosting Node con supporto WebSocket: `server.js` serve i file e le stanze. Chi scrive lo stesso nome nel campo **Stanza** gioca insieme (massimo 12). Three.js viene caricato da jsDelivr.

## Comandi

| | Computer | Telefono |
|---|---|---|
| Guida | WASD o frecce | gas automatico, levetta a sinistra |
| Salto | Spazio (tieni premuto per caricare, rilascia) | Salto |
| Acrobazie | in volo, Spazio + direzione | in volo, Salto + direzione |
| Turbo | Shift | Turbo |
| Riparti / audio / menu | R / M / Esc | pulsanti in alto |

Funziona anche con un gamepad. Le acrobazie ricaricano il turbo.

## Struttura

- `js/world.js`: onde di Gerstner, fondale, isole, percorso e rampe; gli stessi dati alimentano fisica e shader
- `js/physics.js`: corpo rigido a 120 Hz con cinque punti di galleggiamento, e pilota automatico
- `js/water.js`: shader dell'acqua, simulazione delle scie sulla GPU, riflesso planare
- `js/sky.js`, `js/scenery.js`, `js/models.js`: cielo, isole, schizzi, moto e pilota
- `js/net.js`: multiplayer, tramite `server.js` o la stanza dal vivo di claude.ai
- `js/main.js`: gara, telecamera, interfaccia; la risoluzione si adatta alla velocità del dispositivo

Ogni client simula la propria moto e la comunica agli altri: adatto a giocare fra amici, non a prova di imbrogli. Gli avversari automatici sono simulati da chi avvia la gara e spariscono se esce.
