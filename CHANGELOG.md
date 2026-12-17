# Changelog

## 0.0.8

### For GMs

- Choose **Copy to Compose** in History to start a one-off draft. Copy a group to reuse the full roster and roll separately for each recipient, or open one recipient’s record to reuse their exact result. The original transaction stays unchanged.
- Customize Service variations for a Place and exclude options that aren’t available there. Adjust Price and Rewards separately, search the preview and use **Changes only** to see which amounts change after rounding. Fixed local amounts stay fixed.
- Add a named Item input to a Service and use the selected Item in Price, Rewards and description links. Each new sale starts with an empty selection. Recurring deliveries reuse the chosen Item.
- When leaving an editor with unsaved changes, keep editing, discard the changes or save before continuing. If you open a quote while composing another transaction, you can recover your draft.
- After sending from the catalog, **Open transaction** now opens the record in the pane you returned to.

## 0.0.7

### For GMs

- Organize Services and Places in nested folders. Drag cards onto a folder or breadcrumb, or activate the grip to choose a destination with the keyboard. Deleting a folder moves its contents to the parent.
- Search the current branch and jump to a matching folder. Browse the same folders when choosing a Service or linked Place for a quote. Closing the picker keeps your draft.
- Save independent folder changes alongside another GM. If the same folder changed or a destination disappeared, Ledger warns you so you can retry.
- Open a catalog’s folder Journal from the Foundry sidebar to return to its Ledger list.

**On your first folder change**, Ledger imports the existing Journal hierarchy for that catalog. Original Journals stay in place. Manage the folder layout in Ledger from then on.

### For players and GMs

- History opens grouped by day with the newest transactions first. Group by week or month, turn grouping off, or reverse the order using real or game time.
- Read Price and Rewards side by side when space permits. History cards keep both issue dates, and the Layouts menu stays accessible above the docked header.

## 0.0.6

### Before you upgrade

**Back up your world and keep the original GM browser profile.** Ledger now stores records in unencrypted Foundry Journals. Foundry permissions control who can open them, but players’ browsers may receive underlying data, including GM-only entries and comments. Use Ledger with a trusted group.

Open the world as the active GM at the original world address and choose **Migrate**. The browser holds the key for older encrypted records. **Later** pauses processing until you reload and migrate. If interrupted, choose **Retry** to resume without repeating payments or rewards. New worlds skip migration.

### For GMs

- Preview **Services → Starter catalog** in English, Russian, or Ukrainian. Review prices, match categories and resolve duplicate names before importing everyday services, five places and a Small jobs RollTable. Existing entries stay intact.
- Start with an empty catalog or remove the last category. Custom quotes work without a category. The first category you create becomes the default.
- Calculate service prices and rewards with arithmetic, number inputs and inline rolls. Try a nightly rate such as `5 * @nights` in **Edit expression** and preview the total without rolling.
- Choose **My default list** for new Custom and Service quotes. Each GM can pick a different default. Save **Show only selected recipients** with a shared list to hide unselected Actors without changing membership.
- Keep schedule actions together in narrow panes.
- Keep **Starter catalog** compact beside **New Service** in wide panes, including after scrolling back to the top.

### For players and GMs

- Open an issued transaction from the Journal sidebar to see its History record. The addressed player retains access to the original terms when the GM changes the catalog. Sharing an Actor does not grant another player access to that Journal entry.

## 0.0.5

- Add Ukrainian interface translations for GMs and players, including localized date ranges in reports.
- Let the transaction composer’s Terms choices expand or wrap to fit longer labels.
- Select Ukrainian from Foundry’s game settings. The optional Ukrainian core translation also localizes Foundry’s own interface.

## 0.0.4

- Add a complete Russian translation for the GM and player workspaces, including the catalog, transaction editor, schedules, History, Statistics, and reminders.
- Improve the fit of translated controls in narrow panes.
- Use localized system currency names in Statistics, including The Witcher TRPG currencies.

## 0.0.3

- Enable transaction scheduling with Calendaria 1.4.11 and newer when a usable calendar is active.
- Let transaction composer category buttons grow to fit long names.

## 0.0.2

- Unified GM transaction composition and review. Services, variations, and Place overrides can supply reusable terms, descriptions, and roll-driven amounts.
- Expanded scheduling and reminders for individuals and groups. Players have a dedicated Pending view and badge for invoices awaiting a response.
- Added revision history for issued transactions and catalog records. Expanded History and Statistics, and sort transactions issued while game time is paused by their real issue time.
- Expanded currency configuration with fractional amounts where supported. GMs and players can save their workspace layouts.

Requires Foundry VTT 14.
