# 04. 角色资产规范、Schema 校验与扩展点设计

## 1. 为什么任意 SVG 不能直接驱动骨骼动画？

行业动画引擎（Spine、Live2D、Rive、Adobe Character Animator）与静态矢量插画的本质差异在于 **结构化绑定（Rigging Contract）**：
1. 任意平铺的 SVG 仅包含无语义路径（`<path d="..."/>`），系统无法区分哪里是肩关节、哪里是前臂、哪里是脚尖旋转枢轴。
2. 任意 SVG 文件可能包含 `<script>`、`<foreignObject>` 或外链资源，直接渲染会带来安全风险，也无法被离线 Canvas 2D 光栅化导出器（`Path2D`）安全重放。

因此 VectorDance 采用 **“数据模型校验 + 语义槽位适配器 + 策略扩展点”** 三层架构，实现角色自由导入与生产级稳定性之间的平衡。

---

## 2. Character Rig Schema (`vd-character-rig/1.0`)

每个合法角色资产都必须通过前后端双向校验（`src/lib/characterSchema.ts` 与 `backend/schemas/character_rig.py`）：

| 字段模块 | 校验约束 | 作用 |
| :--- | :--- | :--- |
| `retarget_profile` | `standard \| chibi \| mecha` | 选择后端 Python 运动学重定向策略 |
| `proportions` | 9 个骨骼尺寸在安全区间内（如 `headRadius ∈ [12, 54]`） | 保证正向运动学（FK）不出现零长度除零或极度畸变 |
| `palette` | 标准 7 色 `#RRGGBB`（`skin/primary/secondary/accent/hair/ink/footwear`） | 统一控制肤色、服饰撞色、轮廓线与鞋履质感 |
| `appearance` | `garment`（5 种服装剪裁）+ `hairStyle`（5 种发型）+ `handScale` | 脱离纯火柴人，表现衣袖、领口、裤腿与大比例可读手势 |
| `joint_limits` | 12 自由度（含 `left_ankle` / `right_ankle`）满足 `-180 <= min < max <= 180` | 防止极限动作反折或穿模 |
| `custom_slots` | 可选 SVG 矢量槽位覆盖，仅放行纯净几何指令 `[MmLlHhVvCcSsQqTtAaZz]` | 供外部设计师替换头部、躯干、鞋履或 5 种手势图元 |

---

## 3. 结构化 SVG 槽位绑定规范（Figma / Illustrator 导入）

当设计师上传 `.svg` 角色文件时，`parseStructuredRigSvg` 会按以下语义 ID 提取骨骼部件并执行安全清洗：

- **必需槽位**：
  - `#vd-head`：头部基础轮廓与五官（通过 `data-viewbox` 与 `data-pivot` 声明对齐原点）。
  - `#vd-torso`：躯干服饰主体（随 `torso_scale` 自动做透视横向缩放，实现转身效果）。
- **可选扩展槽位**：
  - 肢体与鞋履：`#vd-upper-arm`、`#vd-forearm`、`#vd-thigh`、`#vd-shin`、`#vd-shoe`
  - 5 类手势切图：`#vd-hand-relaxed`、`#vd-hand-open`、`#vd-hand-orchid`（兰花指）、`#vd-hand-point`、`#vd-hand-fist`
  - 若上传的 `.svg` 未包含 `#vd-head` 与 `#vd-torso` 等绑定槽位，校验器会拒绝静默失败，直接指出缺失槽位并提供标准分层 SVG 模版下载。

---

## 4. 三大工程扩展点（Extension Points）

1. **视觉部件扩展点（`custom_slots`）**：在不修改任何渲染代码的情况下，通过 JSON 或结构化 SVG 替换任意骨骼部件与手势贴片，且 SVG 视口与 Canvas MP4/WebM 导出共享同一套 `Path2D` 管线。
2. **关节映射扩展点（`extensions.joint_gain` & `RetargetingEngine`）**：允许角色声明特定关节增益（例如扩大手部/肩部表现力、抑制膝盖弯曲），Python 引擎在 `RetargetingEngine` 中优先合并该扩展系数。
3. **运行时钩子扩展点（`registerRetargetHook`）**：开发者可在 `src/lib/characterExtensions.ts` 注册自定义帧处理插件（`strategy_plugin`）或手势回退映射（`gesture_fallback`），实现如双人同步、武器挂件、特定风格化约束等进阶扩展。
