# CHECKSETU manual QA

Tick after checking each item in the intended test environment.

- [ ] Login: valid sign-in opens the app; invalid input shows a useful error.
- [ ] Signup and onboarding: new account completes profile and sees hints.
- [ ] Dashboard: counts match saved records and map markers open details.
- [ ] Check Post Management: search filters results; add/remove updates the list.
- [ ] Vehicle Inspection: required fields validate across all steps; save shows confirmation.
- [ ] Inspection Drafts: save, resume and delete a draft.
- [ ] Driver and Passenger Details: display the correct linked information.
- [ ] Documents: record status and attach a sample document.
- [ ] Cash and Goods: amounts and quantities appear in the saved inspection.
- [ ] Evidence Capture: capture/upload shows timestamp and available GPS.
- [ ] Photo Review: both results appear in the report.
- [ ] Evidence Repository: search and retrieve available evidence.
- [ ] Violation Management: display recorded findings and review status.
- [ ] Incident Management: submit and view an incident and its follow-up.
- [ ] GIS Map: markers open their details.
- [ ] Live Monitoring: refresh shows current activity.
- [ ] Alerts: notification tabs filter the feed.
- [ ] Reports: generate, view, print and export a report.
- [ ] Administration: view users and manage check posts.
- [ ] Profile/settings: language and theme controls behave as documented.
- [ ] Help: links open the intended content.
- [ ] Offline: save a draft, reconnect and verify one synchronization.
- [ ] Demo preview: navigate tabs, simulate traffic, reset sample data.
- [ ] Each screen: check empty, loading and error states.
- [ ] Each screen: check widths 360px and 420px, console errors and broken links.

Automated coverage currently covers the isolated demo preview only. The live account,
offline synchronization and remaining screens require manual verification.
