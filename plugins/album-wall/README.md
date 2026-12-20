# 专辑墙

在 Twilight Echo 的「插件管理」中从本地安装 `专辑墙-0.2.0.tep`，启用后打开「专辑墙」。需要支持 API v4、Bridge v2 的页面插件宿主；Windows GPUI 使用 WebView2。先在宿主中导入本地音乐。

单击封面，把这张专辑放大到中央。双击或点播放键从第一首开始；想从中间听，点封面右下角的曲目图标选歌。播放专辑会让宿主按专辑顺序建立队列，沿用当前播放模式。只浏览或退出不改变播放队列。

- **找专辑**：拖动画面或滚动鼠标滚轮。少于 15 张时所有专辑同屏，滑动切换。左右方向键逐张切换，`/` 按专辑名或艺术家搜索，骰子随机聚焦。
- **回到播放**：浏览其他专辑时点击左下角歌名，或按 `Esc`。上一首、下一首、播放模式和进度均由宿主控制。
- **看歌词**：支持 LRC、带词时间的增强 LRC 和带时间轴的翻译。没有同步歌词时保留封面和歌名。右上角聚光按钮可压暗周围封面；歌词开关和聚光状态保存在插件偏好中。

本插件只使用宿主返回的封面，缺图时在本地生成唱片图案。曲库按页读取，曲目详情按需加载。插件不请求联网、文件系统或曲库写入权限。

## 开发

在插件仓库根目录运行，无需前端构建步骤：

```powershell
node --test plugins/album-wall/wall.test.mjs
node scripts/pack-plugin.cjs album-wall --twilight-root D:\Twilight_Echo_GPUI
```

发布前按仓库流程刷新并验证 `plugins.json`。`ui/bridge.js` 复用 Twilight Echo 的 `sdk/examples/full-interface` 连接客户端。图标来自 Lucide，授权见 `THIRD_PARTY_NOTICES.md`。
