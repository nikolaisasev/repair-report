# RepairReport — Prototyp

*[Русская версия](./README.ru.md)*

Web-Prototyp, mit dem ein Elektrofachmarkt einen Reparaturauftrag aufnimmt und
an den Hersteller übergibt. Ziel ist es, die Logik des Formulars und der
Prüfungen zu erproben.

**Es werden keine echten Daten verarbeitet.** Jede Seite trägt den Hinweis
„Prototyp – bitte keine echten Daten eingeben“ und `<meta name="robots" content="noindex">`.
Alle Beispiele sind erfunden und verwenden die Domain `.example`.

Die Oberfläche ist durchgehend deutsch (Anrede „Sie“), Quelltext und Kommentare
sind englisch.

## Starten

Über `file://` laden die ES-Module nicht, es braucht einen lokalen Server:

```bash
python3 -m http.server
```

Danach `http://localhost:8000/index.html` öffnen.

Tests (Node 18 oder neuer, ohne Abhängigkeiten):

```bash
npm test
```

Einen Serverfehler simulieren — Parameter an die Adresse des Formulars hängen:

```
http://localhost:8000/index.html?simulateError=1
```

## Aufbau

```
index.html            Formular für den Reparaturauftrag
eingang.html          „Hersteller-Eingang“: eingegangene Aufträge
css/style.css         Material-3-Stile
js/validation.js      sämtliche Prüfregeln, reine Funktionen ohne DOM
js/api.js             simuliertes API, einzige Stelle zum Senden und Lesen
js/storage.js         localStorage und IndexedDB
js/i18n.js            Laden der Texte
js/form.js            Logik des Formulars
js/eingang.js         Logik der Herstellerseite
js/profile.js         Marktprofil samt Liste der Ansprechpartner
js/fields.js          Feldregister, Fehleranzeige, Fokus
js/attachments.js     Modell der ausgewählten Dateien (ohne DOM)
js/dom.js             gemeinsame Helfer für DOM und Formatierung
js/summary.js         Zusammenfassung und gemeinsame Auftragsblöcke
locales/de.json       alle Texte der Oberfläche
locales/en.json       dieselben Schlüssel, leere Vorlage für später
tests/validation.test.js  Tests der Prüfregeln
tests/locales.test.js     prüft, dass de und en dieselben Schlüssel haben
.nojekyll             damit GitHub Pages die Dateien unverändert ausliefert
```

Texte der Oberfläche und Fehlermeldungen stehen ausschließlich in
`locales/de.json`. Eine einzige Ausnahme: ein Satz in `index.html` und
`eingang.html` für den Fall, dass `de.json` selbst nicht geladen werden kann;
er ist im Quelltext als solcher gekennzeichnet. Eine Sprachumschaltung wird
noch nicht angeboten.

## Gestaltung

Die Oberfläche folgt **Material 3 (Material You)**, helles Schema, blauer
Akzent. Alles ist von Hand geschrieben: keine Material Web Components, keine
Icon-Fonts, kein Roboto von Google Fonts — externe Ressourcen sind
ausgeschlossen. Die Schrift kommt vom System (`system-ui`), unter Android und
ChromeOS ist das Roboto.

Umgesetzt sind Farbrollen, Formen- und Typo-Skala, Elevation und State Layers,
umrandete Textfelder mit wanderndem Label, eigene Auswahlsteuerelemente und
Chips. Die Farbrollen stehen als CSS-Variablen am Anfang von `css/style.css`;
für einen anderen Akzent genügt es, die Werte `--md-primary*` zu ersetzen. Für
IW und OOW gibt es zwei zusätzliche Rollenpaare (`--md-success*`, `--md-warning*`).

Ein Fehler wird nicht allein über die Farbe angezeigt: die Umrandung wird 2 px
stark, das Label wechselt die Farbe, und unter dem Feld erscheint der Text mit
einem gezeichneten Ausrufezeichen im Kreis.

