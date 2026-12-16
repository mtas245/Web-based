# EduSub v2 — kontrollierte Stornierung bestätigter Einsätze

Diese Funktion ist **getrennt** von der Rücknahme offener Angebote.

## Geschäftsregeln

- Nur die Schuladministration der betreffenden Schule darf stornieren.
- Nur bestätigte Angebote (`accepted`) mit ausschliesslich **zukünftigen** Lektionen können storniert werden.
- Der Vorgang storniert **alle** im angenommenen Angebot enthaltenen Lektionen; einzelne Lektionen werden nicht getrennt storniert.
- Eine Begründung mit 10–1000 Zeichen ist verpflichtend.
- In einer Datenbanktransaktion werden bestehende Platzierungen aufgehoben, Lektionen wieder geöffnet (bei noch offener Gruppe) und ein unveränderlicher Audit-Datensatz gespeichert.
- Das Angebot erhält `assignment_cancelled`, wird nicht erneut akzeptiert und kann nicht durch die bestehende Angebotsversionsfunktion ersetzt werden.
- Historische Angebotsversionen bleiben erhalten; Lehrperson und Schule sehen den Stornierungsgrund.
- Die Einträge im Audit enthalten Angebot-ID, Schuladministrator, Lehrperson, alle betroffenen Lektionen, Grund und Zeitstempel. Keine unkommentierte Löschung der Historie.

## API

`POST /api/v1/assignment-groups/offers/{offer_id}/cancel-accepted`

Request: `{"reason":"Stornierung wegen geänderter Unterrichtsplanung"}`

Erfolg: 200 mit aktualisiertem `GroupOfferRead` inkl. `assignment_cancellation`.

Fehler: 401 ohne Login, 403 falsche Rolle, 404 schulfremd/nicht vorhanden, 409 falscher Zustand/vergangene Lektionen/Konflikt, 422 ungültiger Grund.

## Migration

`2026_12_accepted_assignment_cancellation_v1` erstellt additiv `acceptedassignmentcancellation`. Sie läuft beim Backend-Start; bereits bestehende bestätigte Einsätze bleiben unverändert.

## Lokale Verifikation

**Backend vor dem Pull stoppen und `backend/edusub.db` sichern.**

```powershell
cd C:\Users\Kirta\Web-based
git pull --ff-only origin feature/edusub-v2-security-foundation
cd backend
.\.venv\Scripts\python.exe -m pytest -q
cd ..\frontend
npm test
npm run build
```

Browsertest ausschliesslich mit einer Testgruppe und einer zukünftigen angenommenen Lektion: Als Schuladmin stornieren, Begründung eingeben, Gruppe aktualisieren. Lektion muss wieder offen sein. Als Lehrperson aktualisieren; Stornierung und Grund müssen sichtbar sein. Zweite Stornierung muss zurückgewiesen werden.

**Vor Abgabe**: Dies ist keine automatische Benachrichtigung via E-Mail; die Lehrperson sieht die Änderung nach dem Aktualisieren im Portal. Der Frontend-Button wird auch bei bereits vergangenen Einsätzen gerendert, aber das Backend weist deren Stornierung mit 409 ab.
