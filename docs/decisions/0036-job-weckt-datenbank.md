# 0036 — Der Job wartet, bis die Datenbank wach ist

**Datum:** 01.01.2027
**Status:** angenommen

---

## Kontext

Die Auswertung zeigt seit über 90 Tagen keine neuen Seitenaufrufe. Der Zeitraum
beginnt mit dem Kostenumbau vom 10.09.2026 (ADR 0032). Seitdem liegen
Seitenaufrufe im Arbeitsspeicher, und allein der stündliche Job schreibt sie weg.

Der Job brach beim ersten Datenbankfehler ab. Eine pausierte Azure-SQL-Datenbank
beantwortet die erste Verbindung aber grundsätzlich mit einem Fehler (40613) und
wacht erst dadurch auf. Beim alten Takt von fünf Minuten fiel das nicht auf, weil
die Datenbank nie schlief. Beim stündlichen Takt schläft sie bis zum nächsten
Tick wieder ein, und jeder Lauf scheitert an derselben Stelle. Nachgestellt mit
Produktionsbuild und SQL Server 2022: Antwort 500 nach 0,2 s, kein Schreibzugriff.

Vom selben Abbruch betroffen: terminierte Veröffentlichungen und Erinnerungsmails.

Nicht aus dem Repository belegbar ist, ob der Scheduler-Job in Azure existiert und
fehlerfrei läuft. Die Infrastruktur wurde von Hand angelegt.

## Entscheidung

1. **Der Job weckt die Datenbank und wartet** (`lib/jobs/wake.ts`): `SELECT 1` mit
   ansteigenden Pausen, höchstens 95 Sekunden. Erst danach beginnt die Arbeit.
2. **Die Anwendung schreibt notfalls selbst** (`lib/analytics/fallback.ts`): Liegen
   Aufrufe länger als sieben Stunden im Speicher, legt der Prozess sie ohne den
   Job ab. Ein funktionierender Job kommt dem mit seinen Sammelfenstern zuvor.
3. **Fehlschläge stehen im Protokoll** (`[job] Lauf fehlgeschlagen`,
   `[analytics] … ohne den Job abgelegt`).

## Konsequenzen

- Die Datenbank wird jetzt tatsächlich zu den Sammelfenstern wach, so wie in
  ADR 0032 kalkuliert.
- Die Aufrufe seit dem Umbau sind verloren; sie standen nur im Speicher.
- Ein Neustart verwirft weiterhin, was noch nicht geschrieben ist (ADR 0032).
- Terminierte Veröffentlichungen haben keinen solchen Rückfall. Fehlt der Job,
  bleiben sie liegen. Prüfen:

```bash
az containerapp job list -g nicolenders-rg --query "[].{name:name, cron:properties.configuration.scheduleTriggerConfig.cronExpression}" -o table
az containerapp job execution list -n <job-name> -g nicolenders-rg -o table
```
