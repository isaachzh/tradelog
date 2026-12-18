# TradeLog Local

TradeLog is a browser-based trading journal. It turns supported chart screenshots into editable execution entries and keeps the original Executions, Overview, Performance, Calendar and Settings screens. The local edition starts with an empty journal and opens directly to the dashboard.

![A fictional TradeLog execution with its chart and recorded fields](docs/fictional-execution.png)

## Run locally

On GitHub, choose **Code → Download ZIP** and extract it, or clone the repository. Open a terminal in its folder with Node.js 22.13 or newer installed, then run:

```sh
npm ci
npm run build
npm run preview
```

Open [http://127.0.0.1:4173](http://127.0.0.1:4173) while the preview server is running. The install downloads the dependencies, including Tesseract's English model. After installation, the dashboard and OCR run offline. Press **Ctrl+C** to stop the server. Use `npm run dev` to work on the source. Stop preview first so both modes can share the same address and browser storage.

## Try screenshot OCR

1. Download the [fictional chart](examples/fictional-chart.png). Its red marker reads **18 March 2025 at 09:30**.
2. In the default **Local Journal** portfolio, select **Log Execution** and choose the image file. The OCR scan runs in the browser and fills supported fields such as the entry date and time.
3. Verify the time and date, set any remaining fields such as direction and outcome, and save. An unreadable marker is flagged so you can type it yourself. You can also log a trade manually.
4. Open the saved execution to review or edit it. Switch to **Performance** or **Calendar** to see how the entry affects the journal.

**Paste a Windows snip.** Press **Win+Shift+S**, select the chart area, then return to the open **Log Execution** form and press **Ctrl+V**. A pasted image uses the same OCR scan as a file upload.

Supported files are PNG, JPEG and WebP up to 10 MB and 16 megapixels. Screenshot OCR is designed for supported XAUUSD chart layouts with visible chart markers. Other layouts may need manual entry.

| Area | What it does |
| --- | --- |
| **Executions** | Log, edit, filter and bulk import trades. Open a trade to inspect its local screenshot preview. |
| **Overview and Performance** | Review equity, outcomes and statistics, and compare supported exit scenarios in the journal. |
| **Calendar** | Review daily P&L and drill into executions. |
| **Settings** | Manage separate local portfolios and labels, and export trades as CSV. |

## Local storage

The browser stores trades, settings and reduced screenshot previews for this local address. There is no sign-in, cloud database or sync connection. A portfolio is an organisational tool inside the journal. CSV imports can include embedded raster previews, and external image links are ignored.

Use the same browser profile and port to reopen your journal. Clearing site data or closing a private window can erase it. Export portfolios you want to retain and keep original screenshots separately. A CSV can be imported into another browser. It does not restore all portfolio settings.

## Implementation and checks

- The [OCR pipeline](src/lib/ocrExtract.ts) combines text recognition with colour and position cues. It crops a marker label for a second pass when the initial scan cannot read it.
- The [local journal](src/context/TradeContext.tsx) stores settings and trades together. It scopes the execution list to the active portfolio and uses a resized preview to reduce storage use.
- Run `npm test` to check marker parsing, strategy and portfolio defaults, and trade calculations. Run `npm run build` to type-check and build the app.
