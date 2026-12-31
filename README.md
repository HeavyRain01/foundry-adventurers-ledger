# Adventurer’s Ledger

Send the party an inn bill, collect guild dues, or pay out a bounty in Foundry VTT. Adventurer’s Ledger gives the GM a place to send charges and rewards and gives players a personal record of what they owe, paid, or received.

## What you can do

- **Walk through a quote.** [Guided Compose](#compose-a-transaction) takes GMs from a blank quote to a player preview. Switch to **Full form** at any point to edit the same draft.
- **Leave a tip.** In 0.0.12, players can [add a tip](#reviewing-an-invoice) when paying in full or agree on a party tip when splitting a shared bill.
- **Choose your starting view.** GMs and players can [save personal layouts](#personal-layouts) and choose which one opens on launch.
- **Send charges and rewards.** Ask a character to pay in coin or items, send a reward on its own, or combine a charge and a reward in one transaction.
- **Let players settle up when they’re ready.** Recipients can add a comment when paying in full, making a partial payment, or accepting a reward. Declining requires a reason. Both the GM and recipient can read each comment with its response in History. The private GM whisper links directly to that invoice. Rewards on a transaction with charges are granted once the balance is paid. Players can reopen outstanding transactions as well as review past ones.
- **Build a reusable service catalog.** Save prices and descriptions for services such as lodging, repairs, or passage. Offer different prices and options by location. Use **New folder** in Services and Places to organize the catalog. Drag a card by its grip onto another folder or a breadcrumb, or click the grip to choose a destination. Search from the root to find entries anywhere, or inside a folder to limit results to its branch. Choose a match directly or follow its path to open the folder.
- **Handle repeated and group costs.** Set up recurring dues, send a batch of transactions to several characters, or remind a player about an outstanding balance.
- **Review the ledger.** History opens grouped by day, newest first. Choose a day, week, month or no grouping with **Group by**. Switch between real and game time or reverse the order. Use Statistics to review confirmed spending by category, place and transaction type.

## Secret rewards and random loot

On separate invoices, the GM can hide individual rewards until delivery. Add a RollTable to give each recipient random Items. Set the number of pulls and the quantity per result. Preview skips the rolls. The ledger rolls when it issues the invoice and keeps the results through partial payments and retries.

RollTable rewards are always secret. Players see the contents when they receive them. A decline keeps them hidden in History. Secrecy controls what the interface displays. See [Journal storage](#journal-storage-and-upgrades-to-006) for access details.

## Reviewing an invoice

Players can open an alert or choose an invoice in **Pending**. GMs can filter **Invoices** by user and status. Use the breadcrumb to return to the filtered list.

In **Compose**, open **Currencies & conversions** to choose which coins the party can use and whether they can receive change. These choices apply to this quote. Try a mixed price in **Split preview** and adjust the simulated wallets without changing any Actor’s balance. Before paying, review the coins you’ll spend, any change and the resulting balance.

**Optional tips.** When paying a new Custom or Service invoice in full, choose **No tip** (the default), **5%**, **10%**, **15%**, **20%** or **Custom**. Percentages round down to a spendable amount in each currency or group of equivalent coins. For example, 10% of 25 silver gives a tip of 2 silver when whole silver is the smallest coin. History keeps the original price, tip and total together. Starting a partial payment clears the tip. Invoices with a previous installment, free quotes and quotes without a monetary charge have no tip option.

## Sharing a bill, rewards or both

In **Compose**, select **Shared quote** and choose at least two distinct Actors. Address each Actor to one player. Enter the party’s price, visible rewards or both. The price splits across Actors who hold each currency, up to their available balances. A shortfall stays visible. Currency rewards start evenly split. Each participating player has one vote. In **Review transaction**, switch recipients to adjust proposed shares or try approvals and loot rolls. Sending keeps proposed currency amounts and offered payment items. Everyone chooses loot on the live quote. Rehearsed decisions and rolls stay private. Send now opens the GM invoice. Schedule once opens the delivery receipt.

Shared quotes show the selected Service variation. In Compose, check **Price per Actor** in the **Price** panel just above the live total to multiply the adjusted price by the number of selected Actors. Five Actors at 5 gp each cost 25 gp, even if one player controls several of them. Rewards stay at the group quantity. Use separate invoices for recurring transactions and hidden rewards.

Each named inline roll resolves once for the whole party when the shared quote is issued. Review shows estimates marked ≈ for supported dice. The price, rewards and description use the same result at delivery. The split updates to match the actual amounts. Scheduling a quote leaves the rolls pending.

- **Dinner** — Start with the GM’s proposed split. Drag the slider for convertible coins or enter exact amounts by coin. Enter or leaving the field shares a valid edit. Escape restores the previous amount. Manual edits leave other shares unchanged. The GM can turn on **Auto-balance** to manage the split or choose **Reset balance** to restore the original currency amounts.
- **Exchange** — Follow Price, Rewards and Review or open any tab at any time. The table lists each term once per side. A combined total appears for multiple currencies with a common rate. Review the proposed payment for each Actor. Coins excluded from conversion can still be spent directly.
- **Treasure** — Choose **Need** or **Pass** for a single item or each numbered copy on behalf of each Actor. Use **Need everything** or **Pass everything** for all visible, editable copies for that Actor. You can change your choice until someone rolls for that item or copy. Once everyone answers for a copy, a sole claimant gets it without rolling. If several Actors need it, each presses **Roll 1d100**. Roll ready copies in any order. The highest score wins that copy and only tied leaders reroll. Participants and GMs see individual dice and the GM’s results in chat. The GM can answer and roll for an offline player. The party table combines the copies into one item row.
- **Agreement** — Cover each currency and finish the loot decisions, then approve once for all your Actors. Surplus currency in a manual split becomes a party tip. For a 100-crown dinner, offers of 110 crowns mean a 10-crown tip. The payment summary shows how much your offer adds to the tip with everyone else’s offers held fixed. This preview updates as offers change. The party pays the tip once. Items must match exactly, and Auto-balance targets the original price. Rewards may go unclaimed. Only assigned quantities are granted. Withdraw approval to edit again. Any change to the allocation clears everyone’s vote. In **GM view**, open **Approvals** and choose **Approve for [player]**. In **Act as**, the same button appears directly. Either action records the vote immediately, including any party tip. Use **Withdraw for [player]** while other votes are pending. The last approval automatically starts payment and reward delivery. If a balance has changed, correct the shortfall and try again. A rehearsal in Review transaction never moves funds.
- **Reset roll** — In the live GM window, select **Reset roll** beside a rolled item or copy before settlement starts. Confirm to clear its award and ask everyone to choose Need or Pass again. Other shares stay in place. Everyone must approve again. Expand the reset in **Status history** to see the earlier scores and winner. The party and GMs receive a chat whisper naming the item or copy and asking everyone to choose again.
- **GM adjustments** — If an Actor cannot afford a share, check the amount required and the available balance. Choose their portrait under **Act as**, adjust Price or Rewards, then return to **GM view**. This works even after approval. Everyone must approve the changed split again.
- **Pending** — Reopen an outstanding quote. The GM can remind players or cancel before settlement. An interrupted transfer locks the quote for GM review. Check the Actor sheets and expected changes before resuming.
- **History** — Select **Shared** to find one card per quote. GMs see party totals. **My history** combines the shares of your Actors. A single Actor’s bill shows how much they paid or whether they passed. For exchanges, Price and Rewards have separate previews. Select the title, remaining Actor count or **+N more** to see contributions and loot in separate tables with one row per Actor. GMs can open the issued Service, variation and Place versions. Expand **Transfers** for the confirmed movements by Actor. Use the History breadcrumb to return to the filtered list. Statistics counts the quote once.

Earlier shared quotes keep their original confirmation and approval rules. An invoice already waiting for Finalize still requires that action. Shared records use browser keys. Keep a registered GM profile and the original world address available. To hand over to another GM, register their browser while a GM who can read the quote is still available. A world backup alone cannot replace a lost key. The party sees each Actor’s contribution. Wallet balances and the private settlement plan stay out of the party view.

## Reusing transactions and tailoring quotes in 0.0.8

As GM, open a transaction in **History** and choose **Copy to Compose**. Review the recipients and terms before sending. Copying a group includes everyone in the original batch, even people hidden by your current filters. Resolve any access warnings first. To deliver only the missing transactions from the original batch, use **Retry unsent**.

For a local discount, open the **Place**, adjust Price and check the preview. Use **Include items** to apply the adjustment to item quantities. You can adjust Rewards separately, set fixed amounts for a particular variation or exclude it from this Place. In Compose, change the adjustment for a single quote without editing the catalog.

For a shop that sells several editions of a book, add a named Item input to the Service and reference it in Rewards and the description. Choose the edition when composing the sale. A recurring transaction keeps that choice for future deliveries.

## Organizing a campaign

In **Services** and **Places**, use **Go up** to return to the parent folder. Deleting a folder moves its contents up one level. If another GM changes a folder while you’re editing it, reopen the action to retry with the latest details.

When composing a Service quote, browse folders or search within a branch. You can close the picker without changing your draft. Select a service to see its linked places.

On the first folder change in each catalog, Ledger copies its Journal hierarchy into a GM-managed virtual tree. Existing Journals stay in place. After that, organize the catalog in Ledger. Sidebar changes no longer control its layout.

## Journal storage and upgrades to 0.0.6

Open an issued transaction from Foundry’s Journal sidebar to see the record in Ledger History. The GM and addressed player can read it. Other owners of the Actor do not gain access. The GM still checks the recipient and current Actor ownership before applying a payment or granting rewards.

**Use this with a trusted group.** Individual invoices and catalog records are unencrypted. Foundry permissions hide records in the interface, but players’ browsers can receive the underlying data, including GM-only entries, catalog folder names and comments. Keep sensitive information elsewhere. Ledger reads the issued terms from its saved snapshot. Editing the catalog or a Journal page does not change those terms.

Back up the world before migrating. Choose **Migrate** as the active GM to convert older records in place. This includes worlds that already migrated to JSON strings. Catalog entries, revision histories, transactions, schedules, batches, and pending rolls now use object flags. **Later** pauses processing until you reload and complete the migration. New worlds skip this prompt.

For encrypted records, use the original GM browser profile and world address. The old decryption key belongs to that browser profile and is separate from the world backup.

If conversion stops, use **Retry** in the original GM browser. Verified records keep their IDs, issued terms, links and history. Conversion does not replay payments or grant items. Keep the backup for rollback with the previous module version. Queued GM whispers still use browser keys.

## Getting started

Adventurer’s Ledger requires **Foundry VTT 14**. It includes currency defaults for **D&D 5e**, **Pathfinder 2e**, and **The Witcher TRPG**. GMs can configure currencies for other systems. In the Ledger, open **Currencies**. Add or edit definitions and icons in the pane, then select **Save currencies** to apply the staged list. **Restore system defaults** takes effect immediately after confirmation.

1. In Foundry’s **Add-on Modules** screen, choose **Install Module** and paste the [manifest URL](https://github.com/HeavyRain01/foundry-adventurers-ledger/releases/latest/download/module.json).
2. Enable **Adventurer’s Ledger** in your world’s **Manage Modules** window.
3. Open **Adventurer’s Ledger** from the scene toolbar. GMs can compose transactions, manage the catalog, and open History, Statistics, Schedules, and Currencies. Players can open invoices from **Pending** and review **My history** and **My statistics**.

The Ledger interface is available in English, Russian, and Ukrainian. In a world with the Ledger enabled, you can select **Українська** in Foundry’s **Game Settings**. To also translate Foundry’s core interface, install [Translation: Ukrainian (Core)](https://foundryvtt.com/packages/lang-uk) and enable it in your world. Game system translations are supplied separately.

### Personal layouts

The built-in **Default** opens **Services** beside **Compose** for GMs and **Pending** for players. To choose another starting view, arrange your panes, open **Layouts**, and enter a name under **Save as a new layout**. Select **On launch** beside that layout. Click a layout name to load it immediately without changing your startup choice.

Each layout remembers pane order, proportions, labels, full screen mode and whether to leave room for the Foundry sidebar. Windowed layouts also remember their exact position and size. If the screen is smaller, Ledger fits the window to the available space and keeps the original bounds for later.

After making changes, choose **Update** to replace the loaded layout or save a new copy. The pencil renames a layout. The trash button asks for confirmation before deleting it. Deleting your startup layout keeps the window open and selects **Default** for next time.

Each GM pane has its own horizontal navigation row. A gold underline marks its current destination. The GM default uses icons only. Turn on **Layouts → Show labels** to center each destination name beneath its icon in every pane. Use Left or Right to move through a row and Enter or Space to open the focused destination.

### Statistics

Statistics shows confirmed payments and rewards over Last 7 days, Last 4 weeks, Last 3 months, Past year, an inclusive Custom range, or Lifetime. Auto adjusts the timeline interval to the calendar span and pane width. Lifetime starts at the first confirmed movement in the selected user and Actor scope. Choose a tender to see its timeline, ranked breakdown, and category shares. GMs can group collections by user or Actor. Players see their own payments and can group by Actor when they have multiple recipient Actors. Category colors and artwork identify entries in the Ledger.

Each shared quote counts once. The GM sees confirmed transfers across the party. Players see their own Actors’ shares. During recovery, a transfer appears when it’s confirmed. Filtering by Actor narrows the amounts.

**Reset** counts all matching transactions. Each chart names its unit and uses the display currency when available, otherwise the most frequent tender. The totals keep Items and unconverted currencies separate. With more than ten tenders, expand **Other** to see each remaining total and select one for the charts.

### Start with everyday services

The first time the active GM opens the Ledger, **Import now** previews the starter catalog. **Import later** defers the prompt until another session. **Don’t ask again** hides it for the world. GMs can always return through **Services → Starter catalog**.

Choose the language for the saved entries and review the prices. Use **Generic** with a configured currency that supports both charges and rewards. Check category matches and rename incoming entries if needed. **Import catalog** creates editable entries and a Small jobs RollTable. It sends no invoices. Resume an interrupted import from the same menu. A completed import preserves later edits and deletions.

You can also start empty. The first category you create becomes the default for Custom quotes. Without categories, Custom quotes work uncategorized.

### Compose a transaction

**Guided** opens by default, including after upgrading. Select **Full form** to see the whole draft at once. Switch back at any time to continue step by step. Ledger remembers your last choice for new Compose panes in this world. Each open pane keeps its own draft and view.

Start a **Custom quote** and choose **Charge** for a bill, **Reward** for a gift or **Exchange** for both. Enter a name and optionally choose a category. For a **Service quote**, browse the catalog and choose a Service, Place and variation as needed. You can rename this transaction without changing the catalog.

In **Recipients**, select Actors on the user cards or load a saved list. Choose **My default list** to load eligible recipients automatically in new quotes. Each GM chooses a default independently. **Show only selected recipients** filters the view without changing your selection. Saving the list shares that view with other GMs.

For a Service, add a Number input named `nights` and enter `5 * @nights` as the amount to charge five coins per night. Use **Edit expression** to try values before applying the formula. You can also use inline roll inputs in prices and rewards. Testing a value does not roll dice.

Enter amounts beside the configured currencies and drop Items into **Price** or **Rewards**. Rewards also accept Active Effects. On a Service quote, edit the prefilled terms for this transaction or use **Restore original price** and **Restore original rewards** to reset each section. Open **Calculations** to check the inputs behind a formula. Amounts marked ≈ use average rolls until delivery.

In **Guided**, add an optional message and header image on **Presentation**, then choose the timing and player alert on **Delivery**. In **Review**, switch between recipients to check what each player will see. You can return to an earlier step to make changes before sending or scheduling.

Send immediately, schedule one delivery, or set up repeats using the world calendar. The first invoice can go out now and later invoices can use a different time. Choose weekdays, a monthly day or a custom interval. Set an installment count to see the final invoice date. Worlds without a supported time provider can still send immediately.

To drag items from Foundry’s Items directory into a transaction, use **Leave room for the Foundry sidebar** in the ledger’s window header.

## Supported systems and calendars

Ledger uses the [minimum tested versions](scripts/infrastructure/systems/compatibility.js) for its built-in adapters on Foundry 14. Later releases can use the same adapters when the required APIs are available.

| System or module | Minimum | Currency | Game time |
| --- | --- | --- | --- |
| D&D 5e | 6.1.2 | Configured Actor currencies | System calendar |
| Pathfinder 2e | 8.6.1 | Platinum, gold, silver and copper | World clock |
| Starfinder 2e | 1.7.2 | Credits on credsticks and UPB stacks | World clock |
| The Witcher TRPG | v14.2.1 | Crown and regional currencies | Use a calendar provider |
| Calendaria | 1.4.11 | Uses the system’s currencies | Active calendar and optional linked notes |
| Simple Calendar Reborn | 2.6.1 | Uses the system’s currencies | Active calendar synchronized with Foundry |
| Simple Timekeeping & Calendar | 3.1.0 | Uses the system’s currencies | Foundry World Calendar |
| Mini Calendar | 11.0.2 | Uses the system’s currencies | Foundry World Calendar |

Starfinder uses whole units and reports in Credits by default. One UPB has the value of one Credit. Choose exact payment to require a specific currency. Spending the last Credit leaves the empty credstick on the Actor. Rewards create native currency Items. The starter catalog can use either currency with its single-currency prices.

Saved currency settings take precedence. Worlds without a compatible system adapter can still use custom currencies. Automatic game time tries Calendaria, Simple Calendar Reborn, the active system and then registered providers. A missing explicitly selected clock leaves new events with real time only.

To use **Simple Calendar Reborn**, allow players to view its calendar and choose **Mixed**, **Third Party** or **Self** in Reborn. Ledger reads the date and time when the two clocks agree. **None** disconnects the calendar. Select Reborn explicitly in Ledger’s **Game-time provider** setting to prevent automatic fallback to another clock. Select the system clock explicitly to keep existing system schedules running when enabling Reborn.

History keeps the displayed date even after switching calendars. Statistics and scheduling require reversible dates. Reborn calendars with offset day numbers, duplicate month names or months that disappear in some years support timestamps only. Schedules wait when the calendar, epoch or time units change. Ledger leaves Reborn’s clock and notes untouched.

### Foundry World Calendar

Enable **Simple Timekeeping** or **Mini Calendar** in your world, one at a time. Both replace Foundry’s calendar class. In **Game Settings → Adventurer’s Ledger → Game-time provider**, choose **Foundry World Calendar** and save. This choice is opt-in. Automatic keeps its existing priority.

Allow players to see the exact date and time in Simple Timekeeping, or leave both the calendar and HUD visible to players in Mini Calendar. Ledger shares issued timestamps with recipients, so this provider becomes unavailable if those details are restricted. Saved dates stay as issued.

Ledger reads the active world calendar for invoices, History, Statistics and schedules. The date wheel uses each year’s months, including leap-only festivals such as Shieldmeet. Mini Calendar’s Pathfinder synchronization supplies the epoch. Schedules wait if their original clock is unavailable or its rules change. Ledger does not set the clock, change player permissions or write calendar notes.

## Organizing the code

Start with the capability that owns the behavior. For example, a rule that ranks tenders in Statistics belongs with Statistics. A rule that identifies a tender for any caller belongs with currencies.

1. **Choose the owner.** Group rules and application services under `scripts/domains/<domain>/<capability>/`. Use `catalog`, `transactions`, `currencies`, `reporting`, `scheduling`, `calendar` or `notifications`. Issued invoices belong to `transactions/invoices`. Store invoice data through `scripts/infrastructure/persistence/`. Use lowercase, hyphenated names and the same vocabulary in tests, UI, templates and styles. Add another level when it separates a distinct responsibility with several files. Leave small, cohesive areas flat.
2. **Keep the rules independent.** Put pure feature rules in `*-core.js`. A `*-service.js` coordinates those rules using dependencies supplied by its caller. Keep adapters under `scripts/infrastructure/` in `foundry/`, `persistence/` or `systems/`. Inject their operations into services. Keep rendering and events in `scripts/ui/` and compose the parts in `scripts/runtime/`.
3. **Coordinate workflows per host.** Use a controller for actions that span asynchronous reads or multiple views. In [Statistics](scripts/runtime/statistics-runtime.js), each pane or dialog gets its own [controller](scripts/controllers/statistics-controller.js). A shared [service](scripts/domains/reporting/statistics/statistics-service.js) limits data to the viewer before [domain rules](scripts/domains/reporting/statistics/statistics-report-core.js) build the report. The [Foundry adapter](scripts/infrastructure/foundry/foundry-statistics.js) supplies the viewer and report settings. The [view](scripts/ui/statistics/statistics.js) owns focus and layout. Keep simple queries direct and make writes explicit.
4. **Import the smallest contract.** Use explicit relative ES module paths with `.js`. Import named operations from their owner. Keep private helpers local, avoid catch-all exports and keep dependencies one-way. [Shared core](scripts/core/) depends only on itself.
5. **Share a rule when callers agree.** Check inputs, units, permissions, failure cases and saved versions first. Keep common behavior with its domain owner. Promote a pure function to shared core only when independent features need it and it has no feature dependencies. Test the common rule and each caller’s distinct behavior.
6. **Move one capability at a time.** Separate path changes from behavior changes. Update consumers, tests and links together. Preserve the [public API](scripts/runtime/register-module.js), stored records and permissions. Run `npm ci`, `npm run check` and `npm run build` and verify affected workflows from the packaged module in disposable worlds.

### Starter catalog

[Catalog runtime](scripts/runtime/catalog-runtime.js) connects the [Starter service](scripts/domains/catalog/starter/starter-service.js) to the [Foundry repository](scripts/infrastructure/foundry/catalog/foundry-starter.js). The review uses [preset pricing](scripts/domains/catalog/starter/preset-core.js) and [name matching](scripts/domains/catalog/starter/review-core.js) without writing records. Under the world lock the service checks the current catalog and currency choices, saves reserved IDs before creation and records each completed entry. Reopening an interrupted import reuses those IDs and preserves edits to existing records.

### Calendar

[Calendar runtime](scripts/runtime/calendar-runtime.js) connects the [provider registry](scripts/infrastructure/systems/calendar/providers.js) to one [game-time service](scripts/domains/calendar/game-time-service.js) per client. A provider can record a timestamp without supporting date arithmetic. History looks up a saved provider and calendar together. Scheduling also needs a stable clock identity and minute units.

History and Statistics share a [range controller](scripts/controllers/calendar-controller.js) and [date editor](scripts/ui/calendar/range-editor.js). Keep calendar arithmetic in [Calendar](scripts/domains/calendar/), report presets and custom bounds in [Reporting](scripts/domains/reporting/report-ranges-core.js), and chart density in [Statistics](scripts/domains/reporting/statistics/statistics-intervals-core.js).

### Scheduling

[Scheduling runtime](scripts/runtime/scheduling-runtime.js) supplies the same live Calendar lookup to Compose, Schedules and shared delivery. [Scheduling](scripts/domains/scheduling/) resolves a draft in world seconds, calculates installments, and preserves each revision. [The occurrence service](scripts/domains/scheduling/occurrence-service.js) checks the active GM, the saved clock and the current due time under the series lock. [Transaction issuance](scripts/domains/transactions/issuance/issuance-service.js) creates records, pins the occurrence revision and delivers each recipient’s invoice. A retry uses the original occurrence and recipient keys.

Each [Schedules pane](scripts/ui/scheduling/schedules.js) gets a [controller](scripts/controllers/scheduling-controller.js). Keep the [GM query](scripts/domains/scheduling/schedule-query-service.js) read-only. [Commands](scripts/domains/scheduling/schedule-service.js) recheck the saved record before applying edits. Save and cancel commit a revision before synchronizing calendar notes and private notifications.

### Transactions

[Quote preparation](scripts/domains/transactions/quotes/quote-service.js) resolves current terms, currency revisions and reward sources without writing or rolling. Issue checks the preview again. [Delivery](scripts/domains/transactions/issuance/issuance-delivery-service.js) reuses the saved recipient and occurrence keys on retry.

Each [individual invoice](scripts/ui/individual/) has a [response controller](scripts/controllers/invoice-response-controller.js). A successful submission confirms that the player sent a private message. The active GM routes live and replayed messages through the same [invoice service](scripts/domains/transactions/invoices/invoice-service.js). It checks the recipient, current ownership and retry key under the Actor lock. [Settlement](scripts/domains/transactions/settlement/invoice-payment.js) records each confirmed write so recovery can finish a completed payment without repeating the debit.

### History

[History runtime](scripts/runtime/history-runtime.js) connects the manager and `openHistory()` to a [read service](scripts/domains/reporting/history/history-service.js). Each [History or Pending view](scripts/ui/history/history.js) has its own [controller](scripts/controllers/history-controller.js). Scope the records to the current viewer before selecting participants, grouping occurrences or computing totals. Only GM History loads the [delivery roster](scripts/infrastructure/foundry/foundry-history-roster.js). Keep the complete occurrence for group actions when a filter narrows the displayed recipients.

[Shared reporting](scripts/domains/reporting/shared-reports-core.js) matches confirmed writes to the permitted Actors. [History](scripts/domains/reporting/history/shared-history-core.js) shows the final split of a paid quote even if the settlement date is missing. [Statistics](scripts/domains/reporting/statistics/statistics-core.js) requires a timestamp on the selected clock. A refresh never issues, retries or settles an invoice. [Delivery retry](scripts/domains/transactions/issuance/history-retry-service.js) reloads the entry and uses transaction issuance to recheck authority and the original recipient keys.

### Notifications

[Notifications runtime](scripts/runtime/notifications-runtime.js) connects journal and chat hooks to a [delivery service](scripts/domains/notifications/arrival-service.js) for the current viewer. The [arrival controller](scripts/controllers/arrival-controller.js) groups invoices by send and recipient. Only the originating GM whispers. Players receive one alert for a group and catch up from the latest addressed notice. Opening a link checks Pending again. An alert receipt records delivery separately from a view or payment.

Each [reminder dialog](scripts/ui/notifications/reminder-form.js) and its review page share a [controller](scripts/controllers/reminder-controller.js). A mass retry keeps the original reminder ID and sends only to unfinished recipients. [Notifications](scripts/domains/notifications/reminder-service.js) resolves the message against current terms and timestamps. [Individual transactions](scripts/domains/transactions/invoices/record-reminder-service.js) recheck the active GM and append the event under the Actor lock. Shared transactions recheck the revision, owners and outstanding tasks under the issuance lock.

### Currencies

[Currency runtime](scripts/runtime/currencies-runtime.js) registers the two existing settings and supplies each GM pane with a [controller](scripts/controllers/currencies-controller.js). The [settings service](scripts/domains/currencies/currency-service.js) checks the GM and current draft before writing through the [Foundry repository](scripts/infrastructure/foundry/currency-repository.js). The [editor](scripts/ui/currencies/currency-editor.js) keeps drafts, validation and focus local. Its split preview uses temporary balances.

[Tenders](scripts/domains/currencies/tenders/) identify storage, validate paths and preserve saved selectors. [Conversion](scripts/domains/currencies/conversion/) shares [exact ratios](scripts/domains/currencies/conversion/rates-core.js) between payment and reporting. [Wallets](scripts/domains/currencies/wallets/) plan spendable amounts, change and receipts. Transactions still decide when to issue and settle. Use the issued exchange for payment, and current reporting rates for display.

### Readable JavaScript

Keep related declarations together. Leave one blank line between a declaration group and the statements around it, before a standalone `return` that follows another statement, and between function declarations. Keep a single return or a short guard compact. Use `npm run lint -- --fix` to apply the spacing rules in migrated areas and `npm run check` to verify them. Extend the [ESLint scope](eslint.config.mjs) when moving a capability.

Give shared choices and limits one name at their owner. Use `UPPER_SNAKE_CASE` for fixed values and frozen objects with named members for closed sets of strings. For example, [report ranges](scripts/domains/reporting/report-options-core.js) describe the selected date window, while [timeline periods](scripts/domains/reporting/statistics/statistics-filters-core.js) describe chart buckets. Keep the serialized values stable. Leave one-off strings and localization keys close to their use.

## Adding support for a game system

Ledger is system agnostic. Keep each system’s IDs, configuration, document paths and special rules inside its adapter. Shared services, calculations, templates and UI consume capabilities and plain data. For example, a payment checks whether a coin is eligible for conversion. Its name and the active game system have no bearing on that decision.

1. Find the registry for the feature. Resolve the system at the Foundry boundary and keep a generic fallback for worlds without a registered adapter.
2. Implement the same object shape as the other providers in a native ES module. Document required methods, optional capabilities and fallback behavior beside the registry. A factory returning plain objects is enough to implement this contract.
3. Register the provider once. If a capability is missing, keep independent features available and decline operations that cannot be validated safely.
4. Test the same behavior with the new provider and the generic fallback. Include missing capabilities, explicit GM overrides and existing saves. Exercise document writes through the public workflow in a disposable Foundry world.

### Example currency provider

For a system with a numeric Actor field at `system.purse.marks`, a provider could return this record. The example uses the system’s own localization key.

```js
export function exampleCurrencies() {
  const label = game.i18n.localize("EXAMPLE.Mark");
  return [
    {
      definition: { kind: "actor", path: "system.purse.marks", label },
      reference: true,
      rate: "1",
      visible: true,
      excluded: false,
    },
  ];
}
```

Import the function in the [currency registry](scripts/infrastructure/systems/currencies/currency-system.js) and add `["example", { currencies: exampleCurrencies }]` to its `systems` map. Replace `example` with the system’s manifest ID. The registry calls the provider when Foundry is ready to supply its data. Consumers use `currencySystem().definitions` for defaults and `currencySystem().currency(tender)` for a single coin. [Tender identity](scripts/domains/currencies/tenders/tender-core.js) uses storage and matching fields, so changing a translated label keeps the same coin.

The [providers](scripts/infrastructure/systems/currencies/) translate Actor storage, Item stacks, source UUIDs and icons. A source UUID identifies a grant. A normal Item charge can use the same source as a currency. Check the issued line’s unit and match before exchanging it. Keep the saved `pf2eCoin` selector readable even if the provider is unavailable. See the [provider tests](tests/infrastructure/systems/currencies/).

Preserve explicit GM settings, including `false`. Use the terms captured when an invoice was issued for settlement and History. See the [conversion and override tests](tests/domains/transactions/shared/split/conversion-preview.test.js) and [custom euro tests](tests/domains/currencies/wallets/custom-euro.test.js) for a system with GM-defined currencies.
