# BTX daytrader

https://tomekfalek-cyber.github.io/BTX-daytrader/

Paper / sygnałowy asystent daytradingu (akcje, ETF, FX) pod ręczne XTB. Działa z GitHub Pages.

## Szybki start
1. Otwórz GitHub Pages projektu
2. Ustawienia → klucz **Twelve Data** → Test dostawcy (LIVE)
3. Pulpit → autonomia paper ON
4. Sesja US ok. **15:30–22:00 PL** (pn–pt)
5. Karta handlu na górze: LONG/SHORT, SL, TP → kopiuj do XTB

## Co jest w środku
- Signal Desk (siła, score Active DT ≥63)
- Risk PRO (0.5%, max 2 pozycje, max 6 transakcji dziennie)
- Engine Hardening (LIVE bez synth, weekend OFF, reset dnia, flat koniec US)
- Pro Edge + Pakiet DT (pullback, open 15m, tech XOR QQQ, spread)
- Edukacja, journal, plan 7 dni
- Box **Dlaczego 0 trade** + zwijane panele na Pulpicie

## Instrumenty i limity
- 13 symboli (US: NVDA, ANT, TSLA, META, AAPL, QQQ, SPY; EU: ASML, SAP, SIE.DE; FX: EURUSD, GBPUSD, USDJPY) — lista jest wpisana na stałe w `index.html` (`SYMBOLS`)
- Free Twelve Data ma limit zapytań — przy 13 symbolach i skanie co 120–180 s pilnuj budżetu API
- To nie gwarancja zysku; paper ≠ real XTB
- Auto-zlecenia XTB tylko przy xAPI ONLINE + świadomy ARM (DEMO)

## Parametry strategii
Wartości efektywne po starcie ustawia `btx-canon.js` (CANON: `tpR: 2`, `maxDayTrades: 6`, `minStrengthOpen: 3`), a `btx-pro-frequency.js` może obniżyć minimalną siłę do 2. Domyślne wartości w `strategy-pro.js` są nadpisywane. CI niczego nie nadpisuje.

## Dev / CI
- Moduły JS są dopisane jako `<script src>` na końcu `index.html` (kolejność = kolejność ładowania; `anti-flicker.js` pierwszy)
- Workflow `.github/workflows/pages.yml`: guard rozmiaru krytycznych plików → `node --check` → sprawdzenie, że wszystkie skrypty istnieją → `npm test` → dopiero deploy (tylko z `main`)
- Testy: `npm test` (jednostkowe) oraz `npm run test:app` (smoke całej aplikacji w jsdom: czy bot handluje, sesje, brak pozycji na noc, brak błędów JS)
- `dashboard/index.html` to tylko przekierowanie do strony głównej

## Ceny i wykresy na żywo (btx-realtime.js)
- Ładowany jako ostatni moduł. Co 8 s (z Workerem) lub 15 s (bez) pobiera RÓWNOLEGLE wszystkie symbole z Yahoo (cena ostatniej transakcji + prawdziwe świece 5m) i wpisuje je do `ST.series`; po każdym skanie przerysowuje wykres.
- Skan nie dokleja już syntetycznych świec, gdy RT ma dane. Bez danych RT aplikacja działa jak wcześniej.
- Plakietka u dołu po lewej: `● RT 13/13 · źródło · godzina` (najechanie myszą pokazuje wiek ceny każdego symbolu). Opcjonalnie `CFG.rtSec` (3–120 s).
- Zalecany Worker `worker-quotes.js` (patrz `worker-proxy.md`) — bez niego przeglądarka musi trafić w Yahoo bezpośrednio albo przez publiczne proxy.
- Gdy ceny NIE są na żywo (mniej niż połowa symboli świeża >3 min), na górze pojawia się czerwony baner z przyczyną i linkiem do wdrożenia Workera; bot wtedy nie otwiera nowych pozycji.
- To notowania giełdowe z Yahoo, nie feed CFD z XTB: różnica kilku groszy/pipsów (spread, marża CFD) jest normalna.

