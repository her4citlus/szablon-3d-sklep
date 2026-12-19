/** Klucz w localStorage, pod którym przeglądarka pamięta motyw wybrany przez klienta. */
export const KLUCZ_MOTYWU = 'motyw'

/**
 * Skrypt do <head>: przed pierwszym malowaniem przywraca motyw wybrany przez klienta.
 * Gdy klient niczego nie wybrał, zostaje motyw domyślny sklepu wpisany przez serwer w data-motyw.
 * Tekst jest stały (bez danych z bazy), więc można go wstawić do strony bez kodowania.
 */
export const SKRYPT_MOTYWU = `(function(){try{var m=localStorage.getItem('${KLUCZ_MOTYWU}');if(m==='jasny'||m==='nocny'){document.documentElement.setAttribute('data-motyw',m)}}catch(e){}})()`
