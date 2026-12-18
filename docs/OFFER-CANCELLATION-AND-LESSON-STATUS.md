# EduSub v2 — Lektionenstatus und Zurückziehen offener Angebote

## Verbesserte Schulansicht

Die Unterrichtsgruppen zeigen jetzt pro Lektion den Status **Offen**, **Besetzt** oder **Geschlossen** und eine Zusammenfassung wie **1 von 3 Lektionen besetzt · 2 offen**. Mit **Gruppen aktualisieren** lädt die Schuladministration Gruppen, Lektionen und Teilbewerbungen neu, etwa nachdem eine Lehrperson ein Angebot angenommen hat.

Im Angebotsbereich werden auch die konkret angebotenen Lektionen angezeigt. **Offenes Angebot zurückziehen** erscheint nur bei Angeboten mit Status `offered`.

## Zustandswechsel und Sicherheit

`POST /api/v1/assignment-groups/offers/{offer_id}/cancel`

- Nur Administratoren der Schule, zu der die Unterrichtsgruppe gehört, dürfen das Angebot zurückziehen.
- Nur `offered -> cancelled` ist gestattet. `accepted`, `declined` und `cancelled` sind kein gültiger Ausgangszustand.
- Die Änderung wird unter SQLite-Schreibsperre und mit einem erneuten Statuscheck durchgeführt; parallele Annahmen dürfen keine bereits bestätigte Besetzung annullieren.
- Keine bestätigten `TeachingUnitPlacement`-Einträge werden gelöscht oder verändert.
- Der Angebotsstatus ist in der Lehrpersonenansicht nach Aktualisierung als `Nicht mehr verfügbar` sichtbar.
- Nach einer Rücknahme kann die Schule mit der neuen Angebotsversionierung ein erneutes Angebot für die ursprüngliche Teilbewerbung machen; frühere Versionen bleiben in der Historie erhalten.

Die Status-/Rücknahmefunktion selbst erforderte keine neue Migration. Die später ergänzte Angebotsversionierung benötigt die additive Migration `2026_11_group_offer_history_v1`; siehe `docs/OFFER-REVISIONS-AND-HISTORY.md`.

## Lokale Tests

```powershell
cd C:\Users\Kirta\Web-based
git pull --ff-only origin feature/edusub-v2-security-foundation
cd backend
.\.venv\Scripts\python.exe -m pytest -q
cd ..\frontend
npm test
npm run build
```

Testfall im Browser: In einer Gruppe mit bereits besetzter Lektion `Gruppen aktualisieren` ausführen. Die besetzte Lektion muss entsprechend markiert sein. Für eine weitere neue, noch nicht angenommene Teilbewerbung ein Angebot erstellen, dann als Schuladministrator zurückziehen. Die Lehrperson darf das zurückgezogene Angebot nicht mehr annehmen. Ein bereits angenommenes Angebot darf nicht zurückgezogen werden.
