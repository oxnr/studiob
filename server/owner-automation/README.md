# Studio B reservations in Gmail and Google Calendar

## Direct notification and confirmation

The direct version uses the existing operator project, the same private calendar and no polling. The web app accepts a reservation by POST, validates the names, contact, date, time and party size and sends a Studio B HTML email only to the operator. Two links open a preview on `/tisch.html`. A separate tap sends the reviewed response and only an acceptance books 90 minutes. The contact link in the notification starts a separate message without quoting the private buttons.

- Run `node server/owner-automation/bundle.mjs` to assemble the Apps Script editor source from Code.gs, Guest.gs, the existing booking validator, Notice.gs and Direct.gs. Do not copy the legacy doPost or the old mailer. Keep the existing manifest and edit access private. Run `node --test server/owner-automation/*.test.mjs`, `npm test` and `npm run build` first.
- The web app runs with the operator's account permissions. Anonymous POST access is needed for guests and no-login previews. Explicitly approve this decision before publishing. Do not enable the executable API. Test the deployment without cookies and verify delivery in the operator inbox before switching the public form. Use the production /exec URL in tisch-config.js, never /dev. Updating the same deployment preserves existing mail links.
- The guest receives no decision key. Only the operator notification contains the two bearer links. Do not share it. Each link has its own random secret, bound to one choice and request. The private page removes the fragment from the address bar. Previewing a link never sends. Confirmations recheck the original message and the decision record under the project lock. Moving the original to Trash blocks sending. Keep all confirmation links out of logs, issue trackers and screenshots.
- Script properties hold the request for review. A completed decision removes the guest fields from the temporary record. Links expire after seven days at most. Expired records are removed on later intake or use. The Gmail and Calendar copies have separate retention. The receiver limits intake to 15 requests per ten minutes and 80 per rolling day, subject to Google's additional quotas. If a mail operation times out, check Gmail before following up. Never automatically resubmit to another provider.
- To stop new intake, turn off reservationEnabled in tisch-config.js while keeping the endpoint for pending requests. To revoke outstanding links immediately, archive the web deployment. Preserve the private calendar and script properties. Review pending requests manually.

The guest receives a separate message from Studio B in the original guest language. The subject contains no internal metadata. The preview, HTML and text parts use Guest.gs. Only acceptances include the directions link from index.html. Look up this message in Sent by guest address and time, since the decision email no longer belongs to the private request thread. A sent message with an uncertain result must still be checked manually.

The bundle embeds logo-mark.png as an inline, CID-referenced image for both decisions. No third-party image host or extra Apps Script permission is required. This is the website header asset assets/brand/logo-mark.svg rasterized at 372 px wide on #efeae4 with @resvg/resvg-js 2.6.2. If the logo changes, regenerate the PNG before bundling and check an actual Gmail message after deployment.

## Legacy Formward notifications

The private Google Workspace add-on reads the opened Formward notification and its conversation, checks the sender and guest address, and offers **Annehmen** and **Ablehnen**. It does not modify the content of existing messages.

## Installation

1. Open the private **Studio B · Gmail und Reservierungskalender** Apps Script project as the Studio B operator. Reuse this project to preserve its calendar ID and decision records. Use the full bundle for a combined deployment. Project Settings can show the manifest file. The manifest enables Gmail and Calendar advanced services, Gmail read and send access and access to calendars created by this app.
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
