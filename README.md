# DeepSeek 双语翻译助手

Chrome Manifest V3 翻译扩展 MVP，支持一键页面双语翻译、划词/划句翻译、英文单词 IPA 音标与浏览器本地朗读。

## 使用

1. 安装依赖：`npm.cmd install`
2. 构建扩展：`npm.cmd run build`
3. 打开 Chrome `chrome://extensions`
4. 开启开发者模式，选择“加载已解压的扩展程序”
5. 选择本项目的 `dist` 目录
6. 打开扩展设置页，填入 DeepSeek API Key

## 从 GitHub 下载后安装

GitHub 下载的源码根目录不能直接导入 Chrome。Chrome 需要加载包含 `manifest.json` 的构建产物目录。

在解压后的项目目录中运行：

```powershell
npm.cmd install
npm.cmd run build
```

然后在 Chrome 的“加载已解压的扩展程序”中选择：

```text
项目目录\dist
```

如果选择的是项目根目录，Chrome 会提示“清单文件缺失或不可读取 / 无法加载清单”，这是因为根目录是源码工程，真正的扩展清单会在构建后生成到 `dist/manifest.json`。

## 发布可直接安装的压缩包

如果希望使用者下载后不需要运行 `npm.cmd install` 和 `npm.cmd run build`，可以发布构建好的扩展压缩包：

```powershell
npm.cmd run package:zip
```

生成文件位于：

```text
release\chrome-ai-translator-v0.1.0.zip
```

把这个 zip 上传到 GitHub Releases。使用者下载后解压，然后在 Chrome 的“加载已解压的扩展程序”中选择解压后的目录即可。zip 内部的根目录已经包含 `manifest.json`，不要再选择源码目录。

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
