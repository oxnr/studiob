# Studio B

Redesign der bestehenden Website **studiob.bar** auf Basis von `oxnr/studiob`.

## Status

Produktive Version für GitHub Pages (`main`, Repository-Root, Domain `studiob.bar`).
Der Direktversand nutzt Formward Free. Am 2. Dezember 2026 wurde eine gekennzeichnete Testanfrage im Studio-B-Posteingang nachgewiesen. Die neue Betreiberfunktion für Gmail und Kalender benötigt eine einmalige Freigabe und Aktivierung im Studio-B-Konto.

- Eigene Studio-B-Fotos, das originale Vektorlogo aus der gelieferten `STUDIO B.pdf` und warme dunkle Farbwelt. Die am 20.10.2026 gelieferten Fotos ergänzen Hero, Açaí-Bereich und eine aufklappbare Galerie.
- Ergänzt: Tag-/Abendbereiche, Kontakt, Telefon, Formular und mobile Reservierungsnavigation.
- Deutsch, Englisch und Türkisch; keine externen Fonts oder Analytics.
- Eigene Speise- und Getränkekarte unter `speisekarte.html`: 126 Positionen mit Preisen in 22 Kategorien. Die Bedienung ist dreisprachig; Namen, Beschreibungen und Kennzeichnungen bleiben originalsprachlich Deutsch.
- Versandadapter und Prüfungen in `formsubmit-service.js` und `tests/formsubmit.test.mjs`.
- Neue QR-Dateien in `print/`; Ziel ist der Abschnitt `#reservieren` auf studiob.bar.
- `arch.html`, `split.html` und das dafür verwendete `styles.css` sind unverändert.

## Lokal

Node.js 20+ und Python 3:

```sh
npm test
npm run preview
```

Vorschau: http://127.0.0.1:8767

```sh
npm run build
```

Das erzeugt `dist/` mit ausschließlich auszuliefernden Dateien. Der private Sites-Auftritt verwendet diese Ausgabe; die Projektkennung in `.openai/hosting.json` bleibt erhalten.

## E-Mail-Ablauf

Für Formward Free im Betreiberkonto ein Formular anlegen und als einzigen Empfänger für sofortige Benachrichtigungen studio.b.bln@gmail.com verifizieren. Als erlaubten Ursprung `https://studiob.bar` setzen. Das Formular schickt keine Kopie an Gäste. Für einen Test können ausschließlich synthetische Anfragedaten manuell an die vereinbarte Testadresse weitergeleitet werden. Für reguläre Anfragen keine dauerhafte Testadresse im Anbieter hinterlegen.

