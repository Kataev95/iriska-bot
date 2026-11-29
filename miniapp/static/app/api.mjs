/* createApi: explicit state and controller dependencies; no module-level side effects. */
export function createApi(env, dependencies = {}) {
  const {TG} = env;
  async function api(path, payload) {
    if (!TG?.initData) throw new Error("Открой игру через кнопку в Telegram.");
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15000);
    try {
      const result = await fetch(path, {
        method: payload ? "POST" : "GET",
        headers: {"X-Telegram-Init-Data": TG.initData, ...(payload ? {"Content-Type":"application/json"} : {})},
        body: payload ? JSON.stringify(payload) : undefined,
        cache:"no-store", signal: controller.signal,
      });
      let data;
      try { data = await result.json(); } catch { throw new Error("Некорректный ответ сервера"); }
      if (!result.ok) throw new Error(data.error || data.message || "Не удалось выполнить запрос");
      return data;
    } catch (e) {
      if (e.name==="AbortError") {
        throw new Error(payload
          ? "Сервер не ответил. Сначала обнови данные, прежде чем повторять покупку или действие."
          : "Сервер не отвечает. Проверь интернет и повтори.");
      }
      throw e;
    } finally {clearTimeout(timer);}
  }
  return {api};
}