## Bezpieczeństwo
- Klucze w localStorage przeglądarki — nie współdziel urządzenia
- Docelowo: Worker proxy (`worker-proxy.js`, opis w `worker-proxy.md`) dla kluczy API

## Start sesji (PRO)

1. Otwórz GitHub Pages z `?v=mon1` i hard refresh (Ctrl+Shift+R).
2. Ustawienia → klucz Twelve Data → Zapisz → Test.
3. Reset paper na początku tygodnia / po zmianach sizingu.
4. Auto ON, sesja ALL lub US od 15:30 PL.
5. Na pulpicie: **PRO DAYTRADER** checklist + **Kopiuj plan XTB**.
6. Ręcznie wprowadzaj na XTB tylko plany A+/A gdy się uczysz.
7. Przed końcem sesji US (~21:45 PL) bez nowych wejść; flat paper.

Kanon: risk 0.35%, max 2 poz., TP 2R, time-stop 24, confirm 1, capital-lock ON.

## Stan kanoniczny (zgodny z kodem)

| Parametr | Wartość |
|----------|---------|
| Risk / trade | **0.35%** |
| Max pozycji | **2** |
| Max trades / dzień | **6** (CFG) |
| TP | **~2R** |
| Time-stop | **24 świece** (przy cyklu≠5m to nie jest 24×5min ściśle) |
| Min hold | **8 świec** + **10 min zegarowych** (hold-discipline) |
| Auto-OPEN | tylko grade **A/A+** (pro-elite-pack) |
| Paper | asystent pod **ręczne XTB** — brak auto-egzekucji u brokera |

### Architektura (po porządkach)
- Wskaźniki testowane: `engine-core.mjs` (Node testy).
- UI/paper: `index.html` + moduły `.js`.
- **Jedna ścieżka open/close:** `btx-engine-singleton.js` (na końcu ładownia) — dalsze nakładki `openPos` są ignorowane.
- Usunięte z runtime m.in. `pro-upgrade-6`, `signal-lock`, `code-hygiene`, `engine-hardening-patch`, `openpos-pipeline` (nadmiar wrapperów).

### Czego NIE ma
- Oficjalnego API XTB / auto-orderów
- Dowodu przewagi na realnych danych 5m (demo ≠ rynek)
- Gwarancji zysku

### Backtest
Przycisk backtest na demo generuje wynik na **świecach syntetycznych/demo**, nie na 250 sesjach dziennych. Traktuj jako test silnika, nie dowód edge.


### Backtest PRO
Przycisk **Backtest** (prawy dolny róg) + zakładka Backtest:
- dane **5m z Twelve Data** (wymaga klucza)
- koszty + poślizg
- porównanie **RANDOM baseline**
- bez klucza / na demo = **brak dowodu edge**

### Częstotliwość (daytrade)
Cel operacyjny: **ok. 2 transakcje / dzień sesyjny** przy sile≥3, grade A/B+, RVOL≥0.65. Nie forsujemy ilości kosztem risk 0.35%.

## BTX PRO (kanon)

| Parametr | Wartość |
|----------|---------|
| Risk | 0.35% |
| Max pozycji | 2 |
| Max trades/dzień | 6 |
| Cel operacyjny | ~2/dzień |
| Min siła | 2 w trybie częstotliwości (CANON: 3) |
| Min hold | 4 świece / 6 min |
| Time-stop | 24 świece |
| Gate | `gateCheck` w `strategy-pro.js` + CANON (singleton nie jest efektywną ścieżką, patrz ARCHITECTURE.md) |

Nie jest to autobroker XTB. Paper + ręczne kopiowanie.


## Silnik `btx-core.mjs` (rdzeń CLI/backtestu)

Przeglądarka używa równoległej implementacji (`index.html`, `strategy-pro.js`); pełna migracja jest w planach (ARCHITECTURE.md).

