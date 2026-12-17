# CrediCustomer · 赊账客户管理系统

记录、管理喜欢赊账的客户信息，支持 **多次赊账、分次还款（部分还款）** 以及完整的统计报表。移动端 H5 优先，PC 端自适应。

- 前端：Vue 3 + Vite + Vue Router（无 UI 框架，手写 Mobile-First 样式，自绘 SVG 柱状图、中文日历、自定义下拉与站内确认弹窗）
- 后端：Node.js 22 + Express 4
- 数据库：测试环境 SQLite（better-sqlite3，文件持久化）；改 `.env` 即可切换 MySQL 8.4（mysql2，无需改代码）
- 多账号：管理员 / 普通账号；每个账号的客户与账目数据完全独立，全部数据表以 `credi_` 为前缀

## 目录结构

```
credicustomer/
├── credictl.sh            # 一键管理：start | stop | restart | status | build | logs
├── server/
│   ├── .env               # 运行配置（端口、DB_CLIENT、SQLite 文件、MySQL 连接、账号初始化）
│   ├── .env.example
│   ├── src/
│   │   ├── index.js       # Express 入口、REST API、静态资源托管、CSV 导出
│   │   ├── db.js          # SQLite / MySQL 双驱动适配 + credi_ 前缀建表 + 旧表自动迁移
│   │   ├── auth.js        # 密码哈希（scrypt）、签名 Token、鉴权/管理员中间件、防爆破限流
│   │   ├── users.js       # 账号与系统配置（注册开关）、内置 admin/hello 初始化
│   │   └── service.js     # 业务逻辑：客户、赊账、还款、FIFO 冲抵、报表（全部按 user_id 隔离）
│   ├── scripts/seed.js    # 示例数据（node scripts/seed.js --reset [--user=hello]）
│   └── data/              # SQLite 数据文件与运行日志
└── client/
    ├── src/views/         # Dashboard / Customers / CustomerDetail / Reports / Login / AdminUsers
    ├── src/components/    # Sheet 弹层、ConfirmDialog 确认弹窗、DatePicker 中文日历、Select 下拉、BarChart
    └── dist/              # 构建产物（Express 直接托管）
```

## 数据库表（全部以 `credi_` 为前缀）

| 表名 | 说明 |
|---|---|
| `credi_users` | 账号：`username`、`password_hash`（scrypt 加盐）、`role`（`admin` / `user`）、`cred_version`（重置密码后旧 Token 立即失效） |
| `credi_settings` | 系统配置：`allow_register` = `'1'` 开启注册 / `'0'` 关闭注册（默认关闭） |
| `credi_customers` | 客户，按 `user_id` 归属账号 |
| `credi_credits` | 赊账记录，按 `user_id` 归属账号 |
| `credi_repayments` | 还款记录，按 `user_id` 归属账号 |

**旧数据自动迁移**：首次启动检测到旧版无前缀表 `customers / credits / repayments` 时，会自动 `RENAME` 为 `credi_*`、补充 `user_id` 列，并把全部历史数据归属给 `hello` 账号，原 id 与金额完整保留；旧表名不会再存在。

## 功能清单

- **概览**：当前应收总额（仅统计当前账号的数据）、本月赊出/收回、今日赊出/收回、欠款重点关注 TOP5（默认按欠款时间从久到近排序，可切换按金额排序）、最近往来动态
- **客户**：搜索（姓名/手机号）、排序（欠款最久 / 欠款最多 / 最近赊账 / 姓名）、新增 / 编辑 / 删除
- **客户详情**：当前欠款 / 累计赊账 / 已还金额；往来明细时间线（可删除单条）；赊账逐笔进度（按“先赊先还”FIFO 冲抵）；删除明细、删除客户均使用站内确认弹窗（替代浏览器原生弹窗）
- **记一笔赊账**：金额、项目、日期、备注，快捷金额；日期使用内置中文日历（周一到周日、`YYYY年M月` 标题，不依赖系统语言）
- **登记还款**：任意金额部分还款、一键「全部结清」、方式（现金/微信/支付宝/银行卡/其他）、可指定冲抵某笔赊账（自定义底部操作表下拉，替代原生 select）；还款金额超过欠款会被拒绝
- **统计报表**：月度赊出 vs 收回柱状图（近 6 / 12 月）、账龄分析（0–30 / 31–60 / 61–90 / 90+ 天）、欠款客户排行（默认按欠款时间，可切换按金额）、回款方式分布、回款率
- **账号与权限**：
  - 通用「账号 + 密码」登录；内置管理员 `admin / admin`，老账号 `hello / 55555`
  - 管理员：侧栏/底部导航出现「账号管理」，可新增账号、重置密码、切换管理员/普通账号、删除账号；可开关「开放新用户注册」
  - 注册开关：开启后登录页显示「立即注册」（注册即普通账号并自动登录）；关闭后登录页不显示注册入口，注册接口也会返回 403
  - 数据隔离：每个账号只能看到、修改、删除自己名下的客户 / 赊账 / 还款；所有 SQL 都带 `user_id` 条件，访问他人数据统一返回 404
