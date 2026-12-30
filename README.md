# SPMPZ

Website of Zamość Twin Towns Organization (Stowarzyszenie Przyjaciół Miast Partnerskich Zamościa).

The site is a framework-free, bilingual static experience. Every Polish and English page shares a flowing Genesio-based presentation with four visual variants:

- `?variant=a` — green,
- `?variant=b` — blue,
- `?variant=c` — Zamość fortress,
- `?variant=d` — Europe.

The picker stores an explicit choice in `localStorage`. Without JavaScript, Variant A and all content remain available.

The canonical English homepage is `english.html`; the older `index_en.html`, `index_enn.html` and `en/index.html` addresses redirect to it. The committed HTML files are the source of truth. After editing them, run the synchronization command below to rebuild galleries and update the local Sites preview without regenerating page copy:

```bash
npm run render:pages
```

## Local preview

```bash
python3 -m http.server 4173 --bind 127.0.0.1
```

Open `http://127.0.0.1:4173/`.

## Tests

```bash
node --test
git diff --check
```

The tests verify all PL/EN page pairs, both variants, accessibility adaptations, URL/storage behavior, navigation behavior, local asset targets and parity with the GPT Sites bundle.

## Lokalne galerie i publikacja przez FTP

Galerie są przygotowywane na komputerze i publikowane jako zwykłe pliki statyczne. Serwer nie potrzebuje PHP, bazy danych ani panelu administracyjnego.

Jednorazowo zainstaluj narzędzie do optymalizacji zdjęć:

```bash
npm install
```

Każda galeria ma osobny katalog:

```text
gallery-sources/<identyfikator>/
├── gallery.json
└── originals/
    ├── pierwsze-zdjecie.jpg
    └── drugie-zdjecie.jpg
```

`gallery.json` wskazuje polską i angielską nazwę galerii, strony spotkania oraz kolejność zdjęć, opisy alternatywne, podpisy i źródło. W stronach docelowych musi znajdować się pusty slot:

```html
<!-- gallery:<identyfikator>:start --><!-- gallery:<identyfikator>:end -->
```

Pole `photos` może być pustą tablicą. Wtedy generator usuwa wcześniejszą zawartość slotu i nie pozostawia na stronie pustej sekcji galerii. Gotowy przykład znajduje się w `gallery-sources/twin-green-2026/`.

Zdjęcia ze spotkania **Youth for Europe w Zamościu (sierpień 2026)** wstaw do `gallery-sources/youth-for-europe-2026/originals/`. Potem uzupełnij listę `photos` w sąsiednim `gallery.json` lub napisz, że zdjęcia są już w folderze, aby przygotować ich kolejność i opisy. Samo wstawienie plików nie publikuje zdjęć. Artykuł ma osobną galerię obok Twin Green; bez zdjęć nie pokazuje pustej sekcji.

Do podglądu po samej zmianie galerii uruchom:

```bash
npm run build:galleries
```

Generator najpierw sprawdza komplet źródeł, stron i znaczników, a dopiero potem aktualizuje pliki. Tworzy dla każdego zdjęcia miniaturę i większy plik WebP w `images/meetings/<identyfikator>/`, usuwa metadane EXIF, osadza dostępny HTML w obu wersjach językowych i synchronizuje lokalny podgląd `sites-preview`.

Przed wysłaniem strony na hosting uruchom:

```bash
npm run package:ftp
```

Na serwer FTP wyślij **zawartość** katalogu `dist/ftp/`. Pakiet zawiera stronę i zoptymalizowane zdjęcia, ale celowo pomija oryginały z `gallery-sources/`, testy, dokumentację i narzędzia deweloperskie.

## SEO i bezpieczna publikacja

Zakres SEO obejmuje 16 istniejących stron, bez tworzenia nowych podstron. Rejestr ich par językowych jest w `seo/pages.json`.

`npm run package:ftp` automatycznie:

1. Przygotowuje favicon z obecnego logo oraz generuje canonical, hreflang PL/EN, dane udostępniania i JSON-LD organizacji/witryny, `robots.txt` i `sitemap.xml`.
2. Przygotowuje cztery rozmiary zdjęcia głównego WebP, zachowując oryginalny JPG.
3. Synchronizuje galerie i istniejący podgląd oraz buduje `dist/ftp/`.

