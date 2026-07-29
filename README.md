# PS 租赁平台 · 管理端高保真原型（RuoYi 风格）

基于 RuoYi 后台框架视觉风格的管理端高保真原型，用于快速验证 PS 租赁平台的业务流转。

## 访问

- GitHub Pages 在线地址：`https://<your-github-username>.github.io/<repo-name>/`
- 本地预览：在项目根目录执行 `python -m http.server 8080`，浏览器打开 `http://127.0.0.1:8080/index.html`

## 账号

- 用户名 `admin` / 密码 `admin123`

## 技术说明

- 纯静态站点（HTML + CSS + 原生 JS），无需构建，无后端依赖。
- 数据通过浏览器 `localStorage` 模拟，刷新即按内置种子重置（业务模型版本 `BIZ_VER` 变化时自动重灌）。
- 覆盖模块：商家端（工作台 / 设备管理 / 订单管理 / 售后管理 / 财务 / 结算）、商家入驻、平台端（商家管理 / 商品审核 / 优惠券 / 信用 / 结算审核 / 统计分析 / 系统配置）。

## 目录

```
index.html        入口（登录 + 主框架）
css/ruoyi.css     若依风格样式
js/app.js         核心：登录鉴权 / 路由标签 / CRUD / 图表 / mock
js/business.js    PS 租赁平台业务模块
```
