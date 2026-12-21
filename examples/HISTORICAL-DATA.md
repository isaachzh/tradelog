# Historical chart OCR example

The chart uses a 40-row excerpt of hourly XAU/USD OHLC observations (3 March 2022 06:00 through 4 March 2022 22:00, using the dataset's timestamps) published by [ejtraderLabs/historical-data](https://github.com/ejtraderLabs/historical-data), which identifies its historical forex CSVs as Apache-2.0 licensed.

- Source: [XAUUSDh1.csv](https://raw.githubusercontent.com/ejtraderLabs/historical-data/main/XAUUSD/XAUUSDh1.csv), retrieved 21 December 2026.
- Included excerpt: [xauusd-historical.csv](xauusd-historical.csv), retaining the source columns and original numerical values.
- Rendering: [xauusd-historical.png](xauusd-historical.png) plots the source OHLC values divided by 100 for a dollar-scale price axis. No simulated price values or invented candles were added. The red vertical line and date/time label at 4 March 2022 02:00 are an illustrative annotation to demonstrate the OCR workflow.
- The dataset does not specify its timezone; the chart preserves its timestamps and does not claim a conversion to a particular timezone.
- The journal's outcome, trade direction, risk/reward and amounts are example fields, not a real trade or an investment recommendation.
- License: [Apache License 2.0](https://github.com/ejtraderLabs/historical-data/blob/main/LICENSE), reproduced in [APACHE-2.0.txt](APACHE-2.0.txt).

The original synthetic image in this repository is an older test fixture, not the README showcase.
