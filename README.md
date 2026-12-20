# Szachy – lokalna aplikacja ze Stockfishem (WASM)

Działa w całości offline: silnik **Stockfish 19 (lite, WASM)** i biblioteka reguł **chess.js** leżą w tym folderze.
Brak CDN, brak zewnętrznych API, brak instalacji pakietów.

## Uruchomienie

Przeglądarki nie wczytają WASM z `file://`, dlatego potrzebny jest malutki serwer lokalny (jest w paczce).
Wymagany jest **Python 3** (preinstalowany na macOS/Linux; na Windows: python.org).

- **Windows:** dwuklik na `start.bat`
- **macOS / Linux:** `./start.sh` (lub `python3 serve.py`)

Strona otworzy się pod `http://localhost:8000/`. Inny port: `python3 serve.py 8080`.
Zamiast Pythona można użyć dowolnego serwera statycznego, który zwraca `.wasm` jako `application/wasm`.

## Obsługa

- Ruchy: przeciągnij figurę albo kliknij figurę i pole docelowe (podświetlają się legalne ruchy).
- „Grasz” obraca planszę. Ruchy obu stron wykonujesz sam; aplikacja niczego nie gra za przeciwnika.
- **Zaproponuj ruch** analizuje pozycję dla strony na ruchu i **tylko podświetla** ruch (złota ramka). Nic nie jest wykonywane automatycznie.
- Pod przyciskiem widać warianty z oceną (w pionkach, z perspektywy strony na ruchu) i szansą wylosowania.
- Cofnij ruch / Nowa partia, historia ruchów w notacji polskiej (S, G, W, H, K).
- Reguły: roszady, bicie w przelocie, promocja (z wyborem figury), szach, mat, pat, powtórzenie pozycji, 50 ruchów, brak materiału.

## Jak wybierany jest ruch

Stockfish analizuje pozycję w trybie MultiPV (kilka najlepszych wariantów). Każdy wariant dostaje wagę
`exp((ocena − najlepsza) / T)`, warianty słabsze od najlepszego o więcej niż limit są odrzucane, a ruch jest losowany z tych wag.

| Tryb | Warianty | T (cp) | Maks. strata (cp) | Charakter |
|---|---|---|---|---|
| Mocny | 3 | 12 | 30 | prawie zawsze najlepszy |
| Dobry | 4 | 35 | 80 | solidny, lekkie odchylenia |
| Naturalny | 5 | 70 | 150 | zwykle dobry, czasem alternatywa |
| Niedoskonały | 6 | 130 | 300 | bywa wyraźnie słabszy, bez rażących błędów |

Parametry są w tablicy `MODES` na początku `app.js`. Mat w kilku ruchach liczony jest jako bardzo wysoka ocena,
więc przy forsownym macie słabsze warianty zostają odrzucone.

## Pliki (wszystkie w jednym katalogu, bez podfolderów)

`index.html`, `style.css`, `app.js` – aplikacja · `chess.js` – reguły (BSD-2) ·
`stockfish-19-lite-single.js` + `.wasm` – silnik (GPLv3) · `serve.py`, `start.bat`, `start.sh` – serwer lokalny ·
`LICENSE-*.txt` – licencje.

## GitHub Pages

Wgraj wszystkie pliki do głównego katalogu repozytorium (Add file → Upload files), potem
Settings → Pages → Deploy from a branch → `main` / `(root)`. Strona będzie pod `https://LOGIN.github.io/REPO/`.
Źródła silnika: https://github.com/nmrugg/stockfish.js

Silniejszy, ale ok. 99 MB silnik: pobierz `stockfish-19-single.js/.wasm` (pakiet npm `stockfish`, folder `bin/`),
wrzuć obok `app.js` i zmień nazwę pliku w `app.js` (`new Worker(...)`).
