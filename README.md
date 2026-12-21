# TradeLog Local

**Turn a chart screenshot into a trade journal you can actually review and learn from.**

TradeLog is a local browser-based trading journal for traders and strategy testers who want more than a spreadsheet of wins and losses. Save an execution with its chart, entry time, direction, setup, outcome and notes; then review the same records across calendar, statistics and portfolio views. Your journal starts empty, stays on your device, and does not connect to a brokerage.

[Try screenshot OCR](#try-screenshot-ocr) · [Get started](#getting-started) · [Back up your journal](#save-and-back-up-your-journal)

## Screenshot OCR: from chart to journal

Capture a supported XAUUSD chart and paste it into **Log Execution**, or upload an image file. TradeLog processes it locally with Tesseract OCR, using visible marker labels and chart layout cues to identify supported details. The extracted values remain editable before you save.

![TradeLog execution form showing the historical XAUUSD candlestick chart with a red marker and the OCR-filled entry date 04/03/22 and entry time 02:00](docs/ocr-chart-preview.png)

*Actual TradeLog UI and successful OCR result. The chart uses real historical hourly XAU/USD candles from 3–4 March 2022; the red marker is an added annotation for the OCR demonstration. The dataset does not document its timezone; the app's displayed local timezone is illustrative. Other journal fields and results are fictional examples, not evidence of a real execution.*

The demonstrated SNR workflow reads the exact rightmost red marker timestamp. The OCR pipeline supports other fields and layouts when the required labels and position cues are visible; unclear values must be reviewed manually. No external OCR API or account is needed.

### Review the chart with the original journal entry

Open a saved execution to inspect its screenshot alongside its recorded outcome, direction, timeframe, risk/reward and notes. Filter executions to focus on specific setups or conditions, and edit entries as your review develops.

![Saved execution detail with the historical chart and fictional journal metrics](docs/historical-execution.png)

### Compare outcomes instead of relying on individual trades

The **Analytics Matrix** filters recorded executions by instrument, grade, trend and setup category, then recalculates the performance metrics for the selected group. For XAUUSD SNR, the risk/reward comparison shows how different fixed exit targets would have affected that journal under the supported assumptions.

![Analytics Matrix showing filters, calculated metrics and risk/reward scenario comparison for a fictional sample journal](docs/analytics-example.png)

*Actual app view using 16 fictional example trades. The returns and risk/reward comparisons are illustrative, not actual trading results or forecasts.*

### See daily and weekly performance at a glance

The **P&L Calendar** groups the recorded executions by trading day, with daily and weekly totals. Click a day to review its individual trades.

![P&L Calendar with daily and weekly totals calculated from the same fictional journal](docs/calendar-example.png)

Use separate local portfolios to keep strategies or research sessions apart. Customise labels, filter executions and import or export journal entries as CSV. The **Global Overview** summarizes results across the saved portfolios.

The dashboard calculates results from the entries and settings you provide. It is a review tool, not a trading signal or live execution platform.

## Engineering highlights

**Stack:** React · TypeScript · Tesseract.js · Vite · browser-local storage

| Challenge | Implementation |
| --- | --- |
| Converting a screenshot into structured data | Local OCR combines text recognition with marker colour and position; a cropped second pass handles difficult labels. Unreadable timestamps are flagged for review. |
| Making performance comparisons consistent | A shared calculation layer derives results from recorded executions and strategy settings, supporting filtered risk/reward comparisons without altering the original trades. |
| Avoiding external dependencies during review | OCR model files and the journal run locally after installation; the included historical chart makes extraction reproducible without a trading account. |

The verified example reads **04/03/22 02:00** from the historical chart. Parsing and calculation tests and a real browser OCR run passed; the sample journal outcomes are fictional.

## Getting started

You need [Node.js](https://nodejs.org/) 22.13 or newer and an internet connection for the first setup. Node.js includes npm, which installs the app's dependencies.

1. Install Node.js from the official website.
2. On this GitHub page, select **Code → Download ZIP**. Extract the ZIP and open the folder containing `package.json`.
3. Open a terminal in that folder. On Windows, click the File Explorer address bar, type `cmd` and press Enter. On macOS or Linux, open Terminal, type `cd` followed by a space, drag the folder into Terminal and press Enter.
4. Install the dependencies, including the English OCR model. Wait until this command finishes.

   ```sh
   npm ci
   ```

5. Build the dashboard for local use, then start it. Run each command in order.

   ```sh
   npm run build
   npm run preview
   ```

6. Open [http://127.0.0.1:4173](http://127.0.0.1:4173) in your browser. The dashboard will open with the empty **Local Journal** portfolio.

The dashboard and OCR can run offline after setup. Keep the terminal running while you use TradeLog. To close it, press **Ctrl+C** in the terminal. The next time you open the app, run `npm run preview` from the same folder and open the same browser address.

## Try screenshot OCR

1. Find `xauusd-historical.png` in the project's `examples` folder, or download the [historical chart](examples/xauusd-historical.png). Its added red marker reads **4 March 2022 at 02:00**. The provided [source data and attribution](examples/HISTORICAL-DATA.md) explain the candle data and annotation.
2. In the default **Local Journal** portfolio, select **Log Execution**. Click **Choose or drop a screenshot** and select the example image. The OCR scan runs in your browser and fills supported fields such as the entry date and time.
3. Check that the date and time match the chart. For this example, choose **Long** for Type, **Bull** for Trend, **Win** for Outcome, **SBR** for Confirmation and **1R** for Max RR Reached. The historical dataset does not specify a timezone; treat the displayed timestamp as the source's clock time. These are example trade details. In your own journal, enter the actual values from your trade.
4. Select **Log Execution** at the bottom of the form to save. Open **Executions** to review or edit the trade, then visit **Performance** or **Calendar** to see how it affects the journal.

If OCR cannot read a marker, it flags the field for you to correct. You can also log a trade by filling in the form manually.

**Paste a Windows snip.** Press **Win+Shift+S**, select the chart area, then return to the open **Log Execution** form and press **Ctrl+V**. A pasted image uses the same OCR scan as a file upload.

Supported files are PNG, JPEG and WebP up to 10 MB and 16 megapixels. Screenshot OCR is designed for supported XAUUSD chart layouts with visible chart markers. Other layouts may need manual entry.

## Save and back up your journal

The browser stores trades, settings and reduced screenshot previews on your device for this local address. There is no sign-in, cloud database or sync connection. Use the same browser profile and port each time you open TradeLog. A portfolio is an organisational tool inside the journal.

1. To back up your trades, choose the portfolio you want to save and open **Settings → Export CSV Data**. Save the downloaded CSV file somewhere safe. Repeat for your other portfolios if needed.
2. Keep your original screenshot files separately. Clearing site data or closing a private browser window can erase the local journal.
3. To import a backup, select **Executions → Import Data** in the destination portfolio, paste the CSV contents into the import form, review the preview and confirm the import.

CSV imports can include embedded raster previews. External image links are ignored. CSV imports recover trade entries, and some portfolio settings require manual setup in the destination journal.

## Implementation and checks

- The [OCR pipeline](src/lib/ocrExtract.ts) combines text recognition with colour and position cues. It crops a marker label for a second pass when the initial scan cannot read it.
- The [local journal](src/context/TradeContext.tsx) stores settings and trades together. It scopes the execution list to the active portfolio and uses a resized preview to reduce storage use.
- Run `npm test` to check marker parsing, strategy and portfolio defaults, and trade calculations. Run `npm run build` to type-check and build the app. Developers can use `npm run dev` while working on the source. Stop the preview server first so both modes can use the same local address and browser storage.
