/* Codex: load immutable detail chunks only when a PR is opened. */
(() => {
  "use strict";
  const validName = /^pr-\d+-\d+-\d+\.[0-9a-f]{16}\.js$/;

  function browserScript(name, meta) {
    const existing = window.DASHBOARD_DETAIL_CHUNKS?.[name];
    if (existing) return Promise.resolve(existing);
    return new Promise((resolve, reject) => {
      const script = document.createElement("script");
      const finish = (error) => {
        clearTimeout(timer);
        script.onload = script.onerror = null;
        script.remove();
        if (error) reject(error);
        else resolve(window.DASHBOARD_DETAIL_CHUNKS?.[name]);
      };
      const timer = setTimeout(() => finish(new Error("详情加载超时")), 30000);
      script.async = true;
      script.src = new URL(meta.url, document.baseURI).href;
      script.onload = () => finish();
      script.onerror = () => finish(new Error("详情加载失败"));
      document.head.appendChild(script);
    });
  }

  window.createDashboardDetailsLoader = (payload, loadScript = browserScript) => {
    const index = new Map((payload.records || []).map(row => [row.pr_number, row]));
    const loaded = new Map();
    const pending = new Map();
    const groups = new Map();
    index.forEach(row => {
      if (row.detail_chunk) {
        if (!groups.has(row.detail_chunk)) groups.set(row.detail_chunk, new Map());
        groups.get(row.detail_chunk).set(row.pr_number, row);
      }
    });

    return async (number) => {
      const brief = index.get(number);
      if (!brief) throw new Error("找不到该 PR");
      if (payload.schema_version == null || payload.schema_version === 1) return brief;
      if (payload.schema_version !== 2) throw new Error("数据格式已更新，请刷新页面");
      if (loaded.has(number)) return loaded.get(number);
      const name = brief.detail_chunk;
      const meta = payload.detail_chunks?.[name];
      if (!validName.test(name || "") || !meta || meta.url !== `details/${name}`) {
        throw new Error("详情索引无效，请刷新页面");
      }
      if (!pending.has(name)) {
        const task = Promise.resolve().then(() => loadScript(name, meta)).then(rows => {
          const expected = groups.get(name);
          if (!Array.isArray(rows) || rows.length !== meta.record_count || rows.length !== expected.size) {
            throw new Error("详情数据不完整，请刷新页面");
          }
          const validated = new Map();
          rows.forEach(row => {
            const source = expected.get(row.pr_number);
            if (!source || validated.has(row.pr_number) || Object.entries(source).some(([key, value]) =>
              key !== "detail_chunk" && JSON.stringify(row[key]) !== JSON.stringify(value))) {
              throw new Error("详情与索引不一致，请刷新页面");
            }
            validated.set(row.pr_number, row);
          });
          validated.forEach((row, id) => loaded.set(id, row));
        }).catch(error => {
          pending.delete(name);
          throw error;
        });
        pending.set(name, task);
      }
      await pending.get(name);
      return loaded.get(number);
    };
  };
})();
