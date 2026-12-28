/** One editor per pane. Ignore superseded renders and late command results. */
export function createCurrenciesController(service) {
  let revision = 0;
  const state = { closed: false, saving: false };

  function begin() {
    const request = ++revision;

    return () => !state.closed && request === revision && service.current();
  }

  async function submit(command) {
    if (state.closed || state.saving || !service.current()) return;

    const current = begin();

    state.saving = true;
    try {
      const error = await command();

      if (current()) return { error };
    } catch (error) {
      if (current()) throw error;
    } finally {
      state.saving = false;
    }
  }

  return {
    begin,
    save: (rows, ids, baseline) => submit(() => service.saveCurrencies(rows, ids, baseline)),
    restore: () => submit(service.resetCurrencies),
    saveRates: (config, baseline) => submit(() => service.saveReportingSettings(config, baseline)),
    close: () => {
      state.closed = true;
    },
  };
}
