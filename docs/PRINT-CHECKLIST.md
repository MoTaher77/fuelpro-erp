# PRINT-CHECKLIST — what only the owner can check (laptop Chrome, the thermal printer)

Cloud checks (`node scripts/print-check.js`) cover: page size, «page X of Y», fonts embedded in the PDF, nothing wider than the page,
time to print. They run Chromium in a container — not your Chrome, not your printer driver. Please tick these on the laptop:

## Chrome on the laptop (version 131 or newer: `chrome://version`)
- [ ] Customer statement → «طباعة / حفظ PDF»: the preview shows «صفحة 1 من N» at the bottom of every page.
- [ ] In the print dialog, «More settings → Headers and footers» is **off** (Chrome's own header/footer would overlap ours).
- [ ] Titles in Noto Naskh (formal), table text in IBM Plex Sans Arabic — not Arial/Tahoma. Save as PDF and open «Document properties → Fonts» if unsure.
- [ ] A long statement (2+ pages): the column titles repeat on each page; no row, total, «balance in words» box or signature block is cut between pages.
- [ ] Journal book: an entry (its 2–4 lines) never splits across two pages.
- [ ] Print once in **black and white** («Color: Black and white»): everything is still readable; the closing-balance box stays readable.

## Thermal printer (80 mm, then 58 mm if you have one)
- [ ] Sales → a sale → «فاتورة»: the paper is cut right after the receipt (the page is exactly as long as the receipt).
- [ ] Margins: nothing touches the edge; the right and left edges of the text are about 2–3 mm from the paper edge.
- [ ] 58 mm: «التفضيلات» → «ورق الإيصال» → 58 مم, save, print again. The logo on receipts is off unless «الشعار في الإيصال» is ticked.
- [ ] A voided sale: the receipt shows the «ملغى / VOID» stamp and the struck-through amounts.
- [ ] The QR scans on your phone (it holds the receipt number, time and total).

Tell Claude what failed (a photo is enough); it goes into `docs/KNOWN-ISSUES.md` (KI-07).

## Phase 2 (0.33): every other document
- [ ] Daily report, boxes report, collections, a receipt voucher, a journal entry, financial statements, a shift, sales register, purchases, payroll: each shows the same head, «صفحة X من Y», and nothing cut at the edges.
- [ ] Sales register and collections print **landscape** by themselves (11+ columns).
- [ ] If your printer only has A5 paper: Chrome shrinks the A4 page to fit; the wide registers are small but complete. Tell Claude if A5 should become a real paper choice.

## 0.42 vouchers and entries (laptop Chrome + your printer)
- [ ] «السندات» → a voucher → «طباعة / حفظ PDF»: two pages — «الأصل» and «نسخة» (with the large outlined watermark). If you want only the original, choose «Pages: 1» in the print dialog.
- [ ] Four signature lines (أعدّه، المحاسب، الدافع أو المستلم، اعتماد المدير) and the dashed stamp circle are all on the page, not pushed to a new one.
- [ ] A voided voucher: the black diagonal «ملغى / VOID» box shows the reason and the date and stays readable in black-and-white.
- [ ] A journal entry document (القيود → طباعة): debit and credit totals equal, amount in words, four signatures and the stamp.
- [ ] On the screen: press «?» — the list of keyboard shortcuts opens; Esc closes it. Ctrl+P on a voucher opens its print.