Czyste funkcje bez DOM:
- sygnał na **zamknięciu** świecy, wejście na **otwarciu** następnej
- koszty (spread, poślizg, prowizja, przewalutowanie)
- EOD flat, limity dnia, backtest + **random baseline**

```bash
npm test
node backtest.mjs --demo --market FX
```

UI: karta **KOPIUJ NA XTB** (bridge ładuje core).


## Przełamanie trendu „AI traci” — checklist

1. **Prawdziwe dane 5m** → `npm run validate:demo` albo `node backtest.mjs --market FX --validate a.csv b.csv c.csv`
2. **OOS filtr setupów** — panel na pulpicie; ujemne setupy OFF (`btx-oos-filter.js`)
3. **Dziennik forward 4–8 tyg.** — `btx-forward-journal.js` (n, WR, suma R, XTB)
4. **Risk XTB ≤0,5–1%** przy małym kapitale; paper CANON **0,35%**
5. **Bez nowego AI** dopóki validate ≠ PASS
6. **Raport tygodniowy** na pulpicie (`btx-weekly-report.js`)

Werdykt validate: dopiero PASS na ≥3 instrumentach + forward ≥4 tyg. → rozważ większy size na XTB.

## Bramki: nic nie blokuje handlu na stałe

Każda bramka jest jawna w logu, ma limit czasu albo reset i jest sprawdzana testem (`tests/blockers.test.mjs`).

| Bramka | Zachowanie | Wygasa / reset |
|---|---|---|
| Kill-switch setupu (`pro-elite-pack.js`) | ≥8 transakcji w oknie 14 dni, WR < 35% i suma < 0 ⇒ setup wstrzymany | po 7 dniach wraca sam, statystyki liczone od nowa |
| Streak guard (`btx-streak-guard.js`) | 3 straty z rzędu lub −3R ⇒ pauza do północy. Liczy od najnowszych transakcji, wynik ~0R (BE) jest neutralny | pauza nie odnawia się na tych samych transakcjach |
| Limity dnia | 6 transakcji, 3 straty z rzędu; **ostatnie 2 sloty dnia tylko dla siły ≥ 4**, żeby słabe wejścia rano nie zjadały limitu przed najlepszymi okazjami | reset o północy czasu PL |
| Próg siły sygnału | `BTX_CANON.minStrengthOpen` jest podłogą (nakładki mogą ją tylko podnieść). Wcześniej `strategy-pro` miał 2, a bramka grade 3, więc sygnały siły 2 przechodziły jedną bramkę i padały na drugiej | jedno źródło prawdy |
| Filtr OOS (`btx-oos-filter.js`) | blokuje setupy z ujemnym OOS. **Setupy bez walidacji są dozwolone** (silnik przeglądarki ma inne nazwy niż `btx-core`). Tryb ostry: `BTX_OOS_STRICT=1`. Wczytanie wyniku: `BTX_OOS.applyJson(plik)` po `backtest.mjs --validate --json plik.json` | — |
| Święta (`btx-holidays.js`) | NYSE, Xetra, GPW i FX: bez wejść, gdy rynek stoi | kalendarz liczony dla każdego roku |
| Lejek (`btx-gate-funnel.js`) | panel „LEJEK 24h”: ile prób, ile otwarto, najczęstsze odmowy. **KONFLIKT BRAMEK**, gdy silny sygnał (≥4) jest odrzucony przez niejawną bramkę | — |

Uwaga o kolejności: `strategy-pro.js` przez ok. 24 s po starcie przepisuje `openPos`, dlatego nakładki (OOS, streak, lejek, elite) dopinają się dopiero po tym czasie i same się odnawiają co kilka sekund.

## Uczciwa ocena względem rozwiązań komercyjnych

