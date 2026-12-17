# 🐟 Fish Simulation — AI musi przetrwać

Symulacja neuroewolucji działająca w przeglądarce: populacja ryb, z których każda ma mózg
będący siecią neuronową o **~32 tysiącach połączeń** (20 → 160 → 128 → 64 → 2), liczony
**na GPU** (TensorFlow.js / WebGL). Ryby uczą się — bez żadnego nauczyciela, samą selekcją —
zjadać ciemnozielone glony i unikać żółtych roślin elektrycznych, których dotknięcie jest
natychmiastową śmiercią.

## Zasady świata

- **Glony (ciemnozielone)** — jedzenie. Zjedzenie daje +30 energii, a glony odrastają w losowym miejscu.
- **Rośliny elektryczne (żółte)** — śmiertelne. Dotknięcie kończy rybę. Widać wokół nich pulsujący obszar wyładowania.
- **Energia** — stale spada (im szybciej ryba płynie, tym szybciej). Zero energii = śmierć.
- **Świat** — torus 4000×4000 (wyjście za krawędź = wejście z drugiej strony).
- **Realizm ryb** — animowana płetwa ogonowa (tempo zależne od prędkości), płetwa grzbietowa i piersiowa, skrzela, oko, gradient ciała z jaśniejszym brzuszkiem, indywidualny odcień i rozmiar, cień pod rybą, bezwładność prędkości i zwrotność zależna od tempa pływania; martwe ryby dryfują brzuchem do góry.

## Mózg ryby

- 20 wejść: 8 sektorów widzenia × (bliskość glonów, bliskość prądu) + energia, prędkość, kierunek.
- Warstwy ukryte: 160 → 128 → 64, wyjścia: skręt i ciąg.
- 32 354 parametry na rybę; cała populacja liczy się jako jeden batched matmul na warstwę na GPU.

## Ewolucja

Na koniec pokolenia (wszystkie ryby martwe lub limit czasu): ranking po fitness
(zjedzone glony × 100 + czas przeżycia), 2 elity kopiowane bez zmian, potomstwo z
krzyżowania uniform + mutacji gaussowskich, ~5% świeżych losowych imigrantów.

## Uruchomienie

Strona jest w pełni statyczna (czysty HTML/JS, TensorFlow.js z CDN):

- **GitHub Pages**: `Settings → Pages → Deploy from branch → main / (root)`, potem otwórz `https://gfg207.github.io/Fish-Simulation/`
- **Lokalnie**: `python -m http.server` w katalogu repo i otwórz `http://localhost:8000`

> Uwaga: TensorFlow.js ładuje się z CDN, więc przy pierwszym otwarciu potrzebny jest internet.

## Sterowanie

| Element | Działanie |
| --- | --- |
| 1× / 3× / 10× / 30× / ⚡ Max | prędkość symulacji (Max = ile zdąży w 12 ms na klatkę) |
| Pauza / spacja | wstrzymanie |
| Reset ewolucji | nowa, losowa populacja |
| Mutacje | zakres mutacji (siła szumu genetycznego) |
| Populacja | liczba ryb (po restarcie) |
| Glony / rośliny | gęstość jedzenia i zagrożeń (od nowego pokolenia) |
| Podążaj za najlepszą rybą / F | kamera śledzi lidera (domyślnie włączona) |
| Pola widzenia | wizualizacja sektorów czucia najlepszej ryby |

## Struktura

- `index.html` — strona i panel sterowania
- `styles.css` — wygląd (ciemny motyw „głębiny”)
- `js/world.js` — świat: glony, rośliny, torus
- `js/brain.js` — populacja mózgów na GPU (TensorFlow.js): forward, krzyżowanie, mutacje
- `js/main.js` — pętla symulacji, czujniki, ewolucja, renderowanie, UI
