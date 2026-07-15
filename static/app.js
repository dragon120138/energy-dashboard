/* ===== State ===== */
const S = {
  data: null, monthIdx: 0, metric: 'generation', province: null,
  playing: false, timer: null,
  charts: { map: null, pie: null, trend: null },
  chat: { history: [], loading: false }
};
const METRICS = {
  generation: '发电量', consumption: '消费量', netflow: '净流入'
};
const GEN_COLORS = { thermal:'#ff6b35', hydro:'#00d4ff', wind:'#00e676', solar:'#ffd600', nuclear:'#ab47bc' };
const GEN_LABELS = { thermal:'火电', hydro:'水电', wind:'风电', solar:'太阳能', nuclear:'核电' };

/* ===== Init ===== */
async function init() {
  try {
    const [dataRes, mapRes] = await Promise.all([
      fetch('/api/data'), fetch('/china.geojson')
    ]);
    S.data = await dataRes.json();
    const geo = await mapRes.json();
    echarts.registerMap('china', geo);
    initMap(); initPie(); initTrend();
    initMonthControl(); initMetricToggle(); initChat();
    updateView();
    document.getElementById('loading').style.display = 'none';
    document.getElementById('app').style.display = 'grid';
    window.addEventListener('resize', () => {
      Object.values(S.charts).forEach(c => c && c.resize());
    });
  } catch (e) {
    document.getElementById('loading').innerHTML = '<p style="color:#ff6b35">加载失败: ' + e.message + '</p>';
  }
}

/* ===== Helpers ===== */
function curMonth() { return S.data.months[S.monthIdx]; }
function provGenTotal(name, month) {
  const m = S.data.provinces[name].monthly[month];
  return Object.values(m.generation).reduce((a, b) => a + b, 0);
}
function provValue(name, month) {
  const m = S.data.provinces[name].monthly[month];
  if (S.metric === 'generation') return provGenTotal(name, month);
  if (S.metric === 'consumption') return m.consumption;
  return m.import - m.export;
}
function fmt(n) { return Math.abs(n) < 10 ? n.toFixed(2) : n.toFixed(1); }

/* ===== Map ===== */
function initMap() {
  S.charts.map = echarts.init(document.getElementById('map-chart'));
  S.charts.map.on('click', params => {
    if (params.seriesType === 'map' && S.data.provinces[params.name]) {
      S.province = params.name;
      updateSidePanel();
    }
  });
}
function updateMap() {
  const month = curMonth();
  const provData = Object.keys(S.data.provinces).map(name => ({
    name, value: +provValue(name, month).toFixed(2)
  }));
  const vals = provData.map(d => d.value);
  let minVal = Math.min(...vals), maxVal = Math.max(...vals);
  if (S.metric === 'netflow') { minVal = Math.min(minVal, -5); maxVal = Math.max(maxVal, 5); }
  else { minVal = 0; }

  let colorRange;
  if (S.metric === 'netflow') {
    colorRange = ['#00e676', '#1a2340', '#1a2340', '#ff6b35'];
  } else {
    colorRange = ['#1a2340', '#0d47a1', '#1976d2', '#00d4ff', '#ffeb3b', '#ff6b35'];
  }

  const flowData = S.data.flows.map(f => {
    const v = f.monthly[month];
    return {
      coords: [f.from_coords, f.to_coords], value: v,
      from: f.from, to: f.to,
      lineStyle: {
        width: Math.max(1, Math.log(v + 1) * 2.8),
        opacity: 0.4 + Math.min(0.45, v / 12),
        curveness: 0.3
      }
    };
  });

  S.charts.map.setOption({
    backgroundColor: 'transparent',
    tooltip: {
      trigger: 'item',
      backgroundColor: 'rgba(10,14,26,.95)', borderColor: '#2a3554',
      textStyle: { color: '#e0e6f0', fontSize: 12 },
      formatter: p => {
        if (p.seriesType === 'lines') return `<b>${p.data.from} → ${p.data.to}</b><br/>输电量: ${p.value} TWh`;
        const v = p.value;
        if (v === undefined || v === null) return `<b>${p.name}</b><br/>暂无数据`;
        const lbl = METRICS[S.metric];
        let extra = '';
        if (S.data.provinces[p.name]) {
          const m = S.data.provinces[p.name].monthly[month];
          const gen = provGenTotal(p.name, month);
          extra = `<br/>发电量: ${gen.toFixed(1)} | 消费量: ${m.consumption} | 净流入: ${(m.import-m.export).toFixed(1)}`;
        }
        return `<b>${p.name}</b><br/>${lbl}: ${fmt(v)} TWh${extra}`;
      }
    },
    visualMap: {
      type: 'continuous', seriesIndex: 0, min: minVal, max: maxVal,
      inRange: { color: colorRange },
      text: ['高', '低'], textStyle: { color: '#8090b0', fontSize: 10 },
      left: 12, bottom: 30, itemHeight: 80, calculable: false
    },
    geo: {
      map: 'china', roam: true, zoom: 1.15, center: [105, 36],
      itemStyle: { areaColor: '#1a2340', borderColor: '#2a3554', borderWidth: 0.5 },
      emphasis: { itemStyle: { areaColor: '#2a4060' }, label: { color: '#fff', fontSize: 9 } },
      label: { show: false }
    },
    series: [
      { name: METRICS[S.metric], type: 'map', geoIndex: 0, data: provData },
      {
        name: '跨省输电', type: 'lines', coordinateSystem: 'geo', geoIndex: 0, zlevel: 2,
        effect: { show: true, period: 4, trailLength: 0.3, symbol: 'arrow', symbolSize: 6, color: '#ffaa00' },
        lineStyle: { color: '#ff6b35', opacity: 0.6, curveness: 0.3 },
        data: flowData
      }
    ]
  }, true);
}

