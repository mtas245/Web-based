# EduSub v2 – Erneute Teilangebote und nachvollziehbare Versionen

## Ziel und Verhalten

Nach einer Ablehnung (`declined`) oder der Rücknahme eines offenen
Angebots (`cancelled`) kann die Schuladministration für **dieselbe
Teilbewerbung** ein neues Angebot mit einer beliebigen, noch offenen
Teilmenge der ursprünglich beworbenen Lektionen erstellen.

- Angenommene (`accepted`) und aktuell offene (`offered`) Angebote
  dürfen **nicht** überschrieben oder erneut angeboten werden.
- Die aktuelle `GroupOffer`-Zeile behält ihre ID; ihre Angebotsversion
  wird bei jedem neuen Angebot um eins erhöht.
- Der vollständige letzte Zustand jeder abgeschlossenen Version wird
  vor der neuen Angebotserstellung in `GroupOfferHistory` gespeichert:
  Versionsnummer, Entscheid/Status, Bearbeiter, Nachricht, angebotene
  Unit-IDs und Datumsfelder.
- Alte Historieneinträge werden nicht verändert. Sowohl Lehrpersonen als
  auch der zuständige Schuladministrator sehen die früheren Versionen,
  ihre Entscheidungen und die Anzahl der angebotenen Lektionen.
- Nur gültige, zukünftige und noch offene Lektionen aus der ursprünglichen
  Teilbewerbung dürfen angeboten werden. Qualifikations- und
  Überschneidungsprüfungen bei der endgültigen Annahme bleiben aktiv.

## Schutz vor veralteten Antworten

Weil die Angebots-ID bei einer neuen Version gleich bleibt, senden aktuelle
Frontends beim Annehmen und Ablehnen `expected_version` im JSON-Body:

```json
{"expected_version": 2}
```

Wenn die Version zwischenzeitlich geändert wurde, liefert der Server
`409 Conflict`; der Benutzer muss aktualisieren. Für alte Clients
bleiben Antworten ohne Versionsangabe **nur bei Version 1** erlaubt;
ab Version 2 ist die Versionsangabe verpflichtend.

## Datenbankmigration

Die Migration `2026_11_group_offer_history_v1` ergänzt die bestehende
`groupoffer`-Tabelle **additiv** um eine `version`-Spalte mit
Standardwert 1 und erstellt `groupofferhistory` für alte Runden.
Bestehende Angebote, Platzierungen und alte Einzelanfragen bleiben
erhalten. Keine bisherige Angebots-ID wird neu zugeteilt.

**Vor dem ersten Backendstart nach dem Pull**: Backend stoppen und
SQLite-Datei mit dem bereits verwendeten Backup-Ablauf sichern.
Der Migrationsschritt läuft beim FastAPI-Start und ist wiederholbar.

## Grenzen

- Eine Rücknahme oder Ablehnung kann jetzt zu einem neuen Teilangebot
  führen, aber die ursprüngliche Teilbewerbung wird nicht erweitert.
- Ein angenommenes Angebot kann weiterhin **nicht storniert** werden.
  Dafür entwickeln wir einen eigenen begründeten, revisionssicheren
  Prozess mit separatem Status und bestätigten Zuteilungen.
- Die Historie erfasst abgeschlossene vorherige Angebotsversionen und
  den aktuellen Angebotszustand, nicht jede einzelne Seitenansicht.
- Bereits bestehende Zusagen dürfen durch neue Angebote nicht verändert
  werden.

## Tests und Browserverifikation

```powershell
cd C:\Users\Kirta\Web-based
git pull --ff-only origin feature/edusub-v2-security-foundation
cd backend
.\.venv\Scripts\python.exe -m pytest -q
cd ..\frontend
npm test
npm run build
```

Browser: Eine Schuladministration bietet eine Lektion an. Die Lehrperson
lehnt ab. Die Schuladministration erstellt für dieselbe Bewerbung ein
erneutes Angebot einer anderen ursprünglich ausgewählten Lektion.
Nach Aktualisierung sieht die Lehrperson Version 2 und die frühere
Ablehnung in der Historie. Die Lehrperson kann Version 2 annehmen.
Bei bereits angenommener Version darf kein erneutes Angebot möglich sein.
