# proxy-cors.py 使用说明

## 它解决什么问题

工作台是单文件 HTML，所有请求都由**浏览器**发出。浏览器有同源策略：如果目标 API 没返回
`Access-Control-Allow-Origin` 头，请求会被浏览器直接拦掉，控制台报：

```
Access to fetch at '...' from origin 'null' has been blocked by CORS policy
```

这不是 key 错了，也不是网络不通，是浏览器不让过。

`proxy-cors.py` 在本机起一个小服务，夹在中间：

```
浏览器 → http://127.0.0.1:8770 → 上游 API
```

它把请求原样转发出去，回来时补上 CORS 头，浏览器就放行了。

**它不存数据、不落盘、不改返回内容。** 只监听回环地址，局域网访问不到。

---

## 什么时候需要它

| 场景 | 要不要 proxy |
|---|---|
| 用国内中转渠道（一般自带 CORS 头） | 不需要，直接填地址 |
| 用阿里百炼 dashscope | 不需要 |
| 用 OpenAI 官方接口 | **需要**（官方不给浏览器 CORS 头） |
| 用某个自建/内网服务，不确定 | 先直连试试，报 CORS 再起 proxy |

---

## 用法

### 1) 起服务

```bash
python proxy-cors.py --upstream https://dashscope.aliyuncs.com/compatible-mode/v1
```

默认监听 `8770`。可选参数：

| 参数 | 说明 | 默认 |
|---|---|---|
| `--upstream` | 上游地址（**含 `/v1` 或 `/api/paas/v4`**） | 智谱 |
| `--port` | 本机端口 | `8770` |
| `--key` | 直接给 key，页面里就不用粘 | 空 |
| `--key-file` | 从文件读 key（一行纯文本） | 空 |

例：把 key 交给脚本，浏览器里就不出现 key：

```bash
python proxy-cors.py --upstream https://dashscope.aliyuncs.com/compatible-mode/v1 --key-file .secrets/dashscope.key
```

### 2) 工作台里改地址

「⚙ 导入 API」→ Base URL 填：

```
http://127.0.0.1:8770
```

**Key 留空**（如果启动时给了 `--key` 或 `--key-file`）；接口路径保持 `/chat/completions` 不变。

### 3) 用完关掉

`Ctrl+C`。

---

## 安全说明

- 只监听 `127.0.0.1`，外部访问不到
- `Authorization` 头原样透传，脚本不打印、不记录
- 页面没带 Authorization 而脚本有 `--key` / `--key-file` 时，才由脚本补上
- **不要把 key 写进脚本本身**，用 `--key-file` 指向一个不进版本库的文件

---

## 常见问题

**Q：起了 proxy 还是报跨域？**
检查工作台里填的是 `http://127.0.0.1:8770`，不是上游地址；且 `--upstream` 要含版本路径。

**Q：能不用 Python 吗？**
任何能补 CORS 头的转发都行（nginx、Cloudflare Worker、Vercel 代理）。这个脚本只是零依赖、开箱即用。

**Q：能给别人用吗？**
不要。它监听的是本机回环地址，本来也不是为对外服务设计的。
