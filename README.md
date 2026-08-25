# SWDN 前端

算网大脑（SWDN）的 Vue 3 前端。项目使用 Vite、TypeScript、Element Plus、Pinia 和 ECharts，生产环境通过 Nginx 提供静态页面，并将 `/api/v1/*` 与 `/restconf/*` 请求反向代理到编排后端。

## 本地开发

要求：Node.js 20 LTS、npm 10+，以及运行在 `http://localhost:18080` 的后端服务。

```bash
npm ci
npm run dev
```

浏览器访问 <http://localhost:5173>。

## 生产构建

```bash
npm ci
npm run build
```

构建结果位于 `dist/`，该目录不提交到 Git。

## Docker 部署（推荐）

服务器安装 Docker Engine 24+ 和 Docker Compose v2 后执行：

```bash
git clone https://github.com/HanCode2001/SWDN.git
cd SWDN
cp .env.example .env
docker compose up -d --build
```

默认访问地址为 `http://服务器IP`，前端容器会把 API 请求转发到宿主机的 `18080` 端口。

查看状态和日志：

```bash
docker compose ps
docker compose logs -f frontend
curl http://127.0.0.1/healthz
```

更新版本：

```bash
git pull --ff-only
docker compose up -d --build
```

停止服务：

```bash
docker compose down
```

## 后端地址配置

默认配置适用于后端直接运行在服务器宿主机的 `18080` 端口：

```env
BACKEND_URL=http://host.docker.internal:18080
```

如果后端也运行在同一个 Docker 网络中，将 `.env` 改为后端容器的服务名，例如：

```env
BACKEND_URL=http://orchestrator:18080
```

如需修改前端对外端口：

```env
FRONTEND_PORT=8080
```

随后重新执行 `docker compose up -d`。

## 仓库约定

- 不提交 `node_modules/`、`dist/`、Vite 缓存、日志或本地 `.env`。
- `package-lock.json` 必须与 `package.json` 一起提交，服务器和 CI 使用 `npm ci` 安装确定版本。
- 所有浏览器请求使用同源相对地址；生产环境的后端地址由 Nginx 的 `BACKEND_URL` 配置控制。
- GitHub Actions 会在每次推送和拉取请求时执行类型检查及生产构建。
