# 荷兰超市比价 · Supermarkt Radar

一个静态网站 + 一个 Python 爬虫，帮你在荷兰买菜省钱：

- **每周促销**：全荷兰超市的本周促销放在一个页面里（Jumbo、ALDI、Hoogvliet、Dirk、DekaMarkt…）。
  按你选的**优先分类**（默认：汤类、肉类）和**常去超市**（默认：Jumbo → AH → ALDI → Hoogvliet）排在最前面，
  可以按分类或按超市分组、搜索、按折扣或结束日期排序。
- **比价搜索**：在约 8.8 万件商品里搜索，按**每公斤 / 每升单价**排序，并用条形图显示每家最便宜的那件。
  可以直接输入中文（番茄汤、鸡胸肉、牛奶…），会自动换成荷兰语关键词。
- **我的偏好**：选优先分类、常去超市和顺序，只保存在你自己的浏览器里。
- 中文 / Nederlands / English，手机和电脑都能用，自动跟随深色模式。

## 数据从哪里来

| 超市 | 商品价格（比价用） | 本周促销 |
|---|---|---|
| Jumbo | 官网（jumbo.com 网站自己用的公开接口） | 官网 |
| ALDI | 官网（aldi.nl 页面里的数据） | 官网 |
| Hoogvliet | 开放数据 | 官网，**只能在家里抓**（见下文） |
| Albert Heijn | 开放数据 | 官网 Bonus，**只能在家里抓**（见下文） |
| Dirk、DekaMarkt | 开放数据 | 官网 /aanbiedingen 页面 |
| PLUS、SPAR、Vomar、Poiesz | 开放数据 | 暂无 |

“开放数据” 是 [Checkjebon.nl](https://github.com/supermarkt/checkjebon) 每天更新的价格数据集（MIT 许可，明确允许再利用），
只有常规价格，没有促销。网站的“我的偏好 → 数据来源”里能看到每家超市当前的数据状态。

### 为什么 AH 和 Hoogvliet 要在家里抓

AH 和 Hoogvliet 的网站会拦截数据中心 / 云服务器的 IP（AH 返回 “Toegang geblokkeerd”，Hoogvliet 弹出浏览器验证）。
在你家里的普通网络上，它们的促销页可以正常打开，所以在自己电脑上运行：

```bash
python -m scraper --home --only ah,hoogvliet
```

这会读取 AH Bonus 和 Hoogvliet 的本周促销，其他超市的数据保持不变。
如果用了下面的 GitHub 自动更新，再把数据推上去：

```bash
git add site/data && git commit -m "AH + Hoogvliet 本周促销" && git push
```

说明：AH 模块是按 AH 页面的通用结构写的，因为在云端被拦截，**还没有实测过**；如果它报
`no offers recognised`，说明页面结构不同，需要再调整（数据会自动退回开放数据，不会出错）。
Hoogvliet 的促销页不写日期，程序按它的促销周（周三到周二）估算结束日，网页上会显示“约至…”。

## 在自己电脑上运行

需要 Python 3.10 以上，爬虫只用标准库。建议再装 Pillow（`pip install pillow`），
它会把促销图片压缩成约 10 kB 的 WebP 缩略图；不装也能运行，只是保存原图。

```bash
python -m scraper            # 抓取所有超市，写到 site/data（约 6 分钟，Jumbo 最慢）
python -m scraper --home     # 在家里：同时抓 AH Bonus 和 Hoogvliet 促销
python -m scraper --only jumbo,aldi   # 只更新部分超市，其余保留上次数据
python -m scraper --no-photos         # 不下载促销图片

python -m http.server 8000 --directory site
# 浏览器打开 http://localhost:8000
```

某家超市抓取失败时，程序会保留它上一次还没过期的促销，不会让页面变空。

促销图片会下载到 `site/data/img/<超市>/`，网页优先用这些本地图片；
本地没有时（比如刚 clone 下来的仓库），自动改用超市服务器上的原图。

## 自动更新并发布（GitHub Pages，免费）

1. 在 GitHub 新建一个仓库，把整个文件夹推上去。
2. 仓库 **Settings → Pages → Build and deployment → Source** 选 **GitHub Actions**。
3. `.github/workflows/update.yml` 每天早上 05:23（荷兰冬令时）自动抓取并发布网站，
   也可以在 Actions 页面点 “Run workflow” 手动运行。
   促销数据每天存进仓库；大的商品价格表每周一存一次；促销图片不进仓库，存在 Actions 的缓存里。
   这样仓库不会越来越大。
4. AH / Hoogvliet：按上面的方法在家里抓完后 `git push`，网站会马上重新发布，这些促销会一直保留到过期。

网站地址是 `https://<你的用户名>.github.io/<仓库名>/`。

## 目录结构

```
scraper/                 爬虫（Python 标准库）
  __main__.py            入口：python -m scraper，合并数据、写 site/data
  categories.py          24 个统一分类：规则 + 用 Jumbo/ALDI 货架训练的商品名分类器
  images.py              下载促销图片并压缩成 WebP 缩略图；--bundle 打包
  http.py  util.py  generic.py
  stores/                每家超市一个模块
    jumbo.py  aldi.py  detailresults.py (Dirk + DekaMarkt)  ah.py  hoogvliet.py  opendata.py
site/                    静态网站，不需要构建
  index.html  style.css  app.js
  data/                  爬虫输出：meta.json、promos.json、products/<超市>.json、img/（图片，不进仓库）
.github/workflows/update.yml
```

想改默认设置（比如默认优先分类、默认常去超市），改 `site/app.js` 开头的
`DEFAULT_CATS`、`DEFAULT_MINE`、`DEFAULT_ORDER`。中文搜索词典在同一个文件的 `ZH` 里，可以随时加词。

## 分类是怎么来的

Jumbo 和 ALDI 的商品自带货架分类，直接对应到 24 个统一分类。
其他超市只有商品名，用 Jumbo + ALDI 约 1.9 万件商品训练的朴素贝叶斯分类器来判断（抽样测试准确率约 85%），
再加少量关键词规则（比如汤、素食、鸡蛋、酒）。所以偶尔会有分错的商品。

## 限制和说明

- 价格以超市官网 / 门店为准，可能有地区差异；本站与任何超市无关，只做比价参考。
- 抓取很克制：每个网站两次请求之间至少间隔 0.35 秒，一天一次，只读公开页面；
  遇到拦截就停下并使用开放数据，不会尝试绕过。
- Lidl 的搜索接口需要授权（返回 401），PLUS 的网站是动态应用，这两家目前只有（或没有）开放数据。
- 促销卡片的图片是下载下来的缩略图，所以在 Claude 的预览里也能显示。
  Claude 的预览页最多放 512 个文件，所以发布到那里之前要先运行 `python -m scraper --bundle`：
  它把图片按分类打包成大约 30 个 JSON 文件，网页滚动到哪一类就加载哪一包。GitHub Pages 不需要这一步。
  比价搜索里的商品小图（8.8 万张）没有下载，直接从超市服务器加载：部署到 GitHub Pages 后能看到，
  在 Claude 预览里因为外部图片被屏蔽而不显示。
- AH 和 Hoogvliet 的促销图片也只在家里运行 `--home` 时下载；云端只用它们服务器上的原图。
