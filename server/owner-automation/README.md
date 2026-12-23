# Studio B reservations in Gmail and Google Calendar

This private Google Workspace add-on runs in the operator's Gmail account. It reads the opened Formward notification and its conversation, checks the sender and guest address, and offers **Annehmen** and **Ablehnen**. The second button sends the reviewed answer. An acceptance also creates a private event. There is no public add-on endpoint or background inbox scan.

## Installation

1. Open the private **Studio B · Gmail und Reservierungskalender** Apps Script project as the Studio B operator. Reuse this project to preserve its calendar ID and decision records. Copy `Code.gs` and `appsscript.json` into their respective files and save. Project Settings can show the manifest file. The manifest enables Gmail and Calendar advanced services, Gmail read and send access and access to calendars created by this app.
2. In **Deploy > Test deployments**, select **Google Workspace Add-on** and **Install** for the operator account. The personal deployment uses the saved source. Keep editor access private. Remove a previously installed legacy `syncStudioB` trigger if present.
3. Reload Gmail, open an original reservation notification, and select the gold B in Gmail's sidebar or at the bottom of the message on mobile. Authorize the project as the operator. Run `setupStudioB` in the script editor to prepare the calendar in advance, or let the first acceptance create it.
4. In Google Calendar select **Studio B · Reservierungen** under the same account. Verify its sharing settings and restrict access to the intended operators. The add-on schedules a private 90-minute event in Europe/Berlin time with PAX, name, contact details, note, language and request ID. It sends no invitations.

## Decisions and recovery

- If Gmail reports a missing `gmail.addons.execute` permission, check the installed project's manifest against this version, save it and reauthorize by running `setupStudioB` as the operator. This prepares the calendar without sending a reply. Reload Gmail and reopen the original request.
- **Annehmen** or **Ablehnen** shows a preview. **Zurück** returns without sending. The explicit send action replies only to the verified guest. Opening mail alone never sends or books.
- **Gesendete Zusage eintragen** can record a previously sent, matching confirmation in the same conversation, including a standalone **OK** or **BESTÄTIGT**. The operator must handle a changed time, free-form reply or cancellation directly in the calendar.
- The script stores the calendar ID and the Gmail source ID and decision per request UUID in project properties. A lock serializes decisions. An ambiguous send outcome blocks automatic resending. Check Sent and use **Kalendereintrag prüfen** to reconcile a confirmed send. An unsuccessful calendar insert can be retried there without sending a second message. The event ID is stable across retries.
- If an old request lacks a valid Termindaten block, reply directly in Gmail and enter the agreed slot manually. For Gmail on mobile open the original notification rather than an outgoing reply within the conversation.
- To disable the add-on use **Deploy > Test deployments > Uninstall**. The owner keeps existing mail and appointments.

## Verification

Run `node --test server/owner-automation/workflow.test.mjs` for the mocked Gmail, card and Calendar tests. For a live check, submit an explicitly labelled test request with an authorized address. Check the preview and recipient in the operator inbox. Verify receipt after the operator sends, the exact event time, PAX, private visibility and a single calendar entry on repeat opening. Use a separate test for refusal and verify that it creates no event.
