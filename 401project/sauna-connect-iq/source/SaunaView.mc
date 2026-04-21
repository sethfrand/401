using Toybox.Graphics;
using Toybox.Math;
using Toybox.System;
using Toybox.WatchUi;

class SaunaView extends WatchUi.View {
  var session;

  function initialize(sessionRef) {
    WatchUi.View.initialize();
    session = sessionRef;
  }

  function onUpdate(dc) {
    session.update();

    dc.clear();
    var width = dc.getWidth();
    var height = dc.getHeight();

    var status = session.running ? "SAUNA ON" : "SAUNA OFF";
    drawCentered(dc, status, width, 8, Graphics.FONT_LARGE);

    var durationText = "DUR " + formatDuration(session.elapsedSec);
    drawCentered(dc, durationText, width, height / 3, Graphics.FONT_MEDIUM);

    var hrText = formatHr(session.lastHr);
    drawCentered(dc, hrText, width, height / 2, Graphics.FONT_MEDIUM);

    var tempText = formatTemp(session.lastTempC);
    drawCentered(dc, tempText, width, (height * 2) / 3, Graphics.FONT_MEDIUM);

    if (!session.running && session.sampleCount > 0) {
      var summary = "AVG HR " + formatNumber(session.getAvgHr(), 0) + "  MAX " + formatNumber(session.hrMax, 0);
      drawCentered(dc, summary, width, height - 28, Graphics.FONT_TINY);
    }

    if (session.running) {
      WatchUi.requestUpdate();
    }
  }

  function drawCentered(dc, text, width, y, font) {
    dc.setColor(Graphics.COLOR_WHITE, Graphics.COLOR_BLACK);
    dc.drawText(width / 2, y, font, text, Graphics.TEXT_JUSTIFY_CENTER);
  }

  function formatDuration(totalSec) {
    var sec = totalSec % 60;
    var min = Math.floor((totalSec / 60) % 60);
    var hr = Math.floor(totalSec / 3600);
    return pad2(hr) + ":" + pad2(min) + ":" + pad2(sec);
  }

  function formatHr(hr) {
    if (hr == null) {
      return "HR -- bpm";
    }
    return "HR " + hr + " bpm";
  }

  function formatTemp(tempC) {
    if (tempC == null) {
      return "TEMP -- C";
    }
    return "TEMP " + formatNumber(tempC, 1) + " C";
  }

  function formatNumber(value, decimals) {
    if (value == null) {
      return "--";
    }
    var factor = decimals == 0 ? 1 : 10;
    var rounded = Math.round(value * factor);
    if (decimals == 0) {
      return rounded;
    }
    var whole = Math.floor(rounded / factor);
    var frac = rounded % factor;
    return whole + "." + frac;
  }

  function pad2(value) {
    if (value < 10) {
      return "0" + value;
    }
    return value;
  }
}
