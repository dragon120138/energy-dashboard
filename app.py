# -*- coding: utf-8 -*-
"""Flask backend: data API + streaming AI proxy."""
import json, os
from flask import Flask, request, jsonify, Response, stream_with_context, send_from_directory
import requests
from _config import get_credential

app = Flask(__name__, static_folder='static', static_url_path='')

DS_API_KEY = get_credential()
DS_BASE = 'https://api.deepseek.com/v1'
DS_MODEL = 'deepseek-chat'

# --- Load data ---
with open('data/electricity.json', 'r', encoding='utf-8') as f:
    DATA = json.load(f)

SYSTEM_PROMPT = """你是国家能源局局长的专业助手，专精电力政策领域。

核心职责：
1. 电力供需形势分析与预警
2. 跨省电力输送格局评估与优化建议
3. 新能源发展与并网政策建议
4. 电力市场化改革推进策略
5. 电力安全保供与应急响应

政策法规储备：
- 《电力法》(2018修正)、《可再生能源法》(2009修正)
- 中发〔2015〕9号文 电力体制改革
- 发改体改〔2022〕118号 全国统一电力市场体系
- 《"十四五"现代能源体系规划》
- 《新型电力系统发展蓝皮书》(2023)

回答要求：
- 简洁专业，直击要害，不写空话套话
- 数据驱动，引用具体数字
- 政策建议区分短期/中长期，具体可操作
- 必要时引用法规条文或政策文件编号
- 涉及不确定性时明确说明"""


def _build_prompt(context):
    prompt = SYSTEM_PROMPT
    prov = context.get('province')
    month = context.get('month')
    metric = context.get('metric', 'generation')
    metric_label = {'generation': '发电量', 'consumption': '消费量', 'netflow': '净流入'}.get(metric, '发电量')
    if prov and month:
        prompt += f"\n\n--- 当前视图上下文 ---\n用户关注省份: {prov}\n查看月份: {month}\n当前指标: {metric_label}"
        prov_data = DATA['provinces'].get(prov, {})
        monthly = prov_data.get('monthly', {}).get(month, {})
        if monthly:
            prompt += f"\n该省当月数据(JSON):\n{json.dumps(monthly, ensure_ascii=False, indent=2)}"
            trend = []
            for m in DATA['months']:
                md = prov_data.get('monthly', {}).get(m, {})
                gen = sum(md.get('generation', {}).values()) if md else 0
                trend.append(f"{m}: {gen:.1f}/{md.get('consumption',0):.1f}")
            prompt += "\n该省12月趋势:\n" + "\n".join(trend)
    if month:
        tg = sum(sum(p['monthly'].get(month,{}).get('generation',{}).values()) for p in DATA['provinces'].values())
        tc = sum(p['monthly'].get(month,{}).get('consumption',0) for p in DATA['provinces'].values())
        tf = sum(f['monthly'].get(month,0) for f in DATA['flows'])
        prompt += f"\n\n--- 全国概览({month}) ---\n发电量:{tg:.1f}TWh 消费量:{tc:.1f}TWh 跨省输电:{tf:.1f}TWh"
    return prompt


@app.route('/')
def index():
    return send_from_directory('static', 'index.html')


@app.route('/api/data')
def get_data():
    return jsonify(DATA)


@app.route('/api/debug')
def debug():
    return jsonify({'loaded': bool(DS_API_KEY), 'len': len(DS_API_KEY), 'prefix': DS_API_KEY[:6] if DS_API_KEY else 'N/A'})


@app.route('/api/chat', methods=['POST'])
def chat():
    body = request.json or {}
    messages = body.get('messages', [])
    context = body.get('context', {})
    if not DS_API_KEY:
        return jsonify({'error': 'credential not configured'}), 500
    prompt = _build_prompt(context)

    def generate():
        try:
            resp = requests.post(
                f'{DS_BASE}/chat/completions',
                headers={'Authorization': f'Bearer {DS_API_KEY}', 'Content-Type': 'application/json'},
                json={
                    'model': DS_MODEL,
                    'messages': [{'role': 'system', 'content': prompt}] + messages,
                    'stream': True,
                    'temperature': 0.7,
                    'max_tokens': 2048,
                },
                stream=True, timeout=90,
            )
            for line in resp.iter_lines():
                if line:
                    yield line.decode('utf-8') + '\n\n'
        except Exception as e:
            yield f'data: {json.dumps({"error": str(e)}, ensure_ascii=False)}\n\n'

    resp = Response(stream_with_context(generate()), content_type='text/event-stream')
    resp.headers['Cache-Control'] = 'no-cache'
    resp.headers['X-Accel-Buffering'] = 'no'
    return resp


if __name__ == '__main__':
    print(f"Credential: {'OK' if DS_API_KEY else 'MISSING'} ({len(DS_API_KEY)} chars)")
    print(f"Data: {len(DATA['provinces'])} provinces, {len(DATA['flows'])} flows")
    print("http://localhost:5000")
    app.run(host='0.0.0.0', port=5000, debug=False, threaded=True)