/* ===== Indicators ===== */
function updateIndicators() {
  const month = curMonth();
  let totalGen = 0, totalCons = 0, totalFlow = 0, totalRenew = 0;
  for (const [name, p] of Object.entries(S.data.provinces)) {
    const m = p.monthly[month];
    const g = m.generation;
    totalGen += Object.values(g).reduce((a, b) => a + b, 0);
    totalCons += m.consumption;
    totalRenew += g.wind + g.solar + g.hydro + g.nuclear;
  }
  for (const f of S.data.flows) totalFlow += f.monthly[month];
  document.getElementById('total-gen').textContent = totalGen.toFixed(1);
  document.getElementById('total-cons').textContent = totalCons.toFixed(1);
  document.getElementById('total-flow').textContent = totalFlow.toFixed(1);
  document.getElementById('renewable-ratio').textContent = (totalRenew / totalGen * 100).toFixed(1);
}

/* ===== Side Panel ===== */
function updateSidePanel() {
  if (!S.province) return;
  const month = curMonth();
  const m = S.data.provinces[S.province].monthly[month];
  const gen = m.generation;
  const totalGen = Object.values(gen).reduce((a, b) => a + b, 0);
  const netFlow = m.import - m.export;
  const selfSuff = m.consumption > 0 ? (totalGen / m.consumption * 100) : 0;

  document.getElementById('province-name').textContent = '📍 ' + S.province;
  document.getElementById('stat-gen').textContent = totalGen.toFixed(2) + ' TWh';
  document.getElementById('stat-cons').textContent = m.consumption.toFixed(2) + ' TWh';
  document.getElementById('stat-netflow').textContent = (netFlow >= 0 ? '+' : '') + netFlow.toFixed(2) + ' TWh';
  document.getElementById('stat-self-suff').textContent = selfSuff.toFixed(1) + '%';
  updatePie(gen); updateTrend();
}

/* ===== Pie Chart ===== */
function initPie() { S.charts.pie = echarts.init(document.getElementById('pie-chart')); }
function updatePie(gen) {
  S.charts.pie.setOption({
    tooltip: { trigger: 'item', backgroundColor: 'rgba(10,14,26,.95)', borderColor: '#2a3554', textStyle: { color: '#e0e6f0', fontSize: 11 } },
    legend: { bottom: 0, textStyle: { color: '#8090b0', fontSize: 9 }, itemWidth: 8, itemHeight: 8 },
    series: [{
      type: 'pie', radius: ['30%', '60%'], center: ['50%', '42%'],
      data: Object.entries(gen).map(([k, v]) => ({ name: GEN_LABELS[k], value: v, itemStyle: { color: GEN_COLORS[k] } })),
      label: { color: '#a0b0d0', fontSize: 9, formatter: '{d}%' },
      itemStyle: { borderColor: '#0a0e1a', borderWidth: 2 },
      animationType: 'scale', animationDuration: 500
    }]
  }, true);
}

/* ===== Trend Chart ===== */
function initTrend() { S.charts.trend = echarts.init(document.getElementById('trend-chart')); }
function updateTrend() {
  const months = S.data.months;
  const genData = [], consData = [];
  for (const m of months) {
    const md = S.data.provinces[S.province].monthly[m];
    genData.push(+Object.values(md.generation).reduce((a, b) => a + b, 0).toFixed(2));
    consData.push(md.consumption);
  }
  // Mark current month
  S.charts.trend.setOption({
    tooltip: { trigger: 'axis', backgroundColor: 'rgba(10,14,26,.95)', borderColor: '#2a3554', textStyle: { color: '#e0e6f0', fontSize: 11 } },
    legend: { top: 0, textStyle: { color: '#8090b0', fontSize: 9 }, itemWidth: 8, itemHeight: 8 },
    grid: { top: 25, left: 35, right: 12, bottom: 25 },
    xAxis: { type: 'category', data: months, axisLabel: { color: '#8090b0', fontSize: 7, rotate: 35 }, axisLine: { lineStyle: { color: '#2a3554' } } },
    yAxis: { type: 'value', axisLabel: { color: '#8090b0', fontSize: 8 }, splitLine: { lineStyle: { color: '#1a2340' } } },
    series: [
      { name: '发电量', type: 'line', smooth: true, data: genData, lineStyle: { width: 2 }, itemStyle: { color: '#00d4ff' }, areaStyle: { color: 'rgba(0,212,255,.08)' }, markLine: { silent: true, symbol: 'none', data: [{ xAxis: S.monthIdx, lineStyle: { color: '#ff6b35', type: 'solid', width: 1.5 } }] } },
      { name: '消费量', type: 'line', smooth: true, data: consData, lineStyle: { width: 2 }, itemStyle: { color: '#ff6b35' } }
    ]
  }, true);
}

