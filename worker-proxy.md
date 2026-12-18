# Worker proxy (opcjonalny)

Trzyma klucze poza przeglądarką i cache'uje odpowiedzi (5 min).

## Wdrożenie
1. `npm i -g wrangler` → `wrangler login`
2. `wrangler init btx-proxy --type=javascript` (albo użyj tego pliku jako `src/index.js`)
3. Sekrety:
```
wrangler secret put TWELVE_DATA_KEY
wrangler secret put ALPACA_KEY_ID
wrangler secret put ALPACA_SECRET
```
4. `wrangler deploy`

## Endpoint
`GET /bars?symbol=SPY&tf=5min&provider=twelve` → `{ symbol, tf, bars:[{t,o,h,l,c,v}] }`
`GET /health` → `{ ok: true }`

## Dashboard
Ustawienia → Worker URL: `https://btx-proxy.<subdomena>.workers.dev` → Test połączenia.

## Notowania na żywo (worker-quotes.js) — zalecane
`worker-quotes.js` to osobny, bezkluczowy Worker: `GET /quotes?symbols=NVDA,ASML.AS,EURUSD=X&range=1d|5d` zwraca cenę ostatniej transakcji
i świece 5m z Yahoo (po stronie serwera, z CORS). Wdrożenie: Cloudflare → Workers → Create → wklej plik → Deploy,
potem w aplikacji Ustawienia → Worker URL. `btx-realtime.js` użyje go jako pierwszego źródła (jedno zapytanie na wszystkie symbole);
gdy Worker nie odpowiada, wraca do Yahoo bezpośrednio, a potem przez publiczne proxy.


### Wdrożenie jednym kliknięciem (zalecane — bez tego ceny z przeglądarki bywają blokowane)
1. Otwórz: https://deploy.workers.cloudflare.com/?url=https://github.com/tomekfalek-cyber/BTX-daytrader/tree/main/worker-quotes
2. Zaloguj się do Cloudflare, zostaw nazwę `btx-quotes`, kliknij Deploy.
3. Aplikacja domyślnie próbuje `https://btx-quotes.tomek-falek.workers.dev` — jeśli Twoja subdomena workers.dev jest inna,
   wpisz adres Workera w Ustawienia → Worker URL.
4. Test: otwórz `https://<adres>/quotes?symbols=NVDA,EURUSD=X` — powinien zwrócić JSON z cenami.

Folder `worker-quotes/` zawiera kopię `worker-quotes.js` (plik `index.js`) + `wrangler.toml`; zmieniaj oba pliki naraz (pilnuje tego test).
Gdy ceny nie są na żywo, na górze aplikacji pojawia się czerwony baner z przyczyną (Worker / Yahoo bezpośrednio / proxy).
