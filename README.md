# Manifest

Eine Web-App fürs iPhone, die dich mit einem täglichen Ritual auf ein selbst gewähltes Ziel ausrichtet – nach den Methoden des Law of Attraction, ergänzt um einen konkreten Schritt pro Tag.

## Was die App kann

- **Ziel setzen** – Ziel, Affirmation in der Gegenwartsform, Zielgefühl und optionales Zieldatum.
- **Morgenritual** (ca. 4 Min.) – drei Atemzüge, Affirmation dreimal sprechen, geführte Visualisierung (68 Sek., 3 oder 5 Min., auf Wunsch vorgelesen), drei Dinge, für die du dankbar bist, und ein kleiner Schritt für heute.
- **Abendritual** (ca. 2 Min.) – Schritt abhaken, Zeichen des Tages notieren, Nähe zum Ziel einschätzen.
- **Vision Board** – eigene Bilder, die auch während der Visualisierung eingeblendet werden.
- **Journal** – alle Einträge, Serie und erledigte Schritte.
- **Erinnerungen** – als täglicher Kalendertermin (`.ics`), weil Web-Apps auf dem iPhone ohne Server keine Mitteilungen senden können.
- **Offline & privat** – alle Daten bleiben auf dem Gerät; Sicherung und Wiederherstellung als Datei.

## Auf dem iPhone installieren

1. Die App muss unter einer `https://`-Adresse erreichbar sein (siehe unten).
2. Adresse in **Safari** öffnen.
3. Teilen-Symbol → **Zum Home-Bildschirm**.

Danach startet sie wie eine normale App im Vollbild und funktioniert auch ohne Internet.

## Veröffentlichen

Die App besteht nur aus statischen Dateien, es gibt keinen Build-Schritt. Jeder statische Hoster funktioniert:

- **GitHub Pages**: Settings → Pages → „Deploy from a branch“ → Branch auswählen, Ordner `/ (root)`. Bei privaten Repositories ist dafür ein bezahlter GitHub-Tarif nötig.
- **Netlify, Cloudflare Pages oder Vercel**: Repository verbinden, kein Build-Befehl, Ausgabeordner ist das Hauptverzeichnis. Kostenlos, auch bei privatem Repository.

## Lokal ausprobieren

```sh
python3 -m http.server 8000
```

Dann `http://localhost:8000` öffnen.

## Aufbau

| Datei | Inhalt |
| --- | --- |
| `index.html` | Grundgerüst und iOS-Meta-Angaben |
| `app.js` | Zustand, Ansichten und geführte Abläufe |
| `styles.css` | Gestaltung |
| `sw.js` | Offline-Cache (bei Änderungen `CACHE` hochzählen) |
| `manifest.webmanifest`, `icons/` | App-Name und Symbole |

![Vorschau](docs/vorschau.png)
