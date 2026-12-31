# Changelog

## 0.0.12

### Tips and shared bills

- When paying a new invoice in full, leave **No tip**, choose **5%**, **10%**, **15%** or **20%**, or enter a custom amount. Percentages round down to a spendable amount. History shows the original price, tip and total paid.
- On a shared bill, currency offered above the price becomes a party tip. Each player can see how much their offer adds to the tip before approving. Changing the split clears all votes.
- GMs can choose **Approve for [player]** in **Approvals** or **Act as**. The vote takes effect immediately, including any tip. The last vote settles the bill automatically. While other votes are pending, the GM can withdraw a vote they cast.

### Starfinder 2e and game time

- Pay and grant rewards in Credits and UPBs. Ledger spends across credsticks and keeps empty credsticks in the Actor’s inventory. Use Starfinder’s world clock for invoice dates, reports and schedules.
- Use **Simple Calendar Reborn** when it’s synchronized with Foundry. If you have existing system schedules, select the system clock explicitly before enabling Reborn.
- Choose **Foundry World Calendar** in the game-time settings to use **Simple Timekeeping & Calendar** or **Mini Calendar**. Enable one at a time and allow players to see the date and time. Issued invoices keep their original dates.

## 0.0.11

### Guided Compose

- GMs now start in **Guided**, including on the first launch after upgrading. Choose **Charge**, **Reward** or **Exchange** for a Custom quote, or start with a Service. Only the steps your quote needs appear.
- Switch to **Full form** and back without losing edits. Ledger remembers your choice for new Compose panes in this world. Other open panes keep their own view and draft.
- Check base amounts, adjustments and totals before sending. Open **Calculations** to see how inputs affect a formula. The ≈ symbol marks an estimate based on average rolls.
- Shared quotes now roll each named inline input once for the whole party at delivery. Price, rewards and description use the same result. The split updates to match the actual amounts.
- Drop Items, RollTables and Journal entries into their fields when setting up a Service or filling in a quote.

### Saved layouts

- Choose which layout opens when you launch the Ledger. **Default** opens Services and Compose side by side for GMs and Pending for players.
- Save pane order, widths, labels, full screen mode and sidebar space. Windowed layouts also remember the exact position and size. On a smaller display the window fits the available space and keeps the original bounds for later.
- Load, update, rename or delete your own layouts. Changes to the workspace stay temporary until you save or update a layout. Choosing a startup layout leaves the current window in place.

## 0.0.10

### Currencies and conversions

- GMs can set denominations, visibility and exchange rates for each currency. Exclude a coin from conversions while keeping it available for direct payments.
- Try a mixed price and edit each Actor’s simulated wallet in **Split preview**. The preview leaves Actor balances untouched.
- Use **Currencies & conversions** in Compose to choose coins and override the campaign rules for a quote. GMs can allow change without tracking a merchant wallet.
- Shared prices and rewards use one slider for convertible currencies with a separate input for each coin. Independent currencies keep their own controls.
- Review the coins to hand over, change and resulting wallet for shared and individual payments, including installments. History keeps the settlement details for authorized viewers.

### Shared invoices

- Switching between Actors and GM view keeps Price, Rewards or Review selected in both preview and issued invoices.
- GMs can manage votes from **Approvals**. **Reset balance** sits beside **Auto-balance**, and **Remind** shows the recipients in the form.
- Reminders follow the original alert mode, including on reconnect. Expand or collapse the messages under the invoice header, with the newest first.
- Use **Need everything** or **Pass everything** to answer all visible, editable items for one Actor. Change individual choices afterward until the first roll for that item.
- Shared invoices start with the GM’s split. Changing your share leaves other shares alone. GMs can turn on **Auto-balance** to manage amounts while players choose loot, roll and approve. **Reset balance** restores the issued currency split.
- Price and Rewards flag missing and excess amounts by currency. Payments must match exactly. Once everyone has answered and rolls are complete, the party can approve with unclaimed rewards. Only assigned quantities are granted and shown in History.
- Rewards and Review show up to two pending items per action for your Actors and progress counts for everyone else. You can review the split while others respond.
- Loot distribution, Need and Pass choices, and roll results use short copy names such as Sword 2.
- All currency splits use the same Party split table. GM view now sits alongside the Actor portraits in both Act as and Preview as.

