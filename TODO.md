## 1.0 MVP

### Bugfixes
- [x] ux: fix categories: create custom categories, so items are grouped like in game
- [x] ux: when re-activating tab, the rendering fails, while trying to reload data
- [x] ui: mobile: chevron up missing
- [x] ui: mobile: price still missaligned

### Features
- [x] harden deployment.
- [x] fix favicon on mobile. create manifest
- [x] show other exchange rates for pair (eg chaos rate when divine is quote)
- [x] Landing page?
- [x] SEO
- [ ] expand about page. add privacy policy and other legal stuff.
- [ ] fetch script: retry update, when no new data was available after the hour
- [ ] add "AI" chat

### Minor annoyances
- [x] filter on mobile should appply on close. close by tapping outside the bottom panel. add cancel instead of apply.
- [ ] scroll behavoiour on mobile on chart page.
- [x] show sparklines on mobile
- [x] persist pane layout & indicators across chart pairs.
  - [x] only drawings stay chart specific
  - [x] hide indicator name on price scale
  - [x] show overlay indicator legend below chart title
    - legend should have a button to delte an indicator
    - a button to configure the indicator
    - a button to hide/show the indicator
  - [x] show indicator name title in pane, same as the legend for overview indicators
  - [x] extend settings: colour(s), custom settings
  - [x] auto choose default location: pane/overlay based on indicator type
- [x] hovering the pair title should not move the chart. currently it rescales the price axis
- [x] overhaul sidebar on chart & buttons.
- [x] chart -> markets side view:
  - should fetch exchange rate for saved pairs
  - add filters for category
  - add paging
  - improve ui
    - consistent height, handle long names better
- [x] better visually seperate grouped rows (overview and chart market sidebar)
    
### Verifications
- [ ] Test league start behaviour, when not enough data points are available


## Next

- [ ] Price alerts
- [ ] Custom, game specific, indicators -> alerts
- [ ] stash market data
- [ ] PWA with offline data
- [ ] Accounts for syncing data and push alerts

### Overview

- [ ] sort by clicking headers
- [ ] sort by market change
- [ ] confidence score, based on trade volume & trade gaps
- [ ] live fuzzy search

### Chart

- [x] show other exchange rates for pair (eg chaos rate when divine is quote)
- [ ] research, overlay indicators with different price axis scale
- [ ] Be able to move indicators to other panes (multiple indicators per pane)
- [ ] make volume an indicator, that is shown by default
- [ ] add "save current" button (as an icon) to the chart sidebar favorites
