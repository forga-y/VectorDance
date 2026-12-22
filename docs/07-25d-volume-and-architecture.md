# 07 · 2.5D 立体光影、关节无缝化与模块化架构沉淀

本轮针对截图 `image_c20ed8ea.png` 暴露的两类核心问题进行了行业对照、根因修复与引擎模块化拆分。

## 一、业界是怎么做到「逼真且有立体感」的？

| 技术路线 | 代表项目 / 工具 | 核心机制 | 与当前 SVG 方案的边界 |
| --- | --- | --- | --- |
| **2.5D 分层网格 + 视差光影** | **Live2D Cubism**、**Inochi2D**、**Spine 2D Pro** | 隐藏部位补绘（Bleed）+ Deformer 分层视差（前/中/后景不同位移倍率）+ 动态正片叠底阴影与边缘轮廓光（Rim Light）+ Glue 描边绑定 | **当前项目最匹配**：100% 保留原始 SVG 美术风格，无需 GPU 神经网络推理即可实时运行 |
| **真实 3D 骨骼蒙皮** | Three.js / VRM / Blender / Mixamo | 真实三角面网格 + PBR 法线贴图 + 实时阴影贴图 | 转身 360° 完全真实，但需要建模/绑骨，无法直接驱动平铺 2D SVG 原画 |
| **视频驱动神经渲染** | LivePortrait / AniPortrait / MimicMotion | 隐式关键点 + Diffusion/GAN 像素生成 | 能做到真人级逼真，但依赖后端重型 GPU 且非矢量、不可无损缩放导出 |

> **关键结论**：平面 2D SVG 想脱离「纸片感」，工业界标准答案不是暴力拉伸轮廓，而是引入 **2.5D 多平面视差 + 圆柱体受光/暗面/轮廓光 + 层间接触阴影（Contact AO）+ 背侧肢体景深压暗**。

## 二、`image_c20ed8ea.png` 根因与已落地修复

1. **左臂肘部破口与肩部白块**：原画左臂预弯曲约 115°，切分后在伸直时暴露扇形空洞；已新增 **`mesh/sleeveBridge.ts`**，扩大预弯袖口羽化圆帽半径（≥18 SVG 单位），并在肩/肘/腕底层补充同色织物/肤色无缝过渡桥与袖口投影，消除破口与悬浮椭圆感。
2. **手腕接缝突兀**：在左右手腕处新增 **`drawWristCuffBridge`** 皮肤过渡段与轻柔袖口投影，手臂大角度摆动时依然自然衔接。
3. **「像一片纸」缺乏体积感**：新增 **`lighting/depthPipeline.ts`** 与 2.5D 转身解算：
   - **剪影遮罩圆柱光影**（offscreen `source-atop`）：主光高光、背光暗部与冷色边缘光严格裁切在图层真实 alpha 内，零矩形阴影溢边；
   - **层间接触阴影（AO）**：下巴→衣领、上衣下摆→裙片、双麻花辫→胸前衣身均随动态投射柔和投影；
   - **分层轨道视差（Yaw Parallax）**：后发、后裙、躯干、前裙、双辫与头部随转身角度产生真实前后位移差，并加入后侧肢体景深压暗；
   - **裙摆体积渐变**：随转身角度平移明暗交界线，增强布料立体折面感。
   - 可在角色资产库底部悬浮胶囊点击 **`2.5D` / `平面`** 一键对比效果。

## 三、职责边界与文件拆分规范

所有核心能力均保持在独立包 **`packages/character-engine/`** 内（零 React / 零 `src/` 反向依赖），并拆分为单一职责小模块：

- `packages/character-engine/src/types/`：`engine.ts`（渲染与姿态契约）、`rigSpec.ts`（角色规格契约）、`index.ts`（出口）
- `packages/character-engine/src/math/geometry.ts`：纯 2D 向量与 DQS 双骨变换数学
- `packages/character-engine/src/mesh/meshRasterizer.ts`：仿射三角形与 DQS 网格光栅化
- `packages/character-engine/src/mesh/sleeveBridge.ts`：预弯袖切分、肩窝/肘部/手腕无缝桥接
- `packages/character-engine/src/lighting/depthPipeline.ts`：2.5D 圆柱光影、AO 投影、轨道视差与景深压暗
- `packages/character-engine/src/rig/`：`poseSolver.ts`（FK+偏航角解算）、`limbRenderer.ts`（四肢渲染）、`overlayRenderer.ts`（骨骼调试线）
- `packages/character-engine/src/layeredRigRenderer.ts`：轻量渲染编排器（仅串联各子模块）
- `src/features/characters/`：将原 870 行 `CharacterBlueprintView.tsx` 拆分为 `CharacterRosterRail.tsx`、`CharacterInspectorPanel.tsx`、`CharacterTestCapsule.tsx` 与轻量容器 `CharacterBlueprintView.tsx`
