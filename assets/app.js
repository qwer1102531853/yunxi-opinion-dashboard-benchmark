(function () {
  'use strict';

  const DATA_URL = 'data/public_opinion_sentiment.csv';
  const CHANNEL_ORDER = ['微博', '抖音', '小红书', '新闻客户端', '微信公众号', '本地论坛'];
  const SENTIMENT_ORDER = ['正面', '中性', '负面'];
  const TOPIC_ORDER = ['景区服务', '交通出行', '住宿餐饮', '门票预约', '文化活动', '生态环境', '价格投诉', '其他'];
  const REGION_ORDER = ['云溪古城', '青岚山', '白鹭湖', '溪南古镇', '市区', '其他'];
  const SENTIMENT_COLORS = { '正面': '#1b9a6b', '中性': '#73849b', '负面': '#d84760' };
  const SENTIMENT_CLASS = { '正面': 'positive', '中性': 'neutral', '负面': 'negative' };
  const CSV_COLUMNS = ['post_id', 'published_date', 'channel', 'sentiment', 'topic', 'region', 'heat_score', 'engagement', 'keywords', 'summary'];

  const state = {
    rows: [],
    filtered: [],
    sortKey: 'date',
    sortDir: 'desc',
    page: 1,
    pageSize: 10,
    trendMetric: 'mentions',
    minDate: '',
    maxDate: ''
  };

  const $ = (id) => document.getElementById(id);
  const el = {
    startDate: $('startDate'), endDate: $('endDate'),
    channelFilter: $('channelFilter'), sentimentFilter: $('sentimentFilter'),
    topicFilter: $('topicFilter'), regionFilter: $('regionFilter'),
    searchInput: $('searchInput'), resetBtn: $('resetBtn'), exportBtn: $('exportBtn'),
    resultCount: $('resultCount'), metaRange: $('metaRange'), metaRows: $('metaRows'),
    kpiTotal: $('kpiTotal'), kpiTotalSub: $('kpiTotalSub'),
    kpiPositiveRate: $('kpiPositiveRate'), kpiPositiveCount: $('kpiPositiveCount'),
    kpiNegativeRate: $('kpiNegativeRate'), kpiNegativeCount: $('kpiNegativeCount'),
    kpiEngagement: $('kpiEngagement'), kpiEngagementSub: $('kpiEngagementSub'),
    trendChart: $('trendChart'), channelChart: $('channelChart'),
    sentimentDonut: $('sentimentDonut'), sentimentLegend: $('sentimentLegend'),
    topicChart: $('topicChart'), regionTable: $('regionTable'),
    hotWords: $('hotWords'), wordCountHint: $('wordCountHint'),
    tableBody: $('tableBody'), tableSummary: $('tableSummary'),
    prevPage: $('prevPage'), nextPage: $('nextPage'), pageInfo: $('pageInfo'),
    tooltip: $('tooltip'),
    insightChannel: $('insightChannel'), insightChannelText: $('insightChannelText'),
    insightTopic: $('insightTopic'), insightTopicText: $('insightTopicText'),
    insightPeak: $('insightPeak'), insightPeakText: $('insightPeakText')
  };

  function fmt(n) {
    return Number(n || 0).toLocaleString('en-US');
  }

  function pct(part, total) {
    return total ? ((part / total) * 100).toFixed(1) + '%' : '0.0%';
  }

  function escapeHtml(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, (c) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[c]));
  }

  function emptyHTML(message) {
    return '<div class="chart-empty">' + escapeHtml(message) + '</div>';
  }

  function parseCSV(text) {
    const table = [];
    let row = [];
    let field = '';
    let inQuotes = false;
    for (let i = 0; i < text.length; i += 1) {
      const ch = text[i];
      if (inQuotes) {
        if (ch === '"') {
          if (text[i + 1] === '"') {
            field += '"';
            i += 1;
          } else {
            inQuotes = false;
          }
        } else {
          field += ch;
        }
      } else if (ch === '"') {
        inQuotes = true;
      } else if (ch === ',') {
        row.push(field);
        field = '';
      } else if (ch === '\n') {
        row.push(field);
        if (row.some((v) => v !== '')) table.push(row);
        row = [];
        field = '';
      } else if (ch !== '\r') {
        field += ch;
      }
    }
    if (field !== '' || row.length) {
      row.push(field);
      if (row.some((v) => v !== '')) table.push(row);
    }
    if (!table.length) return [];
    const header = table.shift().map((h) => h.replace(/^\ufeff/, ''));
    return table.filter((r) => r.length === header.length).map((values) => {
      const obj = {};
      header.forEach((h, idx) => { obj[h] = values[idx]; });
      return obj;
    });
  }

  function uniqueOrdered(rows, key, preferred) {
    const present = new Set(rows.map((r) => r[key]));
    const out = preferred.filter((v) => present.has(v));
    rows.forEach((r) => { if (!out.includes(r[key])) out.push(r[key]); });
    return out;
  }

  function fillSelect(select, allLabel, values) {
    select.innerHTML = '<option value="all">' + escapeHtml(allLabel) + '</option>' +
      values.map((v) => '<option value="' + escapeHtml(v) + '">' + escapeHtml(v) + '</option>').join('');
  }

  function groupCount(rows, key) {
    const map = new Map();
    rows.forEach((r) => map.set(r[key], (map.get(r[key]) || 0) + 1));
    return map;
  }

  function sortedEntries(map) {
    return Array.from(map.entries()).sort((a, b) => b[1] - a[1] || String(a[0]).localeCompare(String(b[0]), 'zh-CN'));
  }

  function datesBetween(start, end) {
    if (!start || !end || start > end) return [];
    const out = [];
    const [sy, sm, sd] = start.split('-').map(Number);
    const [ey, em, ed] = end.split('-').map(Number);
    const cur = new Date(Date.UTC(sy, sm - 1, sd));
    const last = new Date(Date.UTC(ey, em - 1, ed));
    while (cur <= last && out.length < 1000) {
      out.push(cur.toISOString().slice(0, 10));
      cur.setUTCDate(cur.getUTCDate() + 1);
    }
    return out;
  }

  function niceMax(maxValue) {
    if (maxValue <= 0) return 4;
    const rough = maxValue / 4;
    const mag = Math.pow(10, Math.floor(Math.log10(rough)));
    const normalized = rough / mag;
    let step;
    if (normalized <= 1) step = 1;
    else if (normalized <= 2) step = 2;
    else if (normalized <= 5) step = 5;
    else step = 10;
    step *= mag;
    return Math.ceil(maxValue / step) * step;
  }

  function updatePresetButtons() {
    const start = el.startDate.value;
    const end = el.endDate.value;
    let active = '';
    if (start === state.minDate && end === state.maxDate) active = 'all';
    else if (start === '2026-09-01' && end === '2026-09-30') active = 'sep';
    else if (start === '2026-10-01' && end === '2026-10-31') active = 'oct';
    else if (start === '2026-11-01' && end === '2026-11-30') active = 'nov';
    document.querySelectorAll('.preset-btn').forEach((btn) => {
      btn.classList.toggle('is-active', btn.dataset.preset === active);
    });
  }

  function updateSortButtons() {
    document.querySelectorAll('.sort-btn').forEach((btn) => {
      if (btn.dataset.sort === state.sortKey) {
        btn.setAttribute('aria-sort', state.sortDir === 'asc' ? 'ascending' : 'descending');
      } else {
        btn.removeAttribute('aria-sort');
      }
    });
  }

  function applyFilters() {
    const start = el.startDate.value;
    const end = el.endDate.value;
    const channel = el.channelFilter.value;
    const sentiment = el.sentimentFilter.value;
    const topic = el.topicFilter.value;
    const region = el.regionFilter.value;
    const q = el.searchInput.value.trim().toLowerCase();

    state.filtered = state.rows.filter((r) => {
      if (start && r.published_date < start) return false;
      if (end && r.published_date > end) return false;
      if (channel !== 'all' && r.channel !== channel) return false;
      if (sentiment !== 'all' && r.sentiment !== sentiment) return false;
      if (topic !== 'all' && r.topic !== topic) return false;
      if (region !== 'all' && r.region !== region) return false;
      if (q) {
        const haystack = [r.post_id, r.summary, r.keywords, r.topic, r.region].join(' ').toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
    state.page = 1;
    renderAll();
  }

  function renderAll() {
    const total = state.filtered.length;
    el.resultCount.innerHTML = '当前筛选 <strong>' + fmt(total) + '</strong> / ' + fmt(state.rows.length) + ' 条';
    document.body.classList.toggle('has-empty', total === 0);
    renderKpis();
    renderInsights();
    renderTrend();
    renderChannel();
    renderSentiment();
    renderTopic();
    renderRegion();
    renderHotWords();
    renderTable();
    updateSortButtons();
  }

  function renderKpis() {
    const rows = state.filtered;
    const total = rows.length;
    let positive = 0;
    let negative = 0;
    let engagement = 0;
    let heatSum = 0;
    rows.forEach((r) => {
      if (r.sentiment === '正面') positive += 1;
      if (r.sentiment === '负面') negative += 1;
      engagement += r.engagement;
      heatSum += r.heat_score;
    });
    el.kpiTotal.textContent = fmt(total);
    el.kpiTotalSub.textContent = total ? '当前筛选记录数' : '当前筛选无记录';
    el.kpiPositiveRate.textContent = pct(positive, total);
    el.kpiPositiveCount.textContent = '正面 ' + fmt(positive) + ' 条';
    el.kpiNegativeRate.textContent = pct(negative, total);
    el.kpiNegativeCount.textContent = '负面 ' + fmt(negative) + ' 条';
    el.kpiEngagement.textContent = fmt(engagement);
    el.kpiEngagementSub.textContent = '平均热度 ' + (total ? (heatSum / total).toFixed(1) : '0.0');
  }

  function renderInsights() {
    const rows = state.filtered;
    if (!rows.length) {
      el.insightChannel.textContent = '—';
      el.insightChannelText.textContent = '当前筛选无数据';
      el.insightTopic.textContent = '—';
      el.insightTopicText.textContent = '当前筛选无数据';
      el.insightPeak.textContent = '—';
      el.insightPeakText.textContent = '当前筛选无数据';
      return;
    }
    const channels = sortedEntries(groupCount(rows, 'channel'));
    if (channels.length) {
      el.insightChannel.textContent = channels[0][0];
      el.insightChannelText.textContent = fmt(channels[0][1]) + ' 条，占当前声量 ' + pct(channels[0][1], rows.length);
    }
    const negByTopic = new Map();
    const totalByTopic = new Map();
    rows.forEach((r) => {
      totalByTopic.set(r.topic, (totalByTopic.get(r.topic) || 0) + 1);
      if (r.sentiment === '负面') negByTopic.set(r.topic, (negByTopic.get(r.topic) || 0) + 1);
    });
    const negEntries = Array.from(negByTopic.entries()).sort((a, b) => b[1] - a[1] || String(a[0]).localeCompare(String(b[0]), 'zh-CN'));
    if (negEntries.length) {
      const [topic, count] = negEntries[0];
      el.insightTopic.textContent = topic;
      el.insightTopicText.textContent = '负面 ' + fmt(count) + ' 条，占该话题 ' + pct(count, totalByTopic.get(topic) || 0);
    } else {
      el.insightTopic.textContent = '无负面记录';
      el.insightTopicText.textContent = '当前筛选结果全部为正面或中性';
    }
    const daily = sortedEntries(groupCount(rows, 'published_date'));
    const topDay = daily.sort((a, b) => b[1] - a[1] || String(a[0]).localeCompare(String(b[0])))[0];
    if (topDay) {
      el.insightPeak.textContent = topDay[0];
      el.insightPeakText.textContent = '当日声量 ' + fmt(topDay[1]) + ' 条';
    }
  }

  function renderTrend() {
    const rows = state.filtered;
    if (!rows.length) {
      el.trendChart.innerHTML = emptyHTML('当前筛选条件下没有可展示的趋势数据');
      el.trendChart.setAttribute('aria-label', '声量趋势：当前筛选无数据');
      return;
    }
    const dates = Array.from(new Set(rows.map((r) => r.published_date))).sort();
    const first = dates[0];
    const last = dates[dates.length - 1];
    const axisDates = datesBetween(first, last);
    const map = new Map(axisDates.map((d) => [d, { date: d, mentions: 0, positive: 0, neutral: 0, negative: 0, engagement: 0 }]));
    rows.forEach((r) => {
      const item = map.get(r.published_date);
      if (!item) return;
      item.mentions += 1;
      item[r.sentiment === '正面' ? 'positive' : r.sentiment === '负面' ? 'negative' : 'neutral'] += 1;
      item.engagement += r.engagement;
    });
    const data = axisDates.map((d) => map.get(d));
    const isMentions = state.trendMetric === 'mentions';
    const series = isMentions
      ? [
          { key: 'mentions', name: '总声量', color: '#1f5fd0', width: 2.8 },
          { key: 'positive', name: '正面', color: '#1b9a6b', width: 1.7 },
          { key: 'negative', name: '负面', color: '#d84760', width: 1.7 }
        ]
      : [{ key: 'engagement', name: '互动量', color: '#cf8418', width: 2.8 }];

    const W = 800;
    const H = 320;
    const M = { l: 52, r: 18, t: 34, b: 38 };
    const pw = W - M.l - M.r;
    const ph = H - M.t - M.b;
    const maxValue = Math.max(1, ...data.map((d) => d[series[0].key]));
    const yMax = niceMax(maxValue);
    const x = (i) => M.l + (data.length === 1 ? pw / 2 : (i * pw) / (data.length - 1));
    const y = (v) => M.t + ph - (v / yMax) * ph;

    let svg = '<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' +
      (isMentions ? '每日声量与情感趋势折线图' : '每日互动量趋势折线图') + '">';
    svg += '<defs><linearGradient id="trendArea" x1="0" y1="0" x2="0" y2="1">' +
      '<stop offset="0%" stop-color="' + series[0].color + '" stop-opacity="0.23"/>' +
      '<stop offset="100%" stop-color="' + series[0].color + '" stop-opacity="0.015"/></linearGradient></defs>';

    for (let i = 0; i <= 4; i += 1) {
      const gy = M.t + (ph * i) / 4;
      const value = Math.round(yMax * (1 - i / 4));
      svg += '<line x1="' + M.l + '" y1="' + gy + '" x2="' + (W - M.r) + '" y2="' + gy + '" stroke="#e8eff8" stroke-width="1"/>';
      svg += '<text x="' + (M.l - 8) + '" y="' + (gy + 4) + '" text-anchor="end" font-size="11" fill="#7d8da2">' + fmt(value) + '</text>';
    }

    const labelIdx = Array.from(new Set([0, Math.round((data.length - 1) / 3), Math.round(((data.length - 1) * 2) / 3), data.length - 1]));
    labelIdx.forEach((i) => {
      const anchor = i === 0 ? 'start' : i === data.length - 1 ? 'end' : 'middle';
      svg += '<text x="' + x(i) + '" y="' + (H - 11) + '" text-anchor="' + anchor + '" font-size="11" fill="#7d8da2">' + data[i].date.slice(5) + '</text>';
    });

    const firstSeries = series[0];
    const linePath = data.map((d, i) => (i === 0 ? 'M' : 'L') + x(i).toFixed(2) + ' ' + y(d[firstSeries.key]).toFixed(2)).join(' ');
    const baseY = M.t + ph;
    const areaPath = linePath + ' L' + x(data.length - 1).toFixed(2) + ' ' + baseY + ' L' + x(0).toFixed(2) + ' ' + baseY + ' Z';
    svg += '<path d="' + areaPath + '" fill="url(#trendArea)"/>';
    svg += '<path d="' + linePath + '" fill="none" stroke="' + firstSeries.color + '" stroke-width="' + firstSeries.width + '" stroke-linejoin="round" stroke-linecap="round"/>';

    series.slice(1).forEach((s) => {
      const p = data.map((d, i) => (i === 0 ? 'M' : 'L') + x(i).toFixed(2) + ' ' + y(d[s.key]).toFixed(2)).join(' ');
      svg += '<path d="' + p + '" fill="none" stroke="' + s.color + '" stroke-width="' + s.width + '" stroke-linejoin="round" stroke-linecap="round" opacity="0.92"/>';
    });

    if (data.length === 1) {
      svg += '<circle cx="' + x(0) + '" cy="' + y(data[0][firstSeries.key]) + '" r="4.5" fill="' + firstSeries.color + '" stroke="#fff" stroke-width="2"/>';
    }

    // Compact inline legend
    let lx = M.l;
    series.forEach((s) => {
      svg += '<line x1="' + lx + '" y1="17" x2="' + (lx + 16) + '" y2="17" stroke="' + s.color + '" stroke-width="3" stroke-linecap="round"/>';
      svg += '<text x="' + (lx + 21) + '" y="21" font-size="11.5" fill="#40536b">' + escapeHtml(s.name) + '</text>';
      lx += s.name.length * 12 + 42;
    });

    svg += '<line id="trendHoverLine" x1="0" y1="' + M.t + '" x2="0" y2="' + baseY + '" stroke="#94a7c0" stroke-width="1" stroke-dasharray="4 4" opacity="0"/>';
    svg += '<rect class="trend-hit" x="' + M.l + '" y="' + M.t + '" width="' + pw + '" height="' + ph + '" fill="transparent" style="cursor:crosshair"/>';
    svg += '</svg>';

    el.trendChart.innerHTML = svg;
    el.trendChart.setAttribute('aria-label', isMentions ? '每日声量与情感趋势折线图' : '每日互动量趋势折线图');
    const svgEl = el.trendChart.querySelector('svg');
    const hit = el.trendChart.querySelector('.trend-hit');
    const hoverLine = el.trendChart.querySelector('#trendHoverLine');
    if (hit && svgEl) {
      hit.addEventListener('mousemove', (event) => {
        const rect = svgEl.getBoundingClientRect();
        const vx = ((event.clientX - rect.left) / rect.width) * W;
        const rawIdx = data.length === 1 ? 0 : Math.round(((vx - M.l) / pw) * (data.length - 1));
        const idx = Math.max(0, Math.min(data.length - 1, rawIdx));
        const point = data[idx];
        hoverLine.setAttribute('x1', x(idx));
        hoverLine.setAttribute('x2', x(idx));
        hoverLine.setAttribute('opacity', '0.85');
        showTrendTooltip(point, event);
      });
      hit.addEventListener('mouseleave', () => {
        hoverLine.setAttribute('opacity', '0');
        hideTooltip();
      });
    }
  }

  function showTrendTooltip(point, event) {
    const isMentions = state.trendMetric === 'mentions';
    const html = '<strong>' + escapeHtml(point.date) + '</strong>' +
      '<div class="tooltip-row"><span>总声量</span><b>' + fmt(point.mentions) + ' 条</b></div>' +
      '<div class="tooltip-row"><span>正面 / 中性 / 负面</span><b>' + fmt(point.positive) + ' / ' + fmt(point.neutral) + ' / ' + fmt(point.negative) + '</b></div>' +
      '<div class="tooltip-row"><span>互动量</span><b>' + fmt(point.engagement) + '</b></div>' +
      '<div class="tooltip-row"><span>当前指标</span><b>' + (isMentions ? '声量' : '互动量') + '</b></div>';
    el.tooltip.innerHTML = html;
    el.tooltip.hidden = false;
    const pad = 14;
    const tw = el.tooltip.offsetWidth || 220;
    const th = el.tooltip.offsetHeight || 110;
    let left = event.clientX + pad;
    let top = event.clientY + pad;
    if (left + tw > window.innerWidth - 8) left = event.clientX - tw - pad;
    if (top + th > window.innerHeight - 8) top = event.clientY - th - pad;
    el.tooltip.style.left = Math.max(8, left) + 'px';
    el.tooltip.style.top = Math.max(8, top) + 'px';
  }

  function hideTooltip() {
    el.tooltip.hidden = true;
  }

  function renderChannel() {
    const rows = state.filtered;
    if (!rows.length) {
      el.channelChart.innerHTML = emptyHTML('当前筛选无渠道数据');
      return;
    }
    const entries = sortedEntries(groupCount(rows, 'channel'));
    const max = Math.max(1, ...entries.map((e) => e[1]));
    const active = el.channelFilter.value;
    el.channelChart.innerHTML = entries.map(([name, count]) =>
      '<button type="button" class="bar-row' + (active === name ? ' is-active' : '') + '" data-filter-channel="' + escapeHtml(name) + '" aria-label="按渠道 ' + escapeHtml(name) + ' 筛选">' +
      '<span class="bar-label">' + escapeHtml(name) + '</span>' +
      '<span class="bar-track"><span class="bar-fill" style="width:' + ((count / max) * 100).toFixed(1) + '%"></span></span>' +
      '<span class="bar-value">' + fmt(count) + ' · ' + pct(count, rows.length) + '</span></button>'
    ).join('');
  }

  function renderSentiment() {
    const rows = state.filtered;
    if (!rows.length) {
      el.sentimentDonut.innerHTML = emptyHTML('无情感数据');
      el.sentimentLegend.innerHTML = '';
      return;
    }
    const total = rows.length;
    const counts = { '正面': 0, '中性': 0, '负面': 0 };
    rows.forEach((r) => { counts[r.sentiment] = (counts[r.sentiment] || 0) + 1; });
    const r = 58;
    const c = 2 * Math.PI * r;
    let offset = 0;
    let circles = '<circle cx="80" cy="80" r="' + r + '" fill="none" stroke="#edf2f8" stroke-width="18"/>';
    SENTIMENT_ORDER.forEach((name) => {
      const count = counts[name] || 0;
      if (!count) return;
      const len = (count / total) * c;
      circles += '<circle cx="80" cy="80" r="' + r + '" fill="none" stroke="' + SENTIMENT_COLORS[name] + '" stroke-width="18" stroke-dasharray="' +
        len.toFixed(2) + ' ' + Math.max(0, c - len - 1.2).toFixed(2) + '" stroke-dashoffset="' + (-offset).toFixed(2) + '" transform="rotate(-90 80 80)"/>';
      offset += len;
    });
    el.sentimentDonut.innerHTML = '<svg viewBox="0 0 160 160" role="img" aria-label="情感构成环形图">' +
      circles +
      '<text x="80" y="76" text-anchor="middle" font-size="21" font-weight="700" fill="#17263b">' + fmt(total) + '</text>' +
      '<text x="80" y="95" text-anchor="middle" font-size="11" fill="#6c7c91">总声量</text></svg>';
    const active = el.sentimentFilter.value;
    el.sentimentLegend.innerHTML = SENTIMENT_ORDER.map((name) => {
      const count = counts[name] || 0;
      return '<button type="button" class="legend-row' + (active === name ? ' is-active' : '') + '" data-filter-sentiment="' + escapeHtml(name) + '" aria-label="按情感 ' + escapeHtml(name) + ' 筛选">' +
        '<span class="legend-name"><span class="legend-dot" style="background:' + SENTIMENT_COLORS[name] + '"></span>' + escapeHtml(name) + '</span>' +
        '<span class="legend-value">' + fmt(count) + ' · ' + pct(count, total) + '</span></button>';
    }).join('');
  }

  function renderTopic() {
    const rows = state.filtered;
    if (!rows.length) {
      el.topicChart.innerHTML = emptyHTML('当前筛选无话题数据');
      return;
    }
    const entries = sortedEntries(groupCount(rows, 'topic'));
    const max = Math.max(1, ...entries.map((e) => e[1]));
    const active = el.topicFilter.value;
    el.topicChart.innerHTML = entries.map(([name, count]) =>
      '<button type="button" class="bar-row' + (active === name ? ' is-active' : '') + '" data-filter-topic="' + escapeHtml(name) + '" aria-label="按话题 ' + escapeHtml(name) + ' 筛选">' +
      '<span class="bar-label">' + escapeHtml(name) + '</span>' +
      '<span class="bar-track"><span class="bar-fill tone-teal" style="width:' + ((count / max) * 100).toFixed(1) + '%"></span></span>' +
      '<span class="bar-value">' + fmt(count) + ' · ' + pct(count, rows.length) + '</span></button>'
    ).join('');
  }

  function renderRegion() {
    const rows = state.filtered;
    if (!rows.length) {
      el.regionTable.innerHTML = emptyHTML('当前筛选无区域数据');
      return;
    }
    const map = new Map();
    rows.forEach((r) => {
      if (!map.has(r.region)) map.set(r.region, { total: 0, negative: 0, heat: 0 });
      const item = map.get(r.region);
      item.total += 1;
      if (r.sentiment === '负面') item.negative += 1;
      item.heat += r.heat_score;
    });
    const entries = Array.from(map.entries()).sort((a, b) => b[1].total - a[1].total || a[0].localeCompare(b[0], 'zh-CN'));
    el.regionTable.innerHTML = '<table class="region-table"><thead><tr><th>区域</th><th class="num">声量</th><th class="num">负面率</th><th class="num">平均热度</th></tr></thead><tbody>' +
      entries.map(([name, item]) => '<tr><td>' + escapeHtml(name) + '</td><td class="num">' + fmt(item.total) +
        '</td><td class="num neg-rate">' + pct(item.negative, item.total) + '</td><td class="num">' + (item.heat / item.total).toFixed(1) + '</td></tr>').join('') +
      '</tbody></table>';
  }

  function renderHotWords() {
    const rows = state.filtered;
    if (!rows.length) {
      el.hotWords.innerHTML = emptyHTML('当前筛选无热词数据');
      el.wordCountHint.textContent = '';
      return;
    }
    const map = new Map();
    rows.forEach((r) => {
      String(r.keywords || '').split('|').forEach((word) => {
        const w = word.trim();
        if (w) map.set(w, (map.get(w) || 0) + 1);
      });
    });
    const entries = Array.from(map.entries()).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'zh-CN'));
    const top = entries.slice(0, 14);
    const max = Math.max(1, ...top.map((e) => e[1]));
    el.wordCountHint.textContent = '共 ' + entries.length + ' 个热词';
    el.hotWords.innerHTML = top.map(([word, count]) => {
      const size = 12 + Math.round((count / max) * 8);
      return '<button type="button" class="word-chip" style="font-size:' + size + 'px" data-word="' + escapeHtml(word) + '">' +
        escapeHtml(word) + '<sup>' + fmt(count) + '</sup></button>';
    }).join('');
  }

  function renderTable() {
    const rows = state.filtered;
    const total = rows.length;
    const pages = Math.max(1, Math.ceil(total / state.pageSize));
    state.page = Math.max(1, Math.min(state.page, pages));
    updateSortButtons();
    if (!total) {
      el.tableBody.innerHTML = '<tr class="empty-row"><td colspan="8">当前筛选条件下没有记录，请调整筛选或点击“重置筛选”。</td></tr>';
      el.pageInfo.textContent = '第 0 / 0 页';
      el.prevPage.disabled = true;
      el.nextPage.disabled = true;
      el.exportBtn.disabled = true;
      el.tableSummary.textContent = '当前筛选 0 条';
      return;
    }
    const sorted = rows.slice().sort((a, b) => {
      let cmp = 0;
      if (state.sortKey === 'date') {
        cmp = a.published_date < b.published_date ? -1 : a.published_date > b.published_date ? 1 : 0;
      } else {
        const key = state.sortKey === 'heat' ? 'heat_score' : 'engagement';
        cmp = a[key] - b[key];
      }
      if (cmp === 0) cmp = a.post_id.localeCompare(b.post_id);
      return state.sortDir === 'asc' ? cmp : -cmp;
    });
    const start = (state.page - 1) * state.pageSize;
    const slice = sorted.slice(start, start + state.pageSize);
    el.tableBody.innerHTML = slice.map((r) =>
      '<tr>' +
      '<td>' + escapeHtml(r.published_date) + '</td>' +
      '<td>' + escapeHtml(r.channel) + '</td>' +
      '<td><span class="badge badge-' + SENTIMENT_CLASS[r.sentiment] + '">' + escapeHtml(r.sentiment) + '</span></td>' +
      '<td>' + escapeHtml(r.topic) + '</td>' +
      '<td>' + escapeHtml(r.region) + '</td>' +
      '<td class="num">' + fmt(r.heat_score) + '</td>' +
      '<td class="num">' + fmt(r.engagement) + '</td>' +
      '<td class="summary-cell" title="' + escapeHtml(r.summary) + '">' + escapeHtml(r.summary) + '</td>' +
      '</tr>'
    ).join('');
    el.pageInfo.textContent = '第 ' + state.page + ' / ' + pages + ' 页 · 每页 ' + state.pageSize + ' 条';
    el.prevPage.disabled = state.page <= 1;
    el.nextPage.disabled = state.page >= pages;
    el.exportBtn.disabled = false;
    el.tableSummary.textContent = '当前筛选 ' + fmt(total) + ' 条 · 第 ' + state.page + '/' + pages + ' 页';
  }

  function csvQuote(value) {
    const s = String(value == null ? '' : value);
    return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }

  function exportCSV() {
    if (!state.filtered.length) return;
    const lines = [CSV_COLUMNS.join(',')];
    state.filtered.forEach((r) => lines.push(CSV_COLUMNS.map((c) => csvQuote(r[c])).join(',')));
    const blob = new Blob(['\ufeff' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = '云溪文旅舆情监测_筛选结果.csv';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function resetFilters() {
    el.startDate.value = state.minDate;
    el.endDate.value = state.maxDate;
    el.channelFilter.value = 'all';
    el.sentimentFilter.value = 'all';
    el.topicFilter.value = 'all';
    el.regionFilter.value = 'all';
    el.searchInput.value = '';
    state.sortKey = 'date';
    state.sortDir = 'desc';
    state.trendMetric = 'mentions';
    document.querySelectorAll('.segmented-btn').forEach((btn) => {
      btn.classList.toggle('is-active', btn.dataset.metric === 'mentions');
    });
    updatePresetButtons();
    applyFilters();
  }

  function bindEvents() {
    ['channelFilter', 'sentimentFilter', 'topicFilter', 'regionFilter'].forEach((id) => {
      el[id].addEventListener('change', () => { state.page = 1; applyFilters(); });
    });
    ['startDate', 'endDate'].forEach((id) => {
      el[id].addEventListener('change', () => { state.page = 1; updatePresetButtons(); applyFilters(); });
    });
    el.searchInput.addEventListener('input', () => { state.page = 1; applyFilters(); });
    el.resetBtn.addEventListener('click', resetFilters);
    el.exportBtn.addEventListener('click', exportCSV);

    document.querySelectorAll('.preset-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const preset = btn.dataset.preset;
        const ranges = {
          all: [state.minDate, state.maxDate],
          sep: ['2026-09-01', '2026-09-30'],
          oct: ['2026-10-01', '2026-10-31'],
          nov: ['2026-11-01', '2026-11-30']
        };
        const range = ranges[preset];
        if (!range) return;
        el.startDate.value = range[0];
        el.endDate.value = range[1];
        updatePresetButtons();
        state.page = 1;
        applyFilters();
      });
    });

    document.querySelectorAll('.segmented-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.trendMetric = btn.dataset.metric;
        document.querySelectorAll('.segmented-btn').forEach((b) => b.classList.toggle('is-active', b === btn));
        renderTrend();
      });
    });

    el.channelChart.addEventListener('click', (event) => {
      const btn = event.target.closest('[data-filter-channel]');
      if (!btn) return;
      el.channelFilter.value = btn.dataset.filterChannel;
      state.page = 1;
      applyFilters();
    });
    el.topicChart.addEventListener('click', (event) => {
      const btn = event.target.closest('[data-filter-topic]');
      if (!btn) return;
      el.topicFilter.value = btn.dataset.filterTopic;
      state.page = 1;
      applyFilters();
    });
    el.sentimentLegend.addEventListener('click', (event) => {
      const btn = event.target.closest('[data-filter-sentiment]');
      if (!btn) return;
      el.sentimentFilter.value = btn.dataset.filterSentiment;
      state.page = 1;
      applyFilters();
    });
    el.hotWords.addEventListener('click', (event) => {
      const btn = event.target.closest('[data-word]');
      if (!btn) return;
      el.searchInput.value = btn.dataset.word;
      state.page = 1;
      applyFilters();
    });
    document.querySelectorAll('.sort-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const key = btn.dataset.sort;
        if (state.sortKey === key) state.sortDir = state.sortDir === 'asc' ? 'desc' : 'asc';
        else { state.sortKey = key; state.sortDir = key === 'date' ? 'desc' : 'desc'; }
        state.page = 1;
        renderTable();
      });
    });
    el.prevPage.addEventListener('click', () => {
      if (state.page > 1) { state.page -= 1; renderTable(); }
    });
    el.nextPage.addEventListener('click', () => {
      const pages = Math.max(1, Math.ceil(state.filtered.length / state.pageSize));
      if (state.page < pages) { state.page += 1; renderTable(); }
    });
  }

  function showLoadError(message) {
    el.resultCount.textContent = '数据加载失败';
    el.tableBody.innerHTML = '<tr class="empty-row"><td colspan="8">' + escapeHtml(message) + '</td></tr>';
    el.trendChart.innerHTML = emptyHTML(message);
    el.channelChart.innerHTML = emptyHTML('暂无数据');
    el.sentimentDonut.innerHTML = emptyHTML('暂无数据');
    el.topicChart.innerHTML = emptyHTML('暂无数据');
    el.regionTable.innerHTML = emptyHTML('暂无数据');
    el.hotWords.innerHTML = emptyHTML('暂无数据');
  }

  async function init() {
    bindEvents();
    updateSortButtons();
    try {
      const response = await fetch(DATA_URL, { cache: 'no-store' });
      if (!response.ok) throw new Error('HTTP ' + response.status);
      const text = await response.text();
      const raw = parseCSV(text);
      if (!raw.length) throw new Error('CSV 为空');
      state.rows = raw.map((r) => ({
        ...r,
        heat_score: Number(r.heat_score),
        engagement: Number(r.engagement)
      })).filter((r) => r.post_id && r.published_date && !Number.isNaN(r.heat_score) && !Number.isNaN(r.engagement));
      if (!state.rows.length) throw new Error('没有有效记录');

      const dates = state.rows.map((r) => r.published_date).sort();
      state.minDate = dates[0];
      state.maxDate = dates[dates.length - 1];
      el.metaRange.textContent = state.minDate + ' — ' + state.maxDate;
      el.metaRows.textContent = fmt(state.rows.length);

      fillSelect(el.channelFilter, '全部渠道', uniqueOrdered(state.rows, 'channel', CHANNEL_ORDER));
      fillSelect(el.sentimentFilter, '全部情感', uniqueOrdered(state.rows, 'sentiment', SENTIMENT_ORDER));
      fillSelect(el.topicFilter, '全部话题', uniqueOrdered(state.rows, 'topic', TOPIC_ORDER));
      fillSelect(el.regionFilter, '全部区域', uniqueOrdered(state.rows, 'region', REGION_ORDER));
      el.startDate.min = state.minDate;
      el.startDate.max = state.maxDate;
      el.endDate.min = state.minDate;
      el.endDate.max = state.maxDate;
      el.startDate.value = state.minDate;
      el.endDate.value = state.maxDate;
      updatePresetButtons();
      applyFilters();
    } catch (error) {
      showLoadError('数据加载失败：请通过本地 HTTP 服务打开（例如在项目根目录运行 python -m http.server 8000），不要直接双击 file:// 打开。' + (error && error.message ? ' ' + error.message : ''));
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
