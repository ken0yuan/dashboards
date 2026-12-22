# NPU 原生支持看板

从 `pytorch-pr-analysis` skill 的 `data/runs/*/*/attempt-*/analysis/final/analysis_*.json` 和对应 `extracted/pr_details_*.json`
生成的静态交互看板。本目录作为独立 dashboards 仓库中的 `pytorch-pr-support/` 发布。

数据优先使用 `data/published/` 正式快照和审计 PASS 的运行；保留旧看板已交付来源，显式审计 FAIL 排除。
新建预览可用 `--previous-bundle 原看板/data.js`，同时兼容旧版完整单文件与新版轻索引。

## 数据格式与按需加载

`data.js` 的 schema_version=2，保留全量 PR 的轻索引、来源清单及内容哈希分片描述。
`details/pr-起始号-结束号-分片号.内容哈希.js` 保存完整 PR 记录，包括测试分析、全部用例、来源和验证历史。
默认按 100 个 PR 号分组，文件超过 8 MiB 时继续细分；单条记录过大则停止导出，不截断字段。
所有详情在导出后从磁盘重组并核对哈希、覆盖及完整字段，索引验证通过后才原子替换。
`details/manifest.json` 记录当前与上一代文件；内容不变的分片复用，旧页面可继续加载上一代。
该目录完全由导出器管理，不放人工文件。发布必须同时提交 data.js 与 details/，不能只提交索引。
本目录 .gitattributes 将生成数据固定为 LF，避免 Windows 自动换行破坏字节哈希。

首页只加载轻索引，筛选、图表、分页与搜索仍覆盖全部 PR；点击 PR 时由 details-loader.js 按需加载详情。
详情请求缓存合并，失败可重试，关闭后的迟到响应不会覆盖新选择。外部 JS 分片保留 file:// 直接预览能力。

## 更新数据

在 `pytorch-pr-analysis` skill 根目录执行：

```powershell
python scripts/export_dashboard_data.py `
  --data-dir data `
  --output D:\workspace\dashboards\pytorch-pr-support\data.js
```

随后直接打开 `D:\workspace\dashboards\pytorch-pr-support\index.html`。也可以启动本地静态服务：

```powershell
python -m http.server 8080 --directory D:\workspace\dashboards
```

访问 `http://127.0.0.1:8080/pytorch-pr-support/`。

支持状态读取分析记录明确给出的 `support_status`；缺少结论时显示“待确定”。测试通过、失败或跳过不会自动改写支持状态。

功能模块保留现有分析规则的 10 大分类：基础框架·API适配、基础框架·运行时、基础框架·taskqueue、基础框架·Tensor支持、基础框架·DFX、图模式·aclgraph后端、图模式·inductor+triton、分布式·FSDP/Shard/DTensor、分布式·Pipeline/Checkpoint/通信库、社区生态。零记录模块也保留筛选入口。旧的 `基础框架·aclgraph/taskqueue` 分类使用 skill 的 `references/dashboard-module-reviews.json` 逐 PR 复核结果，不整类替换；原始分类仍保存在 `function_module`。

总览增加测试执行状态统计；PR 列表显示状态及通过、失败、错误、跳过、无结果计数。点击 PR 可查看报告原文计数、PR 前后用例结果、完整测试分析、逐用例关联与证据、测试环境及报告链接。报告 Total 与参数化计数可能粒度不同，页面不强行加总。缺结果不冒充通过。历史记录无结构化测试分析时可显示旧失败原因。

本目录 tests/details-loader.test.cjs 使用 Node 内置测试验证懒加载、缓存及错误恢复。
tests/browser-check.cjs 使用 Playwright 对静态服务和本地文件进行完整浏览器检查；
PLAYWRIGHT_MODULE 指定已有 Playwright 包路径，DASHBOARD_TEST_URL 可指定候选地址。
