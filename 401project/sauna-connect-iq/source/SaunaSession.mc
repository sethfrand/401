using Toybox.Lang;
using Toybox.Sensor;
using Toybox.Time;

class SaunaSession {
  var running = false;
  var startEpoch = 0;
  var elapsedSec = 0;
  var lastSampleEpoch = 0;

  var lastHr = null;
  var lastTempC = null;

  var sampleCount = 0;
  var hrSampleCount = 0;
  var tempSampleCount = 0;
  var hrSum = 0;
  var hrMax = 0;

  var tempSum = 0.0;
  var tempMin = null;
  var tempMax = null;

  function start() {
    var now = Time.now().value();
    running = true;
    startEpoch = now;
    elapsedSec = 0;
    lastSampleEpoch = 0;
    resetStats();
  }

  function stop() {
    running = false;
  }

  function toggle() {
    if (running) {
      stop();
    } else {
      start();
    }
  }

  function resetStats() {
    lastHr = null;
    lastTempC = null;
    sampleCount = 0;
    hrSampleCount = 0;
    tempSampleCount = 0;
    hrSum = 0;
    hrMax = 0;
    tempSum = 0.0;
    tempMin = null;
    tempMax = null;
  }

  function update() {
    var now = Time.now().value();
    if (running) {
      elapsedSec = now - startEpoch;
      if (now != lastSampleEpoch) {
        lastSampleEpoch = now;
        sample();
      }
    }
  }

  function sample() {
    var hr = getHeartRate();
    if (hr != null) {
      lastHr = hr;
      hrSum += hr;
      hrSampleCount += 1;
      if (hr > hrMax) {
        hrMax = hr;
      }
    }

    var tempC = getTemperatureC();
    if (tempC != null) {
      lastTempC = tempC;
      tempSum += tempC;
      tempSampleCount += 1;
      if (tempMin == null || tempC < tempMin) {
        tempMin = tempC;
      }
      if (tempMax == null || tempC > tempMax) {
        tempMax = tempC;
      }
    }

    if (hr != null || tempC != null) {
      sampleCount += 1;
    }
  }

  function getHeartRate() {
    try {
      var info = Sensor.getInfo();
      if (info != null) {
        return info.heartRate;
      }
    } catch (e) {
      return null;
    }
    return null;
  }

  function getTemperatureC() {
    try {
      var info = Sensor.getInfo();
      if (info != null) {
        return info.temperature;
      }
    } catch (e) {
      return null;
    }
    return null;
  }

  function getAvgHr() {
    if (hrSampleCount == 0 || hrSum == 0) {
      return null;
    }
    return hrSum / hrSampleCount;
  }

  function getAvgTempC() {
    if (tempSampleCount == 0 || tempSum == 0.0) {
      return null;
    }
    return tempSum / tempSampleCount;
  }
}
