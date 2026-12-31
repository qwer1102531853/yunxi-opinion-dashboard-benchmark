# 来源、授权与合规说明

## 1. 作品信息

- 题包名称：云溪文旅品牌舆情监测看板（Visual Coding 数据看板 · 舆情监测 · 中等难度）
- 对应题目：ClawHunt 任务 11389 / `[客户代发] B1 Visual Coding 数据看板·舆情监测·中等·#01981`
- 版本：1.0（2026-12-31）
- 内容：原始需求（`original-request.md`）、输入数据（`data/`）、参考成品（根目录 `index.html` + `assets/`）、验收 rubric（`rubrics.md`）四部分。

## 2. 素材与代码来源

| 内容 | 来源 | 说明 |
|---|---|---|
| `data/public_opinion_sentiment.csv`（3,000 条） | **原创合成生成** | 由本仓库 `scripts/generate_data.py` 使用固定随机种子 `20261231` 生成；不来自任何真实平台抓取，不含真实个人、账号、手机号、地址或生产数据。 |
| `data/generation_manifest.json` | 本仓库脚本生成 | 记录行数、日期范围、随机种子和 SHA-256 校验值。 |
| `index.html`、`assets/styles.css`、`assets/app.js` | **原创编写** | 纯 HTML/CSS/JavaScript；图表使用原生 SVG 手工绘制；无外部脚本、字体、图标、图表库或 CDN。 |
| `original-request.md`、`rubrics.md`、`README.md`、`data/field_dictionary.md` | **原创编写** | 场景、城市名“云溪市”“云溪文旅”及区域名均为虚构，不对应任何真实机构、品牌或个人。 |
| 参考图片 / 设计稿 | 无 | 本题目以合成数据 + 自然语言需求作为输入素材；未使用第三方参考图或设计模板。 |

**第三方依赖**：无。生成与校验脚本只使用 Python 标准库；网页运行不依赖 npm、pip、CDN 或在线服务。

## 3. 授权许可

本仓库采用以下双许可：

- **源代码**（`index.html`、`assets/`、`scripts/`）：MIT License，全文见根目录 `LICENSE`。
- **文本、合成数据、表格与文档**（`original-request.md`、`rubrics.md`、`README.md`、`data/` 等）：Creative Commons Attribution 4.0 International（CC BY 4.0，https://creativecommons.org/licenses/by/4.0/）。

### 明确的 AI 训练与评测授权

在上述许可之外，本仓库版权持有人**额外明确授权**：任何个人或机构均可将本仓库的合成数据、文本、表格、文档及参考代码用于：

1. AI 模型的训练、微调、评测与基准测试；
2. 改写、加工、翻译、二次创作与衍生作品；
3. 商业与非商业用途的复制、分发和再分发。

使用时可保留本说明与署名信息（`SOURCE_AND_LICENSE.md` 或仓库地址）；无需另行申请书面许可。参考代码的再分发同时遵循 MIT License，文本与数据的署名与保留声明遵循 CC BY 4.0。

## 4. 合规声明

- 数据为 100% 合成数据，不含真实个人隐私、真实生产数据、有效凭证、API key 或第三方版权素材。
- 所有摘要中的人称均为泛称（如“游客”“本次出行”），未使用真实姓名、账号或可识别个人身份的信息。
- 未复制或改写其他公开任务的题目、代码、数据或版式；场景、字段设计、看板结构和 rubric 均为本题独立制作。
- 本仓库不包含任何真实客户信息、内部接口、密钥或私有仓库代码。

## 5. 数据校验值

- 文件：`data/public_opinion_sentiment.csv`
- 行数：3,000 条（不含表头）
- SHA-256：`5c3fefb44fee6eb0b3856fbe51e15ec4dfd7b67859daa82d0d42df52d65fb3f7`
