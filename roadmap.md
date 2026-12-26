# Soft freezer collection
- [x] Preserve initial ordering and add a recoverable shared collection checklist.
- [x] Deduct each collected line atomically, once only.
- [x] Verify real creation, collection, retry safety, fresh phone reopening and final completion; restore all test stock and remove test sales.

# Overall stock take
- [x] Collect all freezer counts before a single overall review.
- [x] Save combined stock take atomically and show total variance.
- [x] Test combined counts, missing stock checks, and saving. Phone browser verified review and reload recovery; real database saving verified in a rolled-back test without changing stock.

# Production plan reliability
- [x] Reproduce disappearing drafts and unsaved daily edits.
- [x] Make creation and stock completion atomic; preserve drafts and daily edits.
- [x] Test a real multi-day plan through creation, fresh visits, edits and completion without leaving test stock additions.
- [x] Confirm saved results and report remaining limitations: fresh visits simulated later days; no overnight elapsed-time test. Drafts recover on the same device; started reports are shared.

# Production report daily totals and printing
- [x] Show a large tray total below each day's plan and report.
- [x] Print each day separately with its own heading and daily total; verified the saved five-day report produces five A4 pages and totals on tablet/phone without changing stock.

# Wholesale matching and editing
- [x] Remember each imported product name and staff flavour correction, then use that confirmed match on future uploads; verified a real correction and fresh upload, with practice data removed and no stock sent.
- [x] Prioritise exact flavour names and leave ambiguous imports unmatched; seven matching/parser tests pass including Coffee versus Coffee and Walnut.
- [x] Allow changing any matched flavour and adding/removing lines on active orders; prevent sending unresolved lines.
- [x] Verified real CSV import, corrections, tray quantity edits, tub additions, removals and reload persistence; practice order deleted without sending or deducting stock.
# Restaurant orders
- [x] Add restaurant ordering with voice/manual quantities and the shared editable collection checklist; voice reuses the existing recorder and was not newly recorded in testing.
- [x] Save restaurant names and attribute collected sales to that account, with safe retries and unticking.
- [x] Include restaurant orders in saved reports; verified real creation, editing, ticking, unticking, retries, finish with an unticked tub, account sales and phone layout. Practice stock restored and records removed.

# Sales report accuracy
- [x] Subtract soft/tub freezer unticks from reported sales and movement-based flavour rankings.
- [x] Group restaurant purchases under “Restaurant”, never Charlie's Shop; retain individual names in freezer order reports.
- [x] Verified five removals and two unticks now report three trays for 6–13 December; rolling seven days reports two after the 6 December sale ages out. Restaurant grouping checked on screen; no stock changed.
- [x] Sales report audit: totals verified against the records; renamed flavours and differently-typed account names now merge into one line.
- [x] Pineapple Lump "8 instead of 4": records for the last 30 days hold 4 trays (four soft freezer orders) and 4 tubs (one soft freezer order, 23 Nov), all Charlie's Shop; no doubling found. Owner confirmed the 4 tubs were real, so the report's 4 trays + 4 tubs stands.
- [x] Wholesale matching: "Pineapple Lumps"-style plurals now match the full flavour instead of a shorter one inside it; a flavour listed twice in one order is flagged. (The owner meant Cookie Dough, so no pineapple record was changed.)
- [x] Reclassified the 26 Dec Strawberry Gelato 7-tray removal as a stock adjustment without changing stock; Remove Stock now defaults to Stock adjustment, with an explicit account choice required for a sale. Browser-verified the default and switching to Charlie's Shop.
- [x] Stock adjustments never count as sales: the 10 Nov Vanilla 8 trays ("Stock adj") is now an adjustment; Remove Stock has a Stock adjustment choice.
- [x] Charlie Browns Cookie Dough 8 trays "in the past week": the rolling 7 days holds two weekly orders; add This week / Last week periods and show the dates covered.

# Wholesale import shortfall and production untick
- [x] Imported orders showed short or empty (Scrunchy Millers 0, Orewa 5 of 22): orders are now read with their own lines in pages, so the list no longer stops at 1,000 saved lines. All three orders were saved in full; verified 71, 22 and 8 trays on screen.
- [x] A ticked production flavour can be unticked on an open report, taking its stock back out as a correction. Used it to untick the mistaken Strawberry Gelato on day 4 (12 trays back out of stock).
- [x] Wholesale matching now treats "and", "&" and "/" alike, ignores bracketed extras and keeps gelato/sorbetto versions apart; replayed every past uploaded name. Unsent lines for Blackberry/Elderflower, Hazelnut and Strawberry Gelato corrected. Sent order #429 (Strawberry Gelato/Sorbetto swapped, 1 tray each) left as recorded pending the owner.
