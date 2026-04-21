using Toybox.Application as App;
using Toybox.WatchUi;

class SaunaApp extends App.AppBase {
  var session;

  function initialize() {
    App.AppBase.initialize();
    session = new SaunaSession();
  }

  function getInitialView() {
    var view = new SaunaView(session);
    var delegate = new SaunaDelegate(session, view);
    return [view, delegate];
  }
}
