using Toybox.WatchUi;

class SaunaDelegate extends WatchUi.BehaviorDelegate {
  var session;
  var view;

  function initialize(sessionRef, viewRef) {
    WatchUi.BehaviorDelegate.initialize();
    session = sessionRef;
    view = viewRef;
  }

  function onSelect() {
    session.toggle();
    view.requestUpdate();
    return true;
  }

  function onBack() {
    if (session.running) {
      session.stop();
      view.requestUpdate();
      return true;
    }
    return false;
  }
}
