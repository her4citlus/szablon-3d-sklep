# Licencje obcego kodu

Kod tego szablonu jest na licencji AGPL-3.0 (plik [LICENSE](LICENSE)). Poniżej części, które
pochodzą z innych projektów, i ich licencje.

## Szablon ecommerce Payload CMS (MIT)

Projekt wyrósł z oficjalnego szablonu `ecommerce` Payload CMS. Część plików wywodzi się z tego
szablonu i została potem przerobiona. Szablon jest udostępniony na licencji MIT:

```text
MIT License

Copyright (c) 2018-2025 Payload CMS, Inc. <info@payloadcms.com>

Permission is hereby granted, free of charge, to any person obtaining
a copy of this software and associated documentation files (the
'Software'), to deal in the Software without restriction, including
without limitation the rights to use, copy, modify, merge, publish,
distribute, sublicense, and/or sell copies of the Software, and to
permit persons to whom the Software is furnished to do so, subject to
the following conditions:

The above copyright notice and this permission notice shall be
included in all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED 'AS IS', WITHOUT WARRANTY OF ANY KIND,
EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF
MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT.
IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY
CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT,
TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE
SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
```

## Dekodery modeli 3D (`public/dekodery/`)

Dekodery Draco i Basis Universal (Apache 2.0) oraz pliki z pakietu three (MIT) są skopiowane bez
zmian. Skąd pochodzą i na jakich licencjach są, opisuje
[public/dekodery/LICENCJE.txt](public/dekodery/LICENCJE.txt). Pełne teksty licencji leżą obok,
w tym samym katalogu.

## Biblioteki instalowane przez pnpm

Biblioteki z `package.json` (Payload, Next.js, React i inne) nie są częścią tego repozytorium.
pnpm instaluje je do `node_modules`, a każda ma własną licencję w swoim pakiecie.