### Pending invoices and History

- Send shared reminders directly from the form. Individual History reminders still offer **Review transaction**. Invoice breadcrumbs align with the title and use the same spacing as History.
- Players open Ledger in a single Pending pane. Select a card or follow an alert to open the invoice there. Use the breadcrumb to return to the filtered list.
- GMs can filter shared and individual invoices by user and status in **Invoices**. Each issued invoice opens separately, including partially paid invoices.
- Shared History shows the party split by Actor, item winners separately and roll results across the pane. Personal results omit zero quantities.

## 0.0.9

### Secret rewards and random loot

- GMs can hide individual rewards until delivery. Existing rewards stay visible. A partial payment or decline keeps hidden rewards sealed.
- Add a RollTable to roll Item rewards separately for each recipient at issue. Preview leaves the table untouched. Retrying delivery keeps the original results.
- Matching direct and rolled Items share a total once visible. Delivery adds them to compatible inventory stacks after payment.

### Shared quotes

- Choose **Shared quote** in Compose to send one bill, visible rewards or both to several Actors. Split payments using available balances and leave uncovered amounts visible. Send now or schedule one delivery.
- Preview each recipient’s controls in **Review transaction**. Send the proposed shares without simulated votes or rolls. Immediate delivery opens the GM invoice.
- Switch freely between Price, Rewards and Review. Compare Actor columns and item quantities. See combined totals only when currencies can be converted. On shared Services, **Price per Actor** multiplies the adjusted price by the number of selected Actors and leaves rewards unchanged.
- Use whole-unit sliders or enter exact amounts per currency for each owned Actor. An empty wallet disables the Price slider. Rapid edits retain the latest amount while the previous update is pending.
- Approve once per player. The GM can approve for a named player. Changing an allocation clears all votes.
- Choose **Need** or **Pass** for a single item or each numbered copy. Change your choice until the first roll for that item or copy. Roll contested copies in any order as soon as everyone answers for that copy. Only tied leaders reroll. The GM announces each winner and can roll for an offline recipient. The party table keeps one combined row per item.
- GMs can reset a rolled item or copy before settlement. Everyone chooses Need or Pass again for that item and approves the revised split. Status history keeps the previous scores and winner. The GM’s chat notice identifies the reset item or copy for everyone who received the roll.
- Scroll through Actor columns with round portraits while currency and item labels and totals stay visible.
- Transfer funds and loot automatically on the last approval. The GM can remind outstanding players, cancel an unresolved quote or check an interrupted transfer before resuming.
- Shared History cards always show Actors, including when everyone paid. Open the card or a **+N** control to see the full split, approvals, rolls and transfers in History. Interrupted payments distinguish confirmed amounts from the transfer that needs checking.
- Shared Service quotes show the selected variation. In History, GMs can open the issued Service, variation and Place versions. Bills, loot and exchanges use the same detail layout with separate tables for contributions and rewards.
- GMs can use **Open shared quote** in the History header to manage an active quote. **Send reminder** uses the usual message editor, date choices and review step. Only players who still need to act receive it.
- Reopen a paid receipt without triggering a warning about funds already spent. Statistics counts each transaction once and includes confirmed amounts by Actor.

### Statistics

- Count confirmed shares during recovery and include the final split of older paid quotes with a recorded settlement time.
- Reset to **All tenders** to count every matching transaction. Each chart uses one labeled unit. Expand **Other** to see and select individual totals beyond the first ten.
- Follow each Actor or player by color across the breakdown and pie chart. Ranked totals use two columns in the narrow pane.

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