- **防爆破**：单 IP 10 分钟内连续输错 5 次锁定 15 分钟；全站 10 分钟累计失败 20 次锁定 15 分钟；每次尝试固定延迟 350ms，scrypt 常量时间校验；锁定期间页面显示倒计时
- 金额统一以“分”为整数存储，避免浮点误差；页面上不展示数据库类型

## REST API

> 除 `/api/auth/config`、`/api/auth/login`、`/api/auth/register`、`/api/auth/logout` 外，所有 `/api/*` 接口都要求登录：请求头 `Authorization: Bearer <token>` 或 Cookie `cc_token`；未登录 / Token 失效返回 `401`，普通账号访问管理员接口返回 `403 {"code":"FORBIDDEN"}`。

| 方法 | 路径 | 说明 |
|---|---|---|
| GET | `/api/auth/config` | 公开配置：`{allowRegister}`（登录页据此决定是否显示注册入口） |
| POST | `/api/auth/login` | 登录 `{username, password}`；成功返回 `{token, user:{id,username,role}}` 并写入 HttpOnly Cookie `cc_token`；失败 401，锁定 429（带 `retryAfterSec`） |
| POST | `/api/auth/register` | 自助注册 `{username, password}`；仅 `allow_register=1` 时可用，否则 403 `REGISTER_DISABLED`；成功即登录（201） |
| GET | `/api/auth/me` | 当前登录账号 `{id, username, role}` |
| POST | `/api/auth/logout` | 退出登录，清除 Cookie |
| GET | `/api/meta` | 版本信息（数据库类型仅后端日志使用） |
| GET | `/api/overview?sort=time\|amount` | 概览统计；`topDebtors` 默认 `time`（欠款越久越靠前），可传 `amount` 按金额 |
| GET/POST | `/api/customers` | 客户列表（`?q=&sort=time\|balance\|recent\|name`，默认 `balance`）/ 新增客户 |
| GET/PUT/DELETE | `/api/customers/:id` | 客户详情 / 修改 / 删除（级联删除其记录）；非本账号数据返回 404 |
| POST | `/api/customers/:id/credits` | 新增赊账 `{amount, item, note, date}` |
| DELETE | `/api/credits/:id` | 删除赊账（若已有还款导致余额为负会被拒绝） |
| POST | `/api/customers/:id/repayments` | 登记还款 `{amount, method, note, date, credit_id?}` |
| DELETE | `/api/repayments/:id` | 删除还款 |
| GET | `/api/reports/monthly?months=6` | 月度赊出/收回 |
| GET | `/api/reports/aging` | 账龄分析 |
| GET | `/api/reports/ranking?limit=8&sort=time\|amount` | 欠款排行 |
| GET | `/api/reports/repay-methods` | 回款方式分布 |
| GET | `/api/reports/export.csv` | 客户对账 CSV（仅当前账号） |
| GET | `/api/admin/users` | 管理员：账号列表（含每个账号的客户数、待收金额） |
| POST | `/api/admin/users` | 管理员：新增账号 `{username, password, role?}`（`role`: `user` / `admin`） |
| PUT | `/api/admin/users/:id` | 管理员：重置密码 `{password?}` / 修改角色 `{role?}`；重置密码会使该账号旧登录态立即失效 |
| DELETE | `/api/admin/users/:id` | 管理员：删除账号，并清除其名下全部客户、赊账、还款数据（不能删自己、内置 admin、最后一个管理员） |
| GET/PUT | `/api/admin/settings` | 管理员：读取 / 更新系统配置 `{allowRegister: boolean}`（持久化到 `credi_settings`） |

账号规则：2–20 位字母、数字、下划线或中文（自动转小写）；密码 4–64 位。

## 快速开始

```bash
cd credicustomer
./credictl.sh build      # 构建前端（client/dist）
./credictl.sh start      # 启动后端：http://127.0.0.1:3100
./credictl.sh status
./credictl.sh logs
```

