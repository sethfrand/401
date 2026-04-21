# Sauna Tracker (Garmin Connect IQ)

A simple watch app that tracks sauna session duration, heart rate, and temperature.

## Controls
- Select: start/stop session
- Back: stop session (if running)

## Notes
- Temperature availability depends on device sensors; some models may report no temperature.
- The product list in `manifest.xml` is a starter set; add any additional Forerunner, Instinct, or Lily product IDs you want to target.

## Build (SDK required)
- `monkeyc -d fr245 -f manifest.xml -o bin/SaunaTracker.prg -y /path/to/developer_key`