| Obszar | Stan | Czego kod nie zastąpi |
|---|---|---|
| Walidacja przewagi (walk-forward, odporność, werdykt) | jest | prawdziwe dane 5m z ≥ 6 miesięcy i ≥ 3 instrumentów |
| Koszty, sesje, święta, brak pozycji na noc | jest | aktualne spready z xStation |
| Ochrona kapitału (ryzyko, limity, kill-switch, streak) | jest | dyscyplina w realizacji |
| Dziennik forward, raport tygodniowy, GO/NO-GO | jest | min. 8–12 tygodni własnego forward testu |
| Egzekucja | ręczna (xStation) | licencjonowany dostęp API brokera |
| Dowód skuteczności | brak | zaudytowany track record na prawdziwych transakcjach |

Żaden bot nie gwarantuje zysku. „60% agentów AI traci” bierze się z braku przewagi po kosztach, a ten projekt ma narzędzia, by to sprawdzić zanim zaryzykujesz pieniądze (werdykt `--validate`, test losowego wejścia, forward test).

## Ceny bota vs XTB

Dlaczego ceny w bocie bywają inne niż w xStation i co z tym zrobiono:

| Przyczyna | Rozwiązanie |
|---|---|
| Feed Twelve Data to zamknięcie ostatniej świecy 5 min (opóźnienie 5–15 min), xStation pokazuje bid/ask na żywo | Panel **Ceny vs XTB** (Desk): cena bota, źródło (LIVE/NIEAKTUALNE/rynek zamknięty/DEMO) i wiek ceny |
| CFD na XTB ma spread/markup wliczony w cenę | Szacowany bid/ask oraz **kalibracja**: wpisz cenę z xStation, a wejście, SL i TP w ticketach i kartach zleceń zostaną przeliczone na ceny XTB (ważne 2 h; odrzuca różnicę > 5%) |
| Ceny FX były wyświetlane z 2 miejscami po przecinku (np. 1.08 zamiast 1.08432) | Precyzja jak w xStation: FX 5, pary z JPY 3, złoto 2, akcje i ETF 2 (tabele, wykres, pozycje, ticket) |
| QQQ i SPY były mapowane na indeksy US100/US500 (punkty, inna skala niż ETF) | `QQQ.US` i `SPY.US` (ETF CFD w skali ETF). US100/US500 to indeksy, dla nich cena musiałaby być przeliczona |
| W ticketach EU akcje bez sufiksu | `ASML.NL`, `SAP.DE`, `SIE.DE` |
| Po błędzie API do prawdziwej serii dochodziły syntetyczne świece i cena odpływała od rynku | Seria z prawdziwymi danymi nie jest już losowana (świece płaskie), a sygnały na cenie starszej niż 45 min są blokowane („dane nieaktualne”) |
| Dane DEMO są syntetyczne | Oznaczone w panelu jako „DEMO (nie do zleceń)” |

Uwaga: dostępność `ANT.US` (Anthropic, Nasdaq od 19.11.2026) w ofercie XTB sprawdź w xStation. Nowe notowania XTB dodaje z opóźnieniem.

## Dane rynkowe vs XTB (ważne)

- **Wykres i sygnały** korzystają z **Twelve Data** (świece **5 minut**, listing z `exchange` / `mic_code` dla EU).
- **XTB xStation** pokazuje **CFD** (własny feed + spread) — cena i kształt mogą się różnić; to nie błąd samego scoringu.
- Bez klucza Twelve Data bot może pokazywać **DEMO** (syntetyczne świece) — **nie kopiuj wtedy poziomów na XTB**.
- W zakładce wykresu etykieta: `LIVE 5m · Twelve Data` albo `DEMO`.
- Opcjonalnie kalibracja vs XTB: panel cen / `price-guard.js`.

## UI (audit)

- `index.html` to **pełny pulpit** (nie cienki loader ze starego SHA).
- Warstwa cen: `chart-live.js`, `live-prices.js`, `btx-live-truth.js`, `btx-data-contract.js` (spójność listingu).