Generator nie zmienia `<title>`, meta description ani widocznej treści. Zatwierdzone poprawki tytułów/opisów wprowadza się w HTML **poza** blokiem `spmpz-seo`, a następnie ponownie uruchamia pakowanie. Nie edytuj ręcznie metadanych wewnątrz generowanego bloku. Weryfikacyjny tag Search Console też umieszczaj poza nim.

Ikona karty powstaje z `images/site/spmpz-logo.png`, bez zmiany samego logo: `favicon.ico` zawiera rozmiary 16/32/48 px, `images/site/favicon-96.png` ma 96 px, a `images/site/apple-touch-icon.png` 180 px. `npm run build:favicons` odtwarza je deterministycznie, zachowując proporcje i przezroczyste dopełnienie do kwadratu. Linki ikon są w generowanym bloku wszystkich 16 stron PL/EN; zasoby trafiają do paczki FTP i istniejącego podglądu. Po publikacji sprawdź także adresy ikon i ponownie otwórz kartę, jeśli przeglądarka nadal pokazuje zapamiętaną ikonę.

Przed nadpisaniem serwerowego `.htaccess` odczytaj jego bieżącą wersję i zachowaj kopię poza publicznym katalogiem. Scal dodatkowe reguły hostingu; nie zastępuj ich w ciemno lokalnym plikiem. Do publikacji używaj `public_html` wskazanego przez panel dla domeny, po potwierdzeniu zgodności katalogu HTTPS.

### Publikacja zmienionych plików (szyfrowany FTP)

Hasła nie ma w repozytorium. Jest w pęku kluczy macOS jako hasło internetowe dla serwera i konta FTP. Adres serwera i nazwa konta są w panelu hostingu; repozytorium jest publiczne, więc nie wpisuj ich tutaj. Hasła nie wypisuj, nie zapisuj w plikach i nie podawaj w argumentach poleceń. Połączenie zawsze z `--ssl-reqd`:

```bash
SERWER='<adres serwera FTP>'
KONTO='<nazwa konta FTP>'
P=$(security find-internet-password -s "$SERWER" -a "$KONTO" -w)
ftps() { printf 'user = "%s:%s"\n' "$KONTO" "$P" | curl -sS -K - --ssl-reqd "$@"; }
R="ftp://$SERWER/<katalog public_html domeny>"

ftps -o .deploy-backups/<data-opis>/index.html "$R/index.html"  # kopia pliku z serwera
ftps -T dist/ftp/index.html "$R/index.html"                     # wysłanie jednego pliku
unset P
```

1. Zbuduj paczkę i uruchom testy.
2. Pobierz z serwera kopię każdego nadpisywanego pliku do `.deploy-backups/` (katalog jest poza Gitem). Jeśli plik na serwerze różni się od ostatnio opublikowanej wersji, nie nadpisuj go bez wyjaśnienia.
3. Wyślij tylko zmienione pliki: najpierw obrazy, potem CSS i JS, na końcu HTML. Bez usuwania i synchronizacji całego katalogu. Po zmianie CSS podbij `?v=` w obu stronach głównych, bo hosting pozwala przechowywać CSS w pamięci przeglądarki przez 7 dni.
4. Sprawdź stronę na żywo po polsku i po angielsku. W razie problemu odeślij kopię.

Uruchom `npm test` i `git diff --check`. Na macOS test integracyjny uruchamia odizolowany Apache i sprawdza przekierowania, kodowanie adresów, kompresję i brak pętli. Na innych platformach bez tych modułów ten test jest pomijany. Hosting używa LiteSpeed, więc testy publicznych adresów po publikacji pozostają obowiązkowe.

Po publikacji uruchom `npm run check:live-seo`. To osobna, tylko odczytowa kontrola produkcji: porównuje 16 HTML i 9 zasobów ze źródłami, sprawdza przekierowania HTTP/www i aliasy, zachowanie znaków zakodowanych w adresach, gzip, MIME oraz rzeczywisty 404. Nie uruchamia się automatycznie w testach offline i nie jest pomiarem pozycji Google ani Core Web Vitals.

## Documentation

- Design: `docs/superpowers/specs/2026-09-03-spmpz-modernization-design.md`
- Implementation plan: `docs/superpowers/plans/2026-09-03-spmpz-modernization.md`
- Full-site flow plan: `docs/superpowers/plans/2026-09-03-spmpz-full-site-flow.md`
- Publishing and benchmark recommendation: `docs/recommendations/publishing-and-benchmarks.md`
- Hosting and email recommendation: `docs/hosting-and-email-recommendation.md`