灌入演示数据（会清空 hello 账号现有数据，慎用）：

```bash
cd credicustomer/server && node scripts/seed.js --reset            # 默认写入 hello 账号
cd credicustomer/server && node scripts/seed.js --reset --user=admin  # 也可指定其他账号
```

## 登录与安全配置

- 首次启动自动初始化两个账号（已存在则不改动密码）：管理员 `admin / admin`、老账号 `hello / 55555`。
- 密码使用 `scrypt + 随机盐` 哈希存入 `credi_users.password_hash`，不存明文；账号不存在时也执行一次等价哈希，避免通过耗时枚举账号。
- 登录成功签发 HMAC-SHA256 签名 Token（默认 7 天有效），前端存于 `localStorage` 并随请求头 `Authorization: Bearer` 发送；同时写入 HttpOnly Cookie。每次请求都会回查账号是否仍存在、`cred_version` 是否一致，账号被删除或密码被重置后旧 Token 立即失效。
- 任何受保护接口返回 401 时，前端自动清除本地登录信息并跳回登录页；退出登录会清除本地信息与 Cookie。
- 相关 `.env` 配置：

```env
ADMIN_USERNAME=admin         # 内置管理员账号（仅首次启动初始化用）
ADMIN_PASSWORD=admin         # 内置管理员初始密码（正式使用请登录后重置）
AUTH_USERNAME=hello          # 老账号（历史数据归属账号，仅首次启动初始化用）
AUTH_PASSWORD=55555          # hello 初始密码
AUTH_SECRET=<随机长字符串>    # Token 签名密钥；泄露后更换即可使全部旧登录态失效
AUTH_TOKEN_TTL_SEC=604800    # 登录态有效期（秒）
AUTH_MAX_FAILS=5             # 单 IP 窗口内最大失败次数
AUTH_FAIL_WINDOW_MINUTES=10  # 单 IP 统计窗口（分钟）
AUTH_LOCK_MINUTES=15         # 锁定时长（分钟）
AUTH_GLOBAL_MAX_FAILS=20     # 全站窗口内最大失败次数（防伪造 X-Forwarded-For 绕过）
```

- 说明：登录限流计数保存在进程内存中，服务重启后清零；当前为单进程部署，多实例部署需改为 Redis 等共享存储。无 TLS 的隧道访问下 Token 为明文传输，正式上线请配合 HTTPS，并修改 admin/hello 的默认密码。

## 切换到 MySQL 8.4

1. 在 MySQL 8.4 中准备库和账号（若沿用旧库会包含旧表 `customers/credits/repayments`，服务启动会自动迁移）：

```sql
CREATE DATABASE credicustomer CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;
CREATE USER 'credicustomer'@'%' IDENTIFIED BY 'CrediCustomer@2026';
GRANT ALL PRIVILEGES ON credicustomer.* TO 'credicustomer'@'%';
FLUSH PRIVILEGES;
```

2. 修改 `server/.env`：

```env
DB_CLIENT=mysql
MYSQL_HOST=127.0.0.1
MYSQL_PORT=3306
MYSQL_USER=credicustomer
MYSQL_PASSWORD=CrediCustomer@2026
MYSQL_DATABASE=credicustomer
```

3. `./credictl.sh restart`。首次启动会自动建表（`credi_users` / `credi_settings` / `credi_customers` / `credi_credits` / `credi_repayments`，InnoDB + utf8mb4_unicode_ci），旧表自动重命名迁移并补充 `user_id`；驱动已开启 `allowPublicKeyRetrieval` 以兼容 MySQL 8.x 默认的 `caching_sha2_password`。

> MySQL 与 SQLite 共用同一套 SQL 写法（`IFNULL`、`substr`、反引号 `key`、标准 `RENAME TABLE` / `ADD COLUMN`），并针对两种方言分别做表/列/索引存在性检查。

## 当前测试环境说明

- 服务监听 `0.0.0.0:3100`（SQLite 数据在 `server/data/credicustomer.db`）；迁移前备份在 `db-backups/data-before-v2-*`。
- 公网访问经 localhost.run 免费隧道转发，**域名会周期性轮换、可能限速**，仅用于临时测试；云主机重启 / 环境重置后需重新执行 `./credictl.sh start` 并重建隧道。
- 默认口令：管理员 `admin / admin`、`hello / 55555`；演示用密码较弱，正式使用请及时修改并配置随机 `AUTH_SECRET`。