Ein Kompromiss: der Browser beschriftet die Schaltfläche des Dateidialogs in
seiner eigenen Sprache. Deshalb liegt das native `input[type="file"]`
unsichtbar über der ganzen Fläche, und die sichtbare Beschriftung kommt aus
`de.json`. Fokus, Label-Zuordnung und Tastaturreihenfolge bleiben beim echten
Feld.

## Funktionsweise

### Marktprofil

Beim ersten Start füllt der Markt einmalig das `Marktprofil` aus. Es liegt im
`localStorage` (`rr.profile.v1`) und wird jedem Auftrag als `submittedBy`
beigefügt. Ohne vollständiges Profil ist das Formular nicht zugänglich.

Danach ist das Profil eingeklappt: im Kopf der Seite steht nur noch der
Marktname neben dem Produktnamen. Die Schaltfläche „Marktprofil“ öffnet es
wieder.

### Ansprechpartner

Ein Markt ist nicht an eine Person gebunden. Das Profil führt eine **Liste von
Ansprechpartnern**; im Marktprofil lässt sich jede Person über das `×` daneben
wieder entfernen.

Im Formular ist „Wer legt den Auftrag an?“ ein **beschreibbares Feld** mit
Vorschlagsliste: ein bekannter Name wird beim Tippen erkannt, ein unbekannter
vollständiger Name wird mit der **Eingabetaste** übernommen und sofort im Profil
gespeichert. Ein einzelner Vorname genügt nicht — es braucht Vor- und Nachnamen.

Hat der Markt genau eine Person, ist sie vorausgewählt. Bei mehreren Personen
bleibt das Feld leer, und ohne Auswahl lässt sich kein Auftrag speichern: der
Absender wird nie geraten. Die gewählte Person steht im Auftrag als
`submittedBy.firstName` und `submittedBy.lastName`.

Profile aus einer früheren Fassung mit genau einer Person werden beim Laden
übernommen.

### Prüfungen

Alle Regeln liegen in `js/validation.js` und kennen weder DOM noch Texte: die
Funktionen geben Fehlercodes zurück (`serialNumberInvalid`), den Text liefert
der Schlüssel `errors.<Code>` aus `de.json`.

Formular und simuliertes API rufen dieselben Funktionen auf:
`normalizeDraft()` bringt die Eingaben in das Auftragsformat, `validateDraft()`
prüft sie. Der Server vertraut dem Formular also nicht und kommt eigenständig
zum selben Ergebnis.

`normalizeDraft()` entfernt zugleich, was nicht in den Auftrag gehört:

- bei „Beim Shop“ treten die Profildaten an die Stelle der Kundendaten;
- bei `Gerätetyp = TV` entfällt der `errorCode`;
- bei endgültigem Status IW entfällt die Zustimmung zur kostenpflichtigen Reparatur.

### Garantie

Der Status entsteht in zwei Schritten und ist nicht von Hand änderbar:

1. Nach `Kaufdatum`: bis einschließlich „Kauf + 2 Jahre“ gilt `IW`, ab dem
   folgenden Tag `OOW`. Ein Kauf am 29. Februar endet am 28. Februar. Gerechnet
   wird mit Kalenderdaten in Ortszeit; das heutige Datum wird als Parameter
   übergeben und ist dadurch testbar.
2. Ist `Schaden durch äußere Einwirkung` gesetzt, lautet der Status immer
   `OOW`, auch wenn das Datum noch `IW` ergäbe. Im Auftrag stehen beide Werte:
   `status` und `statusByDate`.

Solange weder ein Kaufdatum vorliegt noch eine äußere Einwirkung gesetzt ist,
gilt der Status als unbestimmt: die Zustimmung wird weder abgefragt noch
geprüft, und der Kaufbeleg ist nicht verpflichtend.

### Dateien

| Feld | Pflicht | Zulässig |
|---|---|---|
| Kaufbeleg | bei IW | 1 PDF oder 1 Bild |
| Fotos vom Problem | immer | 1 bis 5 Dateien, PDF und Bilder gemischt |
| Foto vom Typenschild | nie | 1 Bild |

