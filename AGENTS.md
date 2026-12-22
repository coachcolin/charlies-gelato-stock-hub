<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.
<!-- LOVABLE:END -->

- Stock has two units: trays (`flavours.stock_qty`) and tubs (`flavours.tub_qty`); movements/wholesale lines carry `unit`, and `apply_stock_movements` routes by unit. Why: one flavour is stocked in both sizes and each needs its own history.
- Per-freezer stock lives in `freezer_stock` (flavour × freezer, trays + tubs); `apply_stock_movements` updates freezer rows and flavour totals (transfers change only freezer rows). Stock takes collect recoverable device-local counts for every freezer, then `overall_stock_take` atomically replaces freezer counts and overall totals, verifies reviewed totals have not changed, and logs only overall differences. Why: freezer attribution is approximate and only combined stock discrepancies should affect review and history.
- Voice capture and checkpoints use complete PCM WAV files via `voice-audio`; long takes are transcribed sequentially in complete segments, and failed/interrupted audio remains saved until explicitly applied or discarded. Why: fragmented mobile recordings can be rejected as corrupt and must not lose staff counts.
- Production creation, item edits, completion, untick (reversed as `adjustment`) and closure use transactional database RPCs; completion locks the report/item and is idempotent. Why: retries or concurrent staff must never double-add stock or leave partial plans.
- Unstarted production selections recover from device storage; started reports and edits are shared database records read with their nested items. Why: leaving the page must preserve progress without mixing partial reads.
- Production flavour search includes unfinished items from other days and edits their existing row when reassigned. Why: a flavour already planned elsewhere must not disappear from search or be duplicated.
- Soft freezer collections use shared order/item records and transactional start/collect/untick RPCs; collection locks the order and is idempotent, with no stock deduction at creation. Ticking a line deducts its stock, unticking restores it (and reopens a completed order unless another active collection of the same kind exists). Why: staff can correct mistakes mid-collection, reopen unfinished collections, and retries must not deduct stock twice.
- Shared collections carry a `kind` (`soft`, `tub`, or `restaurant`); one active order is allowed per kind, tub orders reject trays, and restaurant creation requires an account name via `start_restaurant_order`. Why: collection jobs stay independent while restaurant sales cannot fall into the shop account.
- Restaurant collection ticks use account-labelled sales; unticking restores stock and retires the original sale as an adjustment in the same transaction. Why: retries and re-ticks must not inflate restaurant sales, without changing existing freezer reporting semantics.
- Single-freezer stock takes (`single_freezer_stock_take`) change only the typed freezer counts and shift overall totals by the difference. Why: staff sometimes count one freezer or one unit without touching the rest.
- Wholesale imports save `source_name`; staff corrections atomically save `flavour_aliases` keyed by `aliasKey` (keeps gelato/sorbetto), ahead of own-name, exact, same-words, typo and contained matching. Why: confirmed wording sticks without merging gelato and sorbetto.
- Stock corrections use movement kind `adjustment` via `/correct`; sales and usage only count `removal`/`wholesale`. Why: fixing mistakes must not inflate sales.
- Stock-take variance reports always show overall totals (was/now/change), converting single-freezer results client-side via `totalVariances`. Why: only combined stock matters to staff.
- Soft/tub freezer orders store the starter's name (`staff_name`, required by `start_soft_freezer_order`); past orders are reviewed at `/freezer-orders`. Why: management reviews who did each order.
- Home report navigation goes through `/report-menu`, preserving `/reports` and `/freezer-orders` as separate report pages. Why: staff choose a report type from one home entry without breaking existing report links.
- Tray and tub stock takes (`/tray-stock-take`, `/tub-stock-take` via `TotalStockTake`; `total_tray_stock_take`/`total_tub_stock_take`) ignore freezers: counted flavours' tub totals become the count, voice notes add up per flavour and repeats are flagged; uncounted flavours keep stock. Why: staff count total tubs, and freezer records drifted.
- Sales Reports label each sale by flavour id (current name; retired flavours keep their latest recorded name) and merge account names case-insensitively, via `flavourLabels`/`accountLabels` in `src/lib/sales.ts`. Why: movements store the name at the time, so renames and typing differences split one flavour or account into several lines.
- Sales Reports offer Mon–Sun "This week"/"Last week" (`weekBounds`). Why: a rolling week can hold two weekly wholesale orders.
- Remove Stock logs kind `adjustment` for "Stock adjustment" or adjustment-style names (`isAdjustmentAccount`). Why: adjustments are never sales.
- Growing lists are read in pages (`fetchAllPages`); orders load with nested lines. Why: flat reads stop at 1,000 rows.