/* ===== Month Control ===== */
function initMonthControl() {
  const slider = document.getElementById('month-slider');
  const label = document.getElementById('month-label');
  const playBtn = document.getElementById('play-btn');
  slider.addEventListener('input', () => {
    S.monthIdx = +slider.value;
    label.textContent = curMonth();
    updateView();
  });
  playBtn.addEventListener('click', () => {
    S.playing = !S.playing;
    playBtn.textContent = S.playing ? '⏸' : '▶';
    if (S.playing) {
      S.timer = setInterval(() => {
        S.monthIdx = (S.monthIdx + 1) % 12;
        slider.value = S.monthIdx;
        label.textContent = curMonth();
        updateView();
      }, 1800);
    } else clearInterval(S.timer);
  });
}

/* ===== Metric Toggle ===== */
function initMetricToggle() {
  document.querySelectorAll('.metric-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.metric-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      S.metric = btn.dataset.metric;
      updateMap();
    });
  });
}

/* ===== Update View ===== */
function updateView() {
  document.getElementById('month-label').textContent = curMonth();
  updateMap(); updateIndicators();
  if (S.province) updateSidePanel();
}

/* ===== Chat ===== */
function initChat() {
  const input = document.getElementById('chat-input');
  const send = document.getElementById('chat-send');
  send.addEventListener('click', () => doSend());
  input.addEventListener('keydown', e => { if (e.key === 'Enter') doSend(); });
  document.querySelectorAll('.suggestion-btn').forEach(btn => {
    btn.addEventListener('click', () => { input.value = btn.dataset.prompt; doSend(); });
  });
}
function addMsg(role, content) {
  const container = document.getElementById('chat-messages');
  const el = document.createElement('div');
  el.className = 'chat-msg ' + role;
  el.innerHTML = `<div class="msg-avatar">${role === 'user' ? '👤' : '⚡'}</div><div class="msg-bubble">${content}</div>`;
  container.appendChild(el);
  container.scrollTop = container.scrollHeight;
  return el;
}
async function doSend() {
  const input = document.getElementById('chat-input');
  const text = input.value.trim();
  if (!text || S.chat.loading) return;
  input.value = '';
  S.chat.loading = true;
  document.getElementById('chat-send').disabled = true;
  addMsg('user', text);
  S.chat.history.push({ role: 'user', content: text });

  const msgEl = addMsg('assistant', '<span class="typing-indicator"><span></span><span></span><span></span></span>');
  const bubble = msgEl.querySelector('.msg-bubble');

  try {
    const resp = await fetch('/api/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        messages: S.chat.history,
        context: { province: S.province, month: curMonth(), metric: S.metric }
      })
    });
    const reader = resp.body.getReader();
    const decoder = new TextDecoder();
    let buf = '', full = '';
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buf += decoder.decode(value, { stream: true });
      const lines = buf.split('\n');
      buf = lines.pop();
      for (const line of lines) {
        if (!line.startsWith('data:')) continue;
        const payload = line.slice(5).trim();
        if (payload === '[DONE]') continue;
        try {
          const obj = JSON.parse(payload);
          if (obj.error) { full = '⚠ 错误: ' + obj.error; break; }
          const delta = obj.choices?.[0]?.delta?.content;
          if (delta) { full += delta; bubble.innerHTML = renderMd(full); scrollChat(); }
        } catch (e) {}
      }
    }
    if (!full) full = '（空响应）';
    bubble.innerHTML = renderMd(full);
    S.chat.history.push({ role: 'assistant', content: full });
  } catch (e) {
    bubble.textContent = '⚠ 请求失败: ' + e.message;
  }
  scrollChat();
  S.chat.loading = false;
  document.getElementById('chat-send').disabled = false;
}
function scrollChat() {
  const c = document.getElementById('chat-messages');
  c.scrollTop = c.scrollHeight;
}
function renderMd(text) {
  return text
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/\*\*(.+?)\*\*/g, '<b>$1</b>')
    .replace(/`(.+?)`/g, '<code style="background:rgba(0,212,255,.1);padding:1px 4px;border-radius:2px;font-size:11px">$1</code>')
    .replace(/\n/g, '<br>');
}

/* ===== Start ===== */
window.addEventListener('load', init);
