# 未有期 Running

[![Run Data Sync](https://github.com/resetsix/running/actions/workflows/run_data_sync.yml/badge.svg)](https://github.com/resetsix/running/actions/workflows/run_data_sync.yml)

个人的跑步与运动记录站：<https://running-resetsix.netlify.app>

数据来自 Keep，由 GitHub Actions 定时拉取并提交到仓库，再由 Netlify 自动构建发布。

## 页面内容

- **首页（`/`）**：路线热力图，支持按年份、城市、时段筛选，点击记录定位并回放单次轨迹；总览下附带年度日历和 10km+ 路线卡片。
- **汇总（`/summary`）**：按运动类型与年 / 月 / 周 / 日查看统计，以及按百年月格展示的生涯视图。
- 支持中英切换与深浅色主题，默认使用免 Token 的 CARTO 底图（隐私模式默认开启）。

## 同步与部署

- **定时同步**：[`.github/workflows/run_data_sync.yml`](.github/workflows/run_data_sync.yml) 每日调用 `run_page/keep_sync.py` 拉取 Keep 记录和 GPX，更新 `run_page/data.db`、`src/static/activities.json`、所需 SVG 资产及 [`reports/route-anomalies.md`](reports/route-anomalies.md) 后推回仓库。
- **Secrets**：仓库需配置 `KEEP_MOBILE` 与 `KEEP_PASSWORD`。手动触发工作流时可通过 `keep_refresh_ids` 定向刷新指定记录。
- **托管**：Netlify 监听 `main` 分支，执行 `pnpm build` 发布 `dist/`（见 [`netlify.toml`](netlify.toml) 和 [`docs/netlify-deployment.md`](docs/netlify-deployment.md)）。

## 本地开发

需要 Node.js >= 20（`pnpm`）和 Python >= 3.12。

```bash
pnpm install
pnpm dev
```

常用命令：

```bash
pnpm ci              # 格式化、lint、类型检查与构建
pnpm build           # 生产构建
pnpm rename <新名称> # 替换站点标题与配置中的展示名
```

本地同步 Keep：

```bash
pip install -r requirements.txt
python3 run_page/keep_sync.py "$KEEP_MOBILE" "$KEEP_PASSWORD" --with-gpx
```

## 常用配置

- 站点信息：[`src/static/site-metadata.ts`](src/static/site-metadata.ts)
- 地图样式、文案与显示开关：[`src/utils/const.ts`](src/utils/const.ts)
- 数据成品：[`src/static/activities.json`](src/static/activities.json)

## 致谢与协议

- 本项目最初基于 [yihong0618/running_page](https://github.com/yihong0618/running_page)，后续按个人需求做了界面重构与同步调整。
- Map tiles © [CARTO](https://carto.com/), Map data © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors.
- [MIT License](LICENSE)