PDF, JPG und PNG, bis 10 MB je Datei; leere Dateien werden abgewiesen.

### Telefon

Die Nummer wird auf die Form `+49…` gebracht (`normalizePhone`) und so
gespeichert — das verlangen die Prüfausdrücke. Angezeigt wird sie überall in
der gewohnten Schreibweise mit Null: `+4915112345678` wird zu `0151 12345678`
(`formatPhoneNational`). Was im Feld steht, wird nicht überschrieben.

Eine Festnetznummer des Kunden ist nur zulässig, wenn „Test-E-Mail geliefert“
gesetzt ist. Für den Markt gilt diese Einschränkung nicht.

### Ablage

| Was | Wo | Schlüssel |
|---|---|---|
| Marktprofil | localStorage | `rr.profile.v1` |
| Aufträge | localStorage | `rr.reports.v1` |
| Tageszähler der Nummern | localStorage | `rr.counter.v1` |
| Dateien | IndexedDB | Datenbank `repair-report`, Speicher `attachments` |

Die Auftragsnummer lautet `RR-JJJJMMTT-NNNN`, der Zähler beginnt täglich neu.
„Alle Testdaten löschen“ auf der Herstellerseite entfernt Aufträge und Dateien;
das Marktprofil bleibt erhalten.

Die Daten sind nur in dem Browser sichtbar, in dem der Auftrag angelegt wurde.

## Ein echtes API anbinden

Der gesamte Austausch läuft über `js/api.js`; Formular und Herstellerseite
wissen nichts von der Ablage. Für einen echten Server genügt es, die Rümpfe der
Funktionen durch `fetch()` zu ersetzen und die Antwortform beizubehalten:

| Funktion | Künftige Anfrage | Antwort |
|---|---|---|
| `submitReport(draft, files)` | `POST /reports` (multipart: JSON und Dateien) | `{ status: 201, reportId, report }`, `{ status: 422, errors }`, `{ status: 500, error }` |
| `listReports()` | `GET /reports` | `{ status: 200, reports }` |
| `getReport(id)` | `GET /reports/:id` | `{ status: 200, report }` oder `{ status: 404 }` |
| `checkDuplicate(serial)` | `GET /reports?serial=…` | `{ status: 200, duplicate }` |
| `getAttachmentBlob(id)` | `GET /attachments/:id` | `{ status: 200, record }` |
| `clearAllReports()` | `DELETE /reports` | `{ status: 204 }` |

Die Metadaten der Anhänge (`name`, `mimeType`, `size`) ermittelt `api.js` selbst
aus den übergebenen Dateien — ein echter Server täte dasselbe und verließe sich
nicht auf das Formular. `js/storage.js` wird danach nur noch für das Marktprofil
gebraucht.

## Auftragsformat

Entspricht der Vorgabe. Ein Feld kommt hinzu: `duplicateOf` —
`{ reportId, createdAt }` eines früheren Auftrags mit derselben Seriennummer aus
den letzten 14 Tagen, sonst `null`. Zusammen damit steht
`POSSIBLE_DUPLICATE_SERIAL` in `notices`, damit der Hersteller die Doppelung
prüfen kann. In `notices` können außerdem `TEST_EMAIL_NOT_VERIFIED` und
`OOW_EXTERNAL_DAMAGE` stehen.

## Veröffentlichung über GitHub Pages

Die Seite ist auf den Unterordner `/repair-report/` ausgelegt: alle Pfade sind
relativ, externe Ressourcen gibt es nicht. `.nojekyll` schaltet die
Jekyll-Verarbeitung ab.

1. Ein öffentliches Repository `repair-report` anlegen.
2. Den Inhalt des Ordners in den Zweig `main` pushen.
3. Settings → Pages → Source: `Deploy from a branch`, Zweig `main`, Ordner `/ (root)`.
4. `https://<Konto>.github.io/repair-report/` öffnen.

Vor dem ersten Push prüfen: im Repository liegen keine echten Daten, keine
Schlüssel und keine persönlichen Dateien.
