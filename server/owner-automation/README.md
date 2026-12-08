# Studio B reservations in Gmail and Google Calendar

The private Apps Script runs inside the studio.b.bln@gmail.com account. The public website sends requests to Formward. The script processes new Formward messages received after installation and creates a real reply draft addressed to the guest inside the original Gmail conversation. A five-minute trigger checks new requests and sent replies. Google controls its exact execution time.

## Installation

1. Sign in to the operator account, create a private standalone project at [Google Apps Script](https://script.google.com/home), and copy `Code.gs` into its editor.
2. In Project Settings, enable “Show appsscript.json manifest file in editor”. Replace the manifest with the included `appsscript.json` and save both files. It enables the Gmail and Calendar advanced services.
3. Run `setupStudioB` in the editor and authorize the private project as the operator. This creates the secondary calendar **Studio B · Reservierungen** and installs the scheduled trigger. A subsequent run on the same project reuses the saved calendar and trigger. No public script deployment is required.
4. Verify that **Triggers** lists one time-based `syncStudioB` and that the most recent **Executions** succeeded. Verify the calendar is visible under **My calendars** in the operator account. Keep sharing limited to the intended operators, since the events include guest contact information.

## Owner workflow

Open the incoming request or the Drafts folder in the Studio B Gmail account, open the editable confirmation and tap **Send**. Alternatively, reply to the guest in the original conversation with just **OK** or **BESTÄTIGT**. The next sync creates a private 90-minute event in Berlin time. The event lists the guest, group size, email, phone, message, language and request ID. Guests receive the owner's email. They receive no calendar invitation.

For a question, alternative time or refusal, replace the draft text before sending. A modified confirmation or an alternative agreed later requires a manual calendar entry. An identical second confirmation of the original request reuses the same event. Later cancellations and time changes should be maintained directly in the calendar.

## Monitoring and recovery

- `StudioB-Entwurf` means the script prepared the request or found an existing draft or reply. `StudioB-Kalender` marks the request once its confirmed event exists.
- `StudioB-Pruefen` marks incoming messages the script could not validate. Review them manually. Requests in the old email format can be answered directly in Gmail and entered manually in Calendar.
- Run `syncStudioB` manually for an immediate check. API errors leave affected work eligible for retry, and Apps Script Executions lists the relevant internal Gmail message IDs. The source mail remains in Gmail.
- To stop the integration, delete its `syncStudioB` time trigger. Existing emails, drafts and calendar entries remain accessible. Keep the existing Apps Script project and its script properties when updating code.

## Tests

Run `node --test server/owner-automation/workflow.test.mjs` from the repository root. To exercise production, submit a request to an authorized test mailbox, wait for the real draft in the operator's Gmail and send it manually. Check the email in the guest mailbox and the slot in the owner calendar. A second sync must preserve a single event. Use separate test requests to check a refusal and a time proposal.
