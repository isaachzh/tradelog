# TradeLog Local

TradeLog is a browser-based trading journal for recording and reviewing trades. Its built-in OCR (optical character recognition) reads supported chart screenshots and fills in execution details for you to review. The dashboard tracks performance over time, compares exit strategies and shows daily results in a calendar. Your journal starts empty and is stored on your device.

![A fictional TradeLog execution with its chart and recorded fields](docs/fictional-execution.png)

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

1. Find `fictional-chart.png` in the project's `examples` folder, or download the [example chart](examples/fictional-chart.png). Its red marker reads **18 March 2025 at 09:30**.
2. In the default **Local Journal** portfolio, select **Log Execution**. Click **Choose or drop a screenshot** and select the example image. The OCR scan runs in your browser and fills supported fields such as the entry date and time.
3. Check that the date and time match the chart. For this fictional example, choose **Long** for Type, **Bull** for Trend, **Win** for Outcome, **Breakout Pullback** for Confirmation and **2R** for Max RR Reached. These are example trade details. In your own journal, enter the actual values from your trade.
4. Select **Log Execution** at the bottom of the form to save. Open **Executions** to review or edit the trade, then visit **Performance** or **Calendar** to see how it affects the journal.

If OCR cannot read a marker, it flags the field for you to correct. You can also log a trade by filling in the form manually.

**Paste a Windows snip.** Press **Win+Shift+S**, select the chart area, then return to the open **Log Execution** form and press **Ctrl+V**. A pasted image uses the same OCR scan as a file upload.

Supported files are PNG, JPEG and WebP up to 10 MB and 16 megapixels. Screenshot OCR is designed for supported XAUUSD chart layouts with visible chart markers. Other layouts may need manual entry.

| Area | What it does |
| --- | --- |
| **Executions** | Log, edit, filter and bulk import trades. Open a trade to inspect its local screenshot preview. |
| **Overview and Performance** | Review equity, outcomes and statistics, and compare supported exit scenarios in the journal. |
| **Calendar** | Review daily P&L and drill into executions. |
| **Settings** | Manage separate local portfolios and labels, and export trades as CSV. |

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
