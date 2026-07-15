# 全国电力运行态势分析系统

深色主题 · ECharts 中国地图 · DeepSeek AI 政策助手

## 快速体验

1. **获取 DeepSeek API Key**：去 [platform.deepseek.com](https://platform.deepseek.com) 注册，新用户有免费额度
2. **创建 `apikey.txt`**：在项目根目录（和 `app.py` 同一级）新建文件，只写一行你的 key
3. **安装依赖**：
   ```
   pip install flask requests
   ```
4. **启动**：
   ```
   python app.py
   ```
5. 浏览器打开 **http://localhost:5000**

如果不创建 `apikey.txt`，地图和数据面板可以正常使用，AI 对话会提示未配置。

## 操作说明

- **头部滑块**：切换 2024-07 ~ 2025-06 各月数据，点 ▶ 自动轮播
- **发电量/消费量/净流入**：切换地图指标
- **点击地图省份**：右侧弹出该省发电结构饼图 + 12 月趋势
- **底部 AI 面板**：点击建议按钮或自由提问

## 数据说明

数据为基于国家统计局/中电联公开统计口径的模拟数据，仅供演示参考。
