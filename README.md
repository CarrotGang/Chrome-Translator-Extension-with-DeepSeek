# DeepSeek 双语翻译助手

Chrome Manifest V3 翻译扩展 MVP，支持一键页面双语翻译、划词/划句翻译、英文单词 IPA 音标与浏览器本地朗读。

## 使用

1. 安装依赖：`npm.cmd install`
2. 构建扩展：`npm.cmd run build`
3. 打开 Chrome `chrome://extensions`
4. 开启开发者模式，选择“加载已解压的扩展程序”
5. 选择本项目的 `dist` 目录
6. 打开扩展设置页，填入 DeepSeek API Key

## 开发命令

- `npm.cmd test`：运行单元测试
- `npm.cmd run build`：类型检查并构建扩展
- `npm.cmd run dev`：启动 Vite 页面调试服务

## 隐私与安全

- API Key 仅保存到 `chrome.storage.local`
- 网页 content script 只能读取脱敏设置，拿不到 API Key
- DeepSeek 请求只从 MV3 service worker 发出
- 默认 API Endpoint：`https://api.deepseek.com/chat/completions`
- 默认模型：`deepseek-v4-flash`
