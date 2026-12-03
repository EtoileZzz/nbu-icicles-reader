# 宁大课程攻略 · 跨平台阅读客户端（NBU Icicles Reader）

为 [宁波大学课程攻略共享计划（NBUComputerRepairClub/nbu-icicles）](https://github.com/NBUComputerRepairClub/nbu-icicles) 打造的极简学术纸感跨平台阅读客户端，基于 **Tauri v2 + React + Vite** 构建，原生支持 **Windows / macOS Universal（Apple Silicon + Intel） / Android**。

## 下载安装

前往本仓库的 [**Releases 页面**](https://github.com/EtoileZzz/nbu-icicles-reader/releases) 下载对应平台安装包：
- **Windows**：`NBU.Icicles_*_x64-setup.exe` / `.msi`
- **macOS（M 系列与 Intel 通用）**：`NBU.Icicles_*_universal.dmg`
- **Android**：`NBU-Icicles-android-arm64-signed.apk`

## 核心特性

- **直连原仓库 + 分模块离线下载**：安装包轻量化，图片与 PDF/DOC/ZIP 附件默认直接从原仓库（jsDelivr CDN / GitHub / 自定义镜像）加载；支持按模块或全部一键离线下载到本地、查看占用空间，以及导出并调起系统应用选择打开。
- **极简学术纸感阅读**：支持「跟随系统」「宣纸护眼」「素白明亮」「墨夜深色」切换，支持思源宋体/无衬线字体、字号/行距/版心宽度调节、阅读进度条、专注模式与 Android 侧滑返回。
- **结构化课程检索**：按学院、专业、学期、分类与必修/选修多维筛选 50+ 门本科课程，并完整覆盖新生专区、竞赛、升学、就业、校园生活、书籍资料与单片机课外拓展专栏。
- **完整兼容原站 Markdown 扩展**：支持教师分栏标签页（`===`）、提示与折叠块（`!!!`/`???`）、KaTeX 公式、代码高亮复制、图片灯箱与目录大纲。

## 本地开发

```bash
npm install
npm run dev      # 首次运行自动拉取原仓库文档索引并启动浏览器预览
npm test         # 运行快照索引测试
npm run build    # 前端生产构建
```

## 致谢

全部课程攻略与文档内容均来源于 [NBUComputerRepairClub/nbu-icicles](https://github.com/NBUComputerRepairClub/nbu-icicles) 社区贡献者。
