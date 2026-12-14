# Everyday services

The [preset](preset.json) supplies the portable catalog imported through Services → Starter catalog. Text lives in [English](lang/en.json), [Russian](lang/ru.json) and [Ukrainian](lang/uk.json). All images reference Foundry core.

## What goes into a world

The preset supplies all six categories. In an empty world create General first so it becomes the default for Custom quotes. In populated worlds reuse confirmed matches, including renamed legacy categories, and create the rest. Preserve existing artwork and the current default.

| Category | Services | Variations |
| --- | --- | --- |
| Lodging | Overnight stay, Weekly upkeep | Shared room, Private room |
| Food and drink | Hot meal, Quick snack, Mug of ale | Hearty supper, Sharing platter, Glass of wine, Bottle of wine, Measure of spirits |
| Transport | Stabling, Coach fare, Ferry crossing, Road toll, Freight crossing | |
| Deliveries | Local messenger, Courier pay | Parcel delivery, Brokered delivery |
| Hired services | Day hire, Healer visit, Minor repairs, Cold bath, Laundry, Barber’s shave | Local guide, Hot bath, Haircut, Haircut and beard trim |
| General | Odd job payout | |

Use any service on its own. Five optional place selections make common combinations easy to find. They are ordinary editable places. Rename them for the campaign if individual locations matter for reporting.

| Place | What to try |
| --- | --- |
| Tavern | Order snacks, a meal or drinks. Draw a small job and issue the payout on completion. |
| Inn | Choose a shared sleeping spot, a bed or a private room. Offer baths, laundry and barber services. The kitchen has different soups and charges extra for room service. |
| Coaching stable | Board a mount, book a seat, send a letter or hire help. |
| Ferry landing | Charge per passenger or per crate. The dock pays couriers a premium. |
| Guild hall | Hire a guide, send a parcel or pay a courier. Brokered delivery charges a fee before releasing the reward. |

Healer visits and repairs are intentionally independent of places. Quotes record money only. They do not restore health or change inventory. The optional job draw provides a prompt, not quest tracking. No actors, named locations, inventory, effects, schedules or transactions are created by the preset.

## Billing choices

- Each recipient owes the full quoted amount. Bill a shared room once. Select each traveler for an individual fare. Weekly upkeep replaces separate lodging and meals for that period. Schedule it only when appropriate for the world's calendar.
- Coach fare covers five miles between towns. A ferry crossing is a short trip. A messenger handles one local errand. Edit longer journeys on the quote. Freight uses the number of crates directly at one unit each.
- The three overnight options use `expressionFrom` to select a nightly rate times `@nights` from the chosen profile. For example, three nights at the standard D&D rate cost 15 sp.
- The generic price list uses one GM-selected currency. The Witcher list suggests crowns. D&D and PF2e use specific coin denominations so inexpensive services remain affordable. Resolve each slot against configured currencies by identity. If a slot is missing, offer the complete generic list instead of treating gold, silver and copper as interchangeable. Check reward eligibility before writing.
- All amounts are editable starting points. Prices are per listed unit. No automatic exchange, level scaling, change-making or claim of campaign balance is implied.

## Pricing notes

The selection reflects recurring table situations and overlap between books. It is not a measured popularity ranking. The descriptions, tasks and combinations are original. No book excerpts or assets belong in the preset.

| Profile | Reference and interpretation |
| --- | --- |
| D&D 5e | 2024 Player’s Handbook, supplied Russian edition, pp. 220–221. Modest and comfortable stays, food allowances, drinks, upkeep, tolls, mount care and hire rates informed the amounts. Weekly upkeep uses seven modest days. Coach fare uses five miles. A local letter assumes one mile. |
| PF2e | GM Core p. 50 covers downtime and points to Player Core p. 294 for short stays. Weekly upkeep uses the comfortable rate. Cross-checked beds, meals, drinks, stabling, toll and coach fare against the [remastered equipment reference](https://pf2orc.d20pfsrd.com/rules/home/player-rules/equipment/). |
| The Witcher TRPG | Core v1.35 p. 93. Room and meal tiers, drinks, stabling, travel, messenger, toll, hire and professional fees informed the amounts. A five-mile coach ride and minor repair are approximations of broader services. |
| Generic | Relative prices designed for a single integer currency. No system assumptions. |

Treat all payouts, fees, freight, ferry crossings, parcels and local overrides as house prices. Other estimates include PF2e supper and messenger, Witcher weekly upkeep and guide, and D&D and PF2e healer visits and repairs. Review the prices and translations before shipping.

The shared room is a budget spot with bedding supplied by the traveler. Prices approximate a low-cost stay in each system. The Witcher bath and laundry rates follow p. 93. Barber services, snacks, drinks by the glass and other systems’ personal care prices are estimates.

## How the importer reads the preset

IDs are local keys. Each entity uses its key for its name. Descriptions, choices and table results reference language keys. Resolve all text once in the chosen language, preserving input tokens. Resolve category names and descriptions from the preset dictionaries. Technical input identifiers remain stable and may be visible in the current editor.

Price rows pair an amount or dice expression with a currency slot. A service price or reward points to a row. A parameter reference uses the resolved input and only takes the denomination from that row. Roll the odd job payment once and reuse the result in its text and reward. The four task results have equal weight.

Omitted fields inherit. Apply service, place, variation, then local variation terms. Resolve choice overrides separately using the existing input priority. Save variations inside services and links inside places. Map the table, categories, services and inline references to fresh IDs. Track imported IDs so repeated imports preserve edits and avoid duplicates. Never issue transactions on import.