Die öffentliche URL `https://forms.formward.eu/f/<formId>` in `site-config.js` erst nach einem gekennzeichneten Test bis zum Betreiberpostfach eintragen. Im Postfach Empfänger, Gastdaten und die Gastadresse im Feld „An“ einer direkten Antwort prüfen. Ohne Versandanschluss zeigt die Website die E-Mail-Adresse und Telefonnummer des Betriebs. Der Browser akzeptiert die Anbieterquittung nur bei HTTP 200, `ok: true` und einer gespeicherten Submission-ID. Die Quittung bestätigt die Aufnahme durch den Anbieter. Für einen Zustellnachweis den Posteingang prüfen. [Formward-Dokumentation](https://formward.eu/docs/ingest)

Der kostenlose Tarif umfasst 50 Einreichungen pro Monat und eine reguläre Speicherdauer von 30 Tagen. Oberhalb des Kontingents kann der Dienst weitere Anfragen zunächst im Ordner „Over limit“ aufnehmen und trotzdem Erfolg melden. Diese Anfragen bleiben unverarbeitet, auch der Versand der Benachrichtigung kann ausbleiben. Bei vollem Ordner meldet der Dienst HTTP 402. Auslastung und Ordner im Betreiberkonto prüfen, bevor das Kontingent erschöpft ist. [Tarifumfang](https://formward.eu/plans) · [Verhalten bei Überschreitung](https://formward.eu/docs/ingest)

Der bisherige Apps-Script-Adapter und `server/studiob-apps-script.gs` bleiben im Code für bestehende Installationen verfügbar. Vor einem Wechsel zurück die Datenschutzhinweise und die Versandkonfiguration auf die tatsächliche Verarbeitung anpassen.

Außerhalb von `https://studiob.bar` läuft das Formular als klar gekennzeichnete Vorschau ohne Versand. Ohne JavaScript sind die Kontaktdaten für eine Reservierungsanfrage sichtbar. Der zuvor vorbereitete Worker (`server/` und `reservation-service.js`) bleibt als ungenutzte Alternative erhalten; er ist nicht bereitgestellt und wird nicht von `app.js` geladen.

Die Gestaltung verwendet ausschließlich vorhandene und vom Nutzer gelieferte Studio-B-Aufnahmen. Die eigenen Informationsseiten sind verlinkt; das Formular verlinkt direkt auf die Datenschutzhinweise zur Reservierung.

## Reservierungen im Studio-B-Konto bearbeiten

Neue Websiteanfragen enthalten die Gastadresse als Reply-To und den Wunschtermin in Berliner Zeit. In der Gmail-App auf dem iPhone die Originalnachricht öffnen und auf „Antworten“ tippen. Vor dem Senden die Gastadresse im Feld „An“ prüfen. Das funktioniert auch bei inaktiver Kalenderautomatik. In älteren Benachrichtigungen ebenfalls direkt in Gmail antworten. Falls ein älterer Link die Antwortseite öffnet, dort den Text kopieren und in die Antwort auf die Originalnachricht einfügen.

Nach Aktivierung der Betreiberautomatik gilt für neu eingehende Websiteanfragen:

1. Die Anfrage im Studio-B-Postfach öffnen. Im selben Gespräch erscheint beim nächsten Prüflauf (etwa alle fünf Minuten) ein bearbeitbarer Zusageentwurf in der Sprache des Gastes. In Gmail auf den Entwurf tippen, Verfügbarkeit und Empfänger prüfen.
2. Für den angefragten Termin die vorbereitete Zusage unverändert senden. Alternativ direkt auf die Originalnachricht an den Gast mit dem alleinstehenden Wort `BESTÄTIGT` oder `OK` antworten. Der Gast bekommt diesen Wortlaut so zugeschickt. Für eine Absage, einen Alternativtermin oder eine Rückfrage den Entwurf durch die eigene Nachricht ersetzen. Solche Nachrichten legen keinen Termin an. Einen später individuell vereinbarten Ersatztermin mit dessen tatsächlicher Uhrzeit von Hand in den Kalender eintragen.
3. Nach einer erkannten, versandten Zusage erscheint die Reservierung beim nächsten Prüflauf im privaten Google-Kalender „Studio B · Reservierungen“. Die Dauer von 90 Minuten dient der internen Planung. Die Gastadresse steht im Termineintrag und erhält keine Kalendereinladung. Gastdaten gehören weder in eine öffentliche Kalenderfreigabe noch in einen Link.
4. In der Google-Kalender-App das Studio-B-Konto auswählen und „Studio B · Reservierungen“ einblenden. Die Tages- oder Terminansicht zeigt die bestätigten Besuche. Offene Anfragen bleiben in Gmail. Am Computer führt `/termine.html` zu Google Kalender.

Vor Freigabe für den Betrieb mit einer ausdrücklich als Test markierten Anfrage an die vereinbarte Testadresse prüfen: Empfang bei Studio B, richtiger Gast im nativen Gmail-Entwurf, Eingang der versandten Zusage beim Gast und genau ein privater Termin zum vereinbarten Zeitpunkt. Auch prüfen, dass ein unversandter Entwurf und eine Rückfrage keinen Kalendereintrag auslösen. Ein Formularbeleg allein bestätigt die Aufnahme durch Formward.

## Impressum und Datenschutz

`impressum.html` und `datenschutz.html` liegen auf der eigenen Domain; Startseite, Formular und Speisekarte verlinken sie direkt. Die Seiten sind derzeit deutsch. Der Nutzer hat am 21.10.2026 „Studio B“ ausdrücklich als Platzhalter für den noch nicht bestätigten rechtlichen Betreiber erlaubt. Die alte Website lieferte bei der erneuten Prüfung HTTP 503. Aus dem Google-Ads-Zahlungsprofil wird keine Betreiberidentität abgeleitet.

Offen bleiben vollständiger rechtlicher Betreibername und gegebenenfalls Rechtsform, Vertretung, Register-/Identifikationsangaben sowie zuständige Aufsichtsbehörde. Die Datenschutzhinweise beschreiben den Ablauf bei aktiviertem Formward-Formular sowie die Bearbeitung über Gmail und Google Kalender. Die Löschfristen im Betreiberpostfach und Kalender und die vertraglichen Datenschutz-/Übermittlungsgrundlagen der Anbieter müssen mit dem Betreiber geklärt werden. Beide Seiten kennzeichnen ihre noch fehlenden Angaben; sie sind keine Zusage rechtlicher Vollständigkeit.

## Veröffentlichung und Rücknahme

GitHub Pages veröffentlicht `main` aus dem Repository-Root, nicht `dist/`. `CNAME` muss `studiob.bar` enthalten. Vor Push Tests und Build ausführen, danach Pages-Buildstatus sowie Live-Domain, Sprachwechsel und natives Formular prüfen. Kein Force-Push. Eine Rücknahme erfolgt durch einen neuen Revert-Commit auf `main`; die Version vor dem Redesign war `fdcfda08f17b22f87d5aaadea0fbd6962cab5717`.

Bei Änderungen an Scripts, Konfiguration oder CSS die Versionsparameter in `index.html` und den Modul-Imports in `app.js` gemeinsam erhöhen. Damit laden wiederkehrende Besucher keine Kombination aus neuem HTML und alten Formular-Scripts aus dem Browser-/CDN-Cache.

Die ursprüngliche Anweisung, studiob.bar nicht zu verwenden, wurde am 20. Oktober für diesen Websiteauftrag durch „Nutze unsere Seite studiob.bar als Basis“ ersetzt. Google Ads und Maps wurden dabei nicht geändert.

## Bilder und Inhalte

`assets/street.jpg`, `bar.jpg`, `wall.jpg`, `door.jpg` stammen unverändert aus dem bestehenden Repository. `assets/acai.jpeg` ist das zuvor vom Nutzer freigegebene Studio-B-Foto aus der lokalen September-Vorschau. Die Lieferung vom 20.10.2026 enthält 19 unterschiedliche Motive und fünf zusätzliche Kopien mit identischen Bildpixeln. `assets/food/` enthält responsive WebP-Versionen ohne Kamerametadaten, zusätzlich ein JPEG für Linkvorschauen. Originaldateien bleiben außerhalb des öffentlichen Repositorys erhalten. Quelle, Abmessungen und Dateigrößen stehen in `docs/photo-assets-2026-10-20.json`. Die später gelieferte Speisekarte bestätigt „The Schnitzel“ als Hähnchenschnitzel mit Nudeln in Käsesahnesauce; die zunächst neutrale Bildunterschrift wurde entsprechend aktualisiert. Sechs Galeriebilder erscheinen direkt, elf weitere in einem auch ohne JavaScript bedienbaren Aufklappbereich.

Frühstück 09–16 Uhr, Lunch 11–20 Uhr, 16 Außenplätze und Zahlarten stammen aus Betreiberangaben im Chat. Telefonnummer: 030 67392575. Es werden keine wechselnden Angebote, Preise, Gästezahlen oder Testimonials erfunden.

Schriften der bestehenden Seite sind nun lokal eingebunden. Lizenzen liegen unter `assets/fonts/`. Papillon dient als Gestaltungsreferenz für großflächige Bildführung und klare Reservierung; kein fremdes Bildmaterial und keine übernommenen Texte.

## Speise- und Getränkekarte

Die am 20.10.2026 bereitgestellten PDFs `MENU.pdf` und `ALKOL MENU.pdf` sind die Quelle. Beide enthalten ausschließlich Bildseiten. Die Inhalte wurden manuell übertragen und in einem zweiten, unabhängigen Durchgang vollständig mit allen vier Seiten abgeglichen.

- `data/menu-food-source.json`: 64 Positionen, einschließlich Kaffee, alkoholfreier Getränke und Dessert.
- `data/menu-drinks-source.json`: 62 Positionen, einschließlich vier Bar-Snacks.
- Die Website ordnet 39 Einträge Speisen und 87 Einträge Getränken zu. Frühstück/Lunch/Bar-Snacks bleiben in getrennten Kategorien; keine zusätzlichen Verfügbarkeitszeiten oder Füllmengen erfunden.
- `scripts/menu-page.html` ist die Seitenvorlage; `scripts/render-menu.mjs` erzeugt daraus `speisekarte.html` mit statischem HTML. Native Aufklappbereiche funktionieren auch ohne JavaScript. Ohne JavaScript erscheinen beide Karten untereinander; mit JavaScript wechseln die Navigationslinks zwischen Speisen und Getränken.
- `menu.js` übernimmt den Karten- und Sprachwechsel; `menu.css` die Darstellung. Originaltexte sind mit `lang="de"` gekennzeichnet.
- `assets/menus/` enthält beide PDFs als zusätzliche Downloads. Dokumentmetadaten wurden entfernt; die vier gerenderten Seiten sind pixelgleich mit den gelieferten Originalen. Die PDFs laden erst beim Öffnen oder Herunterladen.

Nach einer Kartenänderung die Quelldaten aktualisieren und `npm run render:menu` oder `npm run build` ausführen. Das erzeugte `speisekarte.html` mitcommitten, da GitHub Pages direkt aus dem Repository-Root veröffentlicht. Build bricht bei fehlenden Preisen oder doppelten Kategorien ab. Versionsparameter in Startseite, Karten-Vorlage und JS-Modulen konsistent erhöhen.

**Offene inhaltliche Prüfung durch das Team:** Die gelieferten Allergencodes sind widersprüchlich bzw. möglicherweise unvollständig, z. B. Eier bei „Vegan Lover“ und kein Milchcode bei „Classic“ trotz Frischkäse. Die Quellenkennzeichnungen werden unverändert übernommen, mit einem stets sichtbaren Hinweis vor der Allergenlegende. Fehlende Kennzeichnungen werden ausdrücklich nicht als Allergenfreiheit dargestellt. Keine Codes aus Zutaten abgeleitet. Bitte verbindlich vom Betreiber korrigieren lassen und anschließend beide Originalkarten und die JSON-Quelldaten aktualisieren. Weitere Quellenhinweise stehen in den jeweiligen JSON-Dateien unter `notes`.

## Logo

`assets/brand/` enthält die unveränderten schwarzen Vektorpfade aus der am 20.10.2026 gelieferten `STUDIO B.pdf`, ohne den leeren Seitenrand. `logo-mark.svg` zeigt Studio B mit Kreis im Kopf beider Seiten; `logo-full.svg` ergänzt die beiden Begleitzeilen im Abschluss der Startseite und wird dort per CSS weiß dargestellt. `favicon.svg` verwendet die vollständigen, separat vorhandenen B- und Kreispfade. Keine eingebetteten Schriften, Rasterbilder oder externen Verweise. Herkunft, Zuschnitt und Prüfsummen: `docs/logo-assets-2026-10-20.json`. Die Original-PDF bleibt außerhalb des öffentlichen Repositorys erhalten.
