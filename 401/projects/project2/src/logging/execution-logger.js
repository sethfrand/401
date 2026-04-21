export function createExecutionLogger() {
  const events = [];

  return {
    log(event, payload) {
      events.push({
        event,
        payload
      });
    },
    all() {
      return [...events];
    }
  };
}
