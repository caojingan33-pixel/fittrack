/* ==========================================================
   健身日记 · 第二版
   首页是「每周打卡」，其次才是这天做了什么
   ========================================================== */
(function () {
  'use strict';

  var KEY = 'fittrack.v1';
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };

  /* ---------------- 工具 ---------------- */
  function pad(n) { return n < 10 ? '0' + n : '' + n; }
  function ymd(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function today() { return ymd(new Date()); }
  function parseYmd(s) { var p = s.split('-'); return new Date(+p[0], +p[1] - 1, +p[2]); }
  function addDays(s, n) { var d = parseYmd(s); d.setDate(d.getDate() + n); return ymd(d); }
  function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }
  function num(v, d) { var n = parseFloat(v); return isFinite(n) ? n : (d === undefined ? 0 : d); }
  function round(v) { return Math.round(v); }
  function mondayOf(dateStr) {
    var d = parseYmd(dateStr);
    var wd = (d.getDay() + 6) % 7;
    d.setDate(d.getDate() - wd);
    return ymd(d);
  }
  var WEEK_CN = ['日', '一', '二', '三', '四', '五', '六'];
  function friendlyDate(s) {
    var t = today();
    if (s === t) return '今天';
    if (s === addDays(t, -1)) return '昨天';
    var d = parseYmd(s);
    return (d.getMonth() + 1) + '月' + d.getDate() + '日 周' + WEEK_CN[d.getDay()];
  }

  /* ---------------- 数据 ---------------- */
  var DEFAULT = {
    v: 2,
    profile: { sex: 'male', age: 30, height: 175, weight: 70 },
    workouts: [],
    weights: [],
    ui: {}
  };

  var state = load();

  function load() {
    try {
      var raw = localStorage.getItem(KEY);
      if (!raw) return clone(DEFAULT);
      var s = JSON.parse(raw);
      var st = {
        v: 2,
        profile: Object.assign({}, DEFAULT.profile, s.profile || {}),
        workouts: Array.isArray(s.workouts) ? s.workouts.map(normalize) : [],
        weights: Array.isArray(s.weights) ? s.weights : [],
        ui: s.ui || {}
      };
      return st;
    } catch (e) { return clone(DEFAULT); }
  }

  function normalize(w) {
    if (w.type === 'strength' && !Array.isArray(w.moves)) {
      w.moves = w.exercise ? [w.exercise] : [];
    }
    return w;
  }

  function clone(o) { return JSON.parse(JSON.stringify(o)); }

  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(state)); }
    catch (e) { toast('保存失败：浏览器存储不可用'); }
  }

  function ui() {
    state.ui = state.ui || {};
    if (!state.ui.selDate) state.ui.selDate = today();
    if (!state.ui.weekStart) state.ui.weekStart = mondayOf(state.ui.selDate);
    if (!state.ui.month) state.ui.month = monthKey(new Date());
    return state.ui;
  }

  /* ---------------- 器械 / 动作 ---------------- */
  var MACHINES = {
    treadmill: { name: '跑步机', emoji: '🏃', met: 9.8, incline: true, speed: true, acsm: true },
    'incline-walk': { name: '坡度快走', emoji: '🚶', met: 6.0, incline: true, speed: true, acsm: true },
    elliptical: { name: '椭圆机', emoji: '🌀', met: 5.0 },
    bike: { name: '单车', emoji: '🚴', met: 7.0 },
    rower: { name: '划船机', emoji: '🚣', met: 7.0 },
    stair: { name: '爬楼机', emoji: '🪜', met: 9.0 }
  };
  var MACHINE_ORDER = ['treadmill', 'incline-walk', 'elliptical', 'bike', 'rower', 'stair'];

  var MOVES = ['卧推', '上斜卧推', '飞鸟', '推肩', '侧平举', '引体', '高位下拉', '坐姿划船',
    '硬拉', '深蹲', '腿举', '腿弯举', '弯举', '三头下压', '卷腹', '其他'];

  var STRENGTH_MET = { light: 3.5, mid: 5.0, high: 6.0 };
  var LEVEL_CN = { light: '轻', mid: '中', high: '高' };

  var DURATIONS = [20, 30, 40, 45, 50, 60, 90];

  /* ---------------- 计算 ---------------- */
  function bmr() {
    var p = state.profile;
    return 10 * p.weight + 6.25 * p.height - 5 * p.age + (p.sex === 'male' ? 5 : -161);
  }
  function tdee() { return bmr() * 1.55; }
  function bmi() {
    var p = state.profile;
    return p.height > 0 ? p.weight / Math.pow(p.height / 100, 2) : 0;
  }
  function acsmKcal(speedKmh, inclinePct, minutes, kg) {
    var v = speedKmh * 1000 / 60, grade = inclinePct / 100;
    var vo2 = v > 134 ? (0.2 * v + 0.9 * v * grade + 3.5) : (0.1 * v + 1.8 * v * grade + 3.5);
    return vo2 * kg / 1000 * 5 * minutes;
  }
  function metKcal(met, minutes, kg) { return met * 3.5 * kg / 200 * minutes; }
  function keytelKcal(hr, minutes) {
    var p = state.profile, perMin;
    if (p.sex === 'male') perMin = (-55.0969 + 0.6309 * hr + 0.1988 * p.weight + 0.2017 * p.age) / 4.184;
    else perMin = (-20.4022 + 0.4472 * hr - 0.1263 * p.weight + 0.074 * p.age) / 4.184;
    return Math.max(0, perMin * minutes);
  }
  function estimate(w) {
    var kg = state.profile.weight;
    if (w.type === 'strength') return metKcal(STRENGTH_MET[w.level] || 5, w.minutes, kg);
    var m = MACHINES[w.machine] || MACHINES.treadmill;
    if (m.acsm && w.speed > 0) {
      return Math.max(acsmKcal(w.speed, w.incline, w.minutes, kg), metKcal(2.5, w.minutes, kg));
    }
    if (m.acsm) return metKcal(4.0, w.minutes, kg) * (w.speed > 0 ? 1 : 0.55);
    return metKcal(m.met, w.minutes, kg);
  }

  /* ---------------- 头部 ---------------- */
  function renderHeader() {
    var u = ui();
    var isThisWeek = u.weekStart === mondayOf(today());
    $('#subtitle').textContent = friendlyDate(u.selDate) + ' · ' +
      (isThisWeek ? '本周' : '这周') + '已练 ' + weekCount(u.weekStart) + ' 次';
    var st = streak();
    $('#streakPill').textContent = st > 0 ? '连续 ' + st + ' 天' : '开始打卡';
  }

  function streak() {
    var days = {};
    state.workouts.forEach(function (w) { days[w.date] = 1; });
    var n = 0, cur = today();
    if (!days[cur]) cur = addDays(cur, -1);
    while (days[cur]) { n++; cur = addDays(cur, -1); }
    return n;
  }

  function weekCount(mon) {
    var d = {};
    state.workouts.forEach(function (w) { if (w.date >= mon && w.date <= addDays(mon, 6)) d[w.date] = 1; });
    return Object.keys(d).length;
  }

  /* ---------------- 周打卡 ---------------- */
  function renderWeek() {
    var u = ui();
    var mon = u.weekStart;
    var grid = $('#weekGrid');
    var todayStr = today();
    var html = '';
    var totalKcal = 0, count = 0;

    for (var i = 0; i < 7; i++) {
      var day = addDays(mon, i);
      var list = state.workouts.filter(function (w) { return w.date === day; });
      var kcal = list.reduce(function (s, w) { return s + round(w.kcal || 0); }, 0);
      var hasCardio = list.some(function (w) { return w.type !== 'strength'; });
      var hasStrength = list.some(function (w) { return w.type === 'strength'; });
      totalKcal += kcal;
      if (list.length) count++;

      var cls = ['cell'];
      if (list.length) cls.push('has');
      if (day === todayStr) cls.push('today');
      if (day === u.selDate) cls.push('sel');
      if (day > todayStr) cls.push('future');

      var marks = '';
      if (hasCardio) marks += '<i class="dot cardio"></i>';
      if (hasStrength) marks += '<i class="dot strength"></i>';

      html += '<button class="' + cls.join(' ') + '" data-date="' + day + '">' +
        '<span class="dow">' + WEEK_CN[parseYmd(day).getDay()] + '</span>' +
        '<span class="dnum">' + parseYmd(day).getDate() + '</span>' +
        '<span class="marks">' + marks + '</span>' +
        '<span class="kcal">' + (kcal ? kcal : '') + '</span>' +
        '</button>';
    }
    grid.innerHTML = html;

    var a = parseYmd(mon), b = parseYmd(addDays(mon, 6));
    $('#weekLabel').textContent = (a.getMonth() + 1) + '月' + a.getDate() + '日 - ' +
      (b.getMonth() + 1) + '月' + b.getDate() + '日';
    $('#weekStat').textContent = count + ' 天打卡 · ' + totalKcal.toLocaleString('en-US') + ' kcal';

    $$('.cell', grid).forEach(function (el) {
      el.addEventListener('click', function () {
        ui().selDate = el.getAttribute('data-date');
        renderWeek(); renderDay(); renderHeader();
      });
    });
  }

  /* ---------------- 当天列表 ---------------- */
  function renderDay() {
    var u = ui();
    var list = state.workouts.filter(function (w) { return w.date === u.selDate; })
      .sort(function (a, b) { return (a.createdAt || 0) - (b.createdAt || 0); });

    var d = parseYmd(u.selDate);
    $('#dayTitle').textContent = (d.getMonth() + 1) + '月' + d.getDate() + '日 周' + WEEK_CN[d.getDay()];
    var total = list.reduce(function (s, w) { return s + round(w.kcal || 0); }, 0);
    $('#dayStat').textContent = list.length ? list.length + ' 项 · ' + total + ' kcal' : '没有记录';

    var box = $('#dayList');
    if (!list.length) {
      box.innerHTML = '<p class="empty">这天还没练<br /><span class="small">点下面按钮补记</span></p>';
      return;
    }
    box.innerHTML = list.map(entryHtml).join('');

    $$('.entry', box).forEach(function (el) {
      el.addEventListener('click', function (e) {
        if (e.target.closest('[data-del]')) {
          e.stopPropagation();
          removeWorkout(el.getAttribute('data-id'));
          return;
        }
        openSheet('edit', el.getAttribute('data-id'));
      });
    });
  }

  function entryHtml(w) {
    var kcal = round(w.kcal || 0);
    var ico, title, meta;

    if (w.type === 'strength') {
      ico = '🏋️';
      var moves = (w.moves && w.moves.length) ? w.moves.join(' · ') : (w.exercise || '力量训练');
      title = moves;
      var bits = [num(w.minutes) + ' 分钟', (LEVEL_CN[w.level] || '中') + '强度'];
      if (w.weight && w.reps) bits.unshift(w.weight + 'kg × ' + w.reps + (w.sets ? ' × ' + w.sets + '组' : ''));
      if (w.note) bits.push(w.note);
      meta = bits.join(' · ');
    } else {
      var m = MACHINES[w.machine] || MACHINES.treadmill;
      ico = m.emoji;
      title = m.name;
      var b = [];
      if (m.incline && num(w.incline) > 0) b.push('坡度 ' + num(w.incline) + '%');
      if (m.speed && num(w.speed) > 0) b.push('速度 ' + num(w.speed));
      b.push(num(w.minutes) + ' 分钟');
      if (w.hr) b.push('心率 ' + num(w.hr));
      if (w.note) b.push(w.note);
      meta = b.join(' · ');
    }

    return '<div class="entry ' + (w.type === 'strength' ? 'strength' : '') + '" data-id="' + w.id + '">' +
      '<div class="ico">' + ico + '</div>' +
      '<div class="body"><div class="title">' + esc(title) + '</div><div class="meta">' + esc(meta) + '</div></div>' +
      '<div class="kcal"><b>' + kcal + '</b><small>kcal</small></div>' +
      '<button class="del" data-del="1" aria-label="删除">×</button>' +
      '</div>';
  }

  function esc(s) {
    return String(s === undefined || s === null ? '' : s)
      .replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; });
  }

  function removeWorkout(id) {
    if (!confirm('删除这条记录？')) return;
    state.workouts = state.workouts.filter(function (x) { return x.id !== id; });
    save(); renderAll(); toast('已删除');
  }

  /* ---------------- 弹窗 ---------------- */
  var sheet = $('#sheet');
  var form = { type: 'cardio', machine: 'treadmill', minutes: 40, moves: [], level: 'mid', editing: null, date: null };

  function openSheet(mode, id) {
    var u = ui();
    form.editing = id || null;
    form.date = u.selDate;

    var w = id ? state.workouts.filter(function (x) { return x.id === id; })[0] : null;
    if (w) {
      form.type = w.type === 'strength' ? 'strength' : 'cardio';
      form.date = w.date;
      form.minutes = num(w.minutes, 40);
      form.machine = w.machine || 'treadmill';
      form.moves = (w.moves || []).slice();
      form.level = w.level || 'mid';
    } else {
      form.type = 'cardio';
      form.minutes = 40;
      form.moves = [];
      form.level = 'mid';
    }

    $('#sheetTitle').textContent = id ? '编辑记录' : '记一次训练';
    $('#wDate').value = form.date;
    $('#wNote').value = (w && w.note) || '';
    $('#cIncline').value = w && w.type !== 'strength' && num(w.incline) ? w.incline : '';
    $('#cSpeed').value = w && w.type !== 'strength' && num(w.speed) ? w.speed : '';
    $('#cHr').value = (w && w.hr) || '';
    $('#cMinutes').value = '';
    $('#sMinutes').value = '';

    setType(form.type);
    renderChips();
    updateEstimate();
    sheet.hidden = false;
    document.body.style.overflow = 'hidden';
  }

  function closeSheet() {
    sheet.hidden = true;
    document.body.style.overflow = '';
    form.editing = null;
  }

  function setType(t) {
    form.type = t;
    $$('#typeSeg .seg-btn').forEach(function (b) { b.classList.toggle('on', b.getAttribute('data-type') === t); });
    $('#cardioFields').hidden = t !== 'cardio';
    $('#strengthFields').hidden = t !== 'strength';
    $('#hrRow').style.display = t === 'cardio' ? '' : 'none';
  }

  function renderChips() {
    // 器械
    $('#machineChips').innerHTML = MACHINE_ORDER.map(function (k) {
      var m = MACHINES[k];
      return '<button type="button" class="chip' + (form.machine === k ? ' on' : '') + '" data-machine="' + k + '">' +
        m.emoji + ' ' + m.name + '</button>';
    }).join('');

    // 时长
    var dur = function (prefix) {
      return DURATIONS.map(function (n) {
        return '<button type="button" class="chip' + (form.minutes === n ? ' on' : '') + '" data-dur="' + n + '">' + n + '</button>';
      }).join('');
    };
    $('#cDurChips').innerHTML = dur();
    $('#sDurChips').innerHTML = dur();

    // 动作
    $('#moveChips').innerHTML = MOVES.map(function (n) {
      return '<button type="button" class="chip' + (form.moves.indexOf(n) >= 0 ? ' on' : '') + '" data-move="' + n + '">' + n + '</button>';
    }).join('');

    // 强度
    $$('#levelSeg .seg-btn').forEach(function (b) {
      b.classList.toggle('on', b.getAttribute('data-level') === form.level);
    });
  }

  function currentMinutes() {
    var typed = form.type === 'cardio' ? num($('#cMinutes').value) : num($('#sMinutes').value);
    return typed > 0 ? typed : form.minutes;
  }

  function readForm() {
    var base = { minutes: currentMinutes(), note: $('#wNote').value.trim(), date: $('#wDate').value || form.date };
    if (form.type === 'strength') {
      return Object.assign(base, {
        type: 'strength',
        moves: form.moves.slice(),
        level: form.level
      });
    }
    return Object.assign(base, {
      type: 'cardio',
      machine: form.machine,
      incline: num($('#cIncline').value),
      speed: num($('#cSpeed').value),
      hr: num($('#cHr').value) || null
    });
  }

  function updateEstimate() {
    var w = readForm();
    var main = estimate(w);
    var hr = null;
    var note = '';

    if (w.type === 'strength') {
      note = '力量按 MET ' + STRENGTH_MET[w.level] + '（' + LEVEL_CN[w.level] + '强度）× ' + w.minutes + ' 分钟估算，不含组间休息。';
      if (!w.moves.length) note = '没选动作也能保存，之后想补可以再编辑。' + note;
    } else {
      var m = MACHINES[w.machine];
      if (m.acsm && w.speed > 0) {
        note = m.name + '：ACSM 含坡度公式，坡度 ' + w.incline + '%、速度 ' + w.speed + ' km/h、' + w.minutes + ' 分钟。';
      } else if (m.acsm) {
        note = '填上速度后按 ACSM 公式精确计算；现在只能按平均强度粗估。';
      } else {
        note = m.name + '按 MET ' + m.met + ' 估算。';
      }
      if (w.hr) { hr = keytelKcal(w.hr, w.minutes); note += ' 已用心率 ' + w.hr + ' 交叉验证。'; }
    }

    $('#estMain').textContent = round(main);
    $('#estHr').textContent = hr === null ? '—' : round(hr);
    $('#estNote').textContent = note;
    return { main: main, hr: hr };
  }

  function submitForm(e) {
    e.preventDefault();
    var w = readForm();
    if (!w.minutes || w.minutes <= 0) return toast('请选择或填写时长');

    var est = updateEstimate();
    w.kcal = round(est.main);
    w.hrKcal = est.hr === null ? null : round(est.hr);
    w.date = w.date || form.date;
    w.createdAt = form.editing ? (state.workouts.filter(function (x) { return x.id === form.editing; })[0] || {}).createdAt || Date.now() : Date.now();

    if (form.editing) {
      state.workouts = state.workouts.map(function (x) {
        return x.id === form.editing ? Object.assign({}, x, w, { id: form.editing }) : x;
      });
      toast('已更新');
    } else {
      w.id = uid();
      state.workouts.push(w);
      toast('已记录 ' + w.kcal + ' kcal');
    }

    ui().selDate = w.date;
    ui().weekStart = mondayOf(w.date);
    ui().month = w.date.slice(0, 7);
    save(); closeSheet(); renderAll();
  }

  /* ---------------- 趋势（按月） ---------------- */
  function monthKey(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1); }

  function renderTrend() {
    renderMonth();
    renderMonthKpi();
    renderWeightChart();
    renderKpi();
  }

  function renderMonth() {
    var mk = ui().month || monthKey(new Date());
    var y = +mk.slice(0, 4), m = +mk.slice(5, 7) - 1;
    var dim = new Date(y, m + 1, 0).getDate();
    var lead = (new Date(y, m, 1).getDay() + 6) % 7;   // 周一起
    var todayStr = today(), sel = ui().selDate;

    var cells = [];
    for (var i = 0; i < lead; i++) cells.push(null);
    for (var d = 1; d <= dim; d++) cells.push(d);
    while (cells.length % 7) cells.push(null);

    var totalKcal = 0, dayCount = 0, times = 0;
    var html = cells.map(function (dd) {
      if (dd === null) return '<div class="cd blank"></div>';
      var ds = y + '-' + pad(m + 1) + '-' + pad(dd);
      var list = state.workouts.filter(function (w) { return w.date === ds; });
      var hasC = list.some(function (w) { return w.type !== 'strength'; });
      var hasS = list.some(function (w) { return w.type === 'strength'; });
      var kcal = list.reduce(function (s, w) { return s + round(w.kcal || 0); }, 0);
      totalKcal += kcal; times += list.length;
      if (list.length) dayCount++;

      var cls = ['cd'];
      if (hasC && hasS) cls.push('both');
      else if (hasC || hasS) cls.push('has');
      if (ds === todayStr) cls.push('today');
      if (ds === sel) cls.push('sel');

      return '<button class="' + cls.join(' ') + '" data-date="' + ds + '">' + dd +
        (kcal ? '<span class="mc">' + kcal + '</span>' : '') + '</button>';
    }).join('');

    $('#cal').innerHTML = html;
    $('#monthLabel').textContent = y + '年' + (m + 1) + '月';
    $('#monthStat').textContent = dayCount + ' 天打卡 · ' + times + ' 次 · ' + totalKcal.toLocaleString('en-US') + ' kcal';
    $('#monthRange').textContent = (m + 1) + '/1 - ' + (m + 1) + '/' + dim;

    $$('#cal .cd[data-date]').forEach(function (el) {
      el.addEventListener('click', function () {
        var ds = el.getAttribute('data-date');
        ui().selDate = ds;
        ui().weekStart = mondayOf(ds);
        activateTab('week');
        renderAll();
        window.scrollTo({ top: 0, behavior: 'smooth' });
      });
    });
  }

  function renderMonthKpi() {
    var mk = ui().month || monthKey(new Date());
    var y = +mk.slice(0, 4), m = +mk.slice(5, 7) - 1;
    var prefix = y + '-' + pad(m + 1);
    var list = state.workouts.filter(function (w) { return w.date.indexOf(prefix) === 0; });
    var totalKcal = list.reduce(function (s, w) { return s + round(w.kcal || 0); }, 0);
    var totalMin = list.reduce(function (s, w) { return s + num(w.minutes); }, 0);
    var days = {};
    list.forEach(function (w) { days[w.date] = 1; });
    var dayCount = Object.keys(days).length;
    var weeks = Math.max(1, new Date(y, m + 1, 0).getDate() / 7);

    var cells = [
      ['打卡天数', dayCount, '天'],
      ['训练次数', list.length, '次'],
      ['总消耗', totalKcal.toLocaleString('en-US'), 'kcal'],
      ['总时长', (totalMin / 60).toFixed(1), '小时'],
      ['每周平均', (dayCount / weeks).toFixed(1), '天'],
      ['平均每次', list.length ? round(totalKcal / list.length) : 0, 'kcal']
    ];
    $('#monthKpi').innerHTML = cells.map(function (c) {
      return '<div class="kpi"><span>' + c[0] + '</span><b>' + c[1] + '</b><small>' + c[2] + '</small></div>';
    }).join('');
  }

  function renderWeightChart() {
    var box = $('#weightChart');
    var pts = state.weights.slice().sort(function (a, b) { return a.date < b.date ? -1 : 1; });
    if (pts.length < 2) {
      box.innerHTML = '<p class="empty">' + (pts.length ? '再记一次体重就能看到趋势' : '在「我的」里填一次体重就能看到曲线') + '</p>';
      $('#weightNote').textContent = pts.length ? '当前 ' + state.profile.weight + ' kg' : '—';
      return;
    }
    var recent = pts.slice(-30);
    var vals = recent.map(function (x) { return x.kg; });
    var min = Math.min.apply(null, vals), max = Math.max.apply(null, vals);
    var span = Math.max(.5, max - min);
    min -= span * .25; max += span * .25;

    var W = 640, H = 190, padL = 38, padR = 12, padT = 14, padB = 24;
    var n = recent.length;
    var xAt = function (i) { return padL + (W - padL - padR) * (n === 1 ? .5 : i / (n - 1)); };
    var yAt = function (v) { return padT + (H - padT - padB) * (1 - (v - min) / (max - min)); };
    var path = recent.map(function (x, i) { return (i ? 'L' : 'M') + xAt(i).toFixed(1) + ' ' + yAt(x.kg).toFixed(1); }).join(' ');
    var area = path + ' L' + xAt(n - 1).toFixed(1) + ' ' + (H - padB) + ' L' + xAt(0).toFixed(1) + ' ' + (H - padB) + ' Z';
    var grid = [0, .5, 1].map(function (q) {
      var v = min + (max - min) * q, y = yAt(v);
      return '<line x1="' + padL + '" y1="' + y + '" x2="' + (W - padR) + '" y2="' + y + '" stroke="#1e2836"></line>' +
        '<text x="' + (padL - 6) + '" y="' + (y + 3) + '" text-anchor="end">' + v.toFixed(1) + '</text>';
    }).join('');
    var dots = recent.map(function (x, i) {
      return '<circle cx="' + xAt(i) + '" cy="' + yAt(x.kg) + '" r="2.8" fill="#5b8cff"></circle>';
    }).join('');

    var first = recent[0], last = recent[n - 1];
    var delta = last.kg - first.kg;
    var days = Math.max(1, Math.round((parseYmd(last.date) - parseYmd(first.date)) / 86400000));
    $('#weightNote').textContent = (delta >= 0 ? '+' : '') + delta.toFixed(1) + ' kg / ' + days + ' 天（' +
      (delta / days * 7 >= 0 ? '+' : '') + (delta / days * 7).toFixed(2) + ' kg/周）';

    box.innerHTML = '<svg viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="none">' +
      '<defs><linearGradient id="wg" x1="0" y1="0" x2="0" y2="1">' +
      '<stop offset="0%" stop-color="#5b8cff" stop-opacity=".26"></stop>' +
      '<stop offset="100%" stop-color="#5b8cff" stop-opacity="0"></stop></linearGradient></defs>' +
      grid +
      '<path d="' + area + '" fill="url(#wg)"></path>' +
      '<path d="' + path + '" fill="none" stroke="#5b8cff" stroke-width="2.2" stroke-linejoin="round"></path>' +
      dots +
      '<text x="' + xAt(0) + '" y="' + (H - 6) + '" text-anchor="start">' + (parseYmd(first.date).getMonth() + 1) + '/' + parseYmd(first.date).getDate() + '</text>' +
      '<text x="' + xAt(n - 1) + '" y="' + (H - 6) + '" text-anchor="end">' + (parseYmd(last.date).getMonth() + 1) + '/' + parseYmd(last.date).getDate() + '</text>' +
      '</svg>';
  }

  function renderKpi() {
    var ws = state.workouts;
    var totalKcal = ws.reduce(function (s, w) { return s + round(w.kcal || 0); }, 0);
    var totalMin = ws.reduce(function (s, w) { return s + num(w.minutes); }, 0);
    var days = {};
    ws.forEach(function (w) { days[w.date] = 1; });
    var dayCount = Object.keys(days).length;
    var cells = [
      ['总次数', ws.length, '次'],
      ['打卡天数', dayCount, '天'],
      ['总消耗', totalKcal.toLocaleString('en-US'), 'kcal'],
      ['总时长', (totalMin / 60).toFixed(1), '小时'],
      ['平均每次', ws.length ? round(totalKcal / ws.length) : 0, 'kcal'],
      ['单次最高', ws.reduce(function (m, w) { return Math.max(m, round(w.kcal || 0)); }, 0), 'kcal']
    ];
    $('#kpiGrid').innerHTML = cells.map(function (c) {
      return '<div class="kpi"><span>' + c[0] + '</span><b>' + c[1] + '</b><small>' + c[2] + '</small></div>';
    }).join('');
  }

  /* ---------------- 我的 ---------------- */
  function renderMe() {
    var p = state.profile;
    $('#pSex').value = p.sex;
    $('#pAge').value = p.age;
    $('#pHeight').value = p.height;
    $('#pWeight').value = p.weight;
    $('#statBmr').textContent = round(bmr()).toLocaleString('en-US');
    $('#statTdee').textContent = round(tdee()).toLocaleString('en-US');
    var b = bmi();
    $('#statBmi').textContent = b ? b.toFixed(1) : '—';
  }

  function renderAll() {
    renderHeader();
    renderWeek();
    renderDay();
    renderTrend();
    renderMe();
  }

  /* ---------------- 导入导出 ---------------- */
  function exportData() {
    var blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'fittrack-' + ymd(new Date()) + '.json';
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
    toast('已导出备份');
  }

  function importData(file) {
    var reader = new FileReader();
    reader.onload = function () {
      try {
        var s = JSON.parse(reader.result);
        if (!s || !Array.isArray(s.workouts)) throw new Error('bad');
        if (!confirm('导入会覆盖当前 ' + state.workouts.length + ' 条记录，继续？')) return;
        state.profile = Object.assign({}, DEFAULT.profile, s.profile || {});
        state.workouts = s.workouts.map(normalize);
        state.weights = Array.isArray(s.weights) ? s.weights : [];
        state.ui = s.ui || {};
        save(); renderAll(); toast('导入成功：' + state.workouts.length + ' 条');
      } catch (e) { toast('导入失败：文件格式不对'); }
    };
    reader.readAsText(file);
  }

  /* ---------------- 提示 ---------------- */
  var toastTimer;
  function toast(msg) {
    var t = $('#toast');
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.classList.remove('show'); }, 2200);
  }

  /* ---------------- 事件 ---------------- */
  function activateTab(name) {
    $$('.tab').forEach(function (x) { x.classList.toggle('active', x.getAttribute('data-tab') === name); });
    $$('.panel').forEach(function (p) { p.classList.toggle('active', p.id === 'panel-' + name); });
    document.body.setAttribute('data-tab', name);
  }

  /* 聚焦即全选：手机上点一下就能直接覆盖，不用先删旧数字 */
  function selectOnFocus(el) {
    el.addEventListener('focus', function () {
      setTimeout(function () { try { el.select(); } catch (e) {} }, 0);
    });
  }

  function bind() {
    $$('.tab').forEach(function (b) {
      b.addEventListener('click', function () {
        activateTab(b.getAttribute('data-tab'));
        window.scrollTo({ top: 0, behavior: 'smooth' });
      });
    });

    $('#prevWeek').addEventListener('click', function () { shiftWeek(-7); });
    $('#nextWeek').addEventListener('click', function () { shiftWeek(7); });
    $('#backToday').addEventListener('click', function () {
      ui().selDate = today();
      ui().weekStart = mondayOf(today());
      ui().month = monthKey(new Date());
      renderAll();
    });

    $('#prevMonth').addEventListener('click', function () { shiftMonth(-1); });
    $('#nextMonth').addEventListener('click', function () { shiftMonth(1); });
    $('#backThisMonth').addEventListener('click', function () {
      ui().month = monthKey(new Date());
      renderAll();
    });

    $('#fab').addEventListener('click', function () { openSheet('new'); });
    $('#addForDay').addEventListener('click', function () { openSheet('new'); });

    $$('[data-close]').forEach(function (el) { el.addEventListener('click', closeSheet); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !sheet.hidden) closeSheet(); });

    $$('#typeSeg .seg-btn').forEach(function (b) {
      b.addEventListener('click', function () {
        setType(b.getAttribute('data-type'));
        updateEstimate();
      });
    });

    $$('#levelSeg .seg-btn').forEach(function (b) {
      b.addEventListener('click', function () {
        form.level = b.getAttribute('data-level');
        renderChips(); updateEstimate();
      });
    });

    // 器械 / 时长 / 动作 chips（事件委托）
    sheet.addEventListener('click', function (e) {
      var t = e.target.closest('.chip');
      if (!t) return;
      if (t.hasAttribute('data-machine')) {
        form.machine = t.getAttribute('data-machine');
        renderChips(); updateEstimate();
      } else if (t.hasAttribute('data-move')) {
        var mv = t.getAttribute('data-move');
        var i = form.moves.indexOf(mv);
        if (i >= 0) form.moves.splice(i, 1); else form.moves.push(mv);
        renderChips(); updateEstimate();
      } else if (t.hasAttribute('data-dur')) {
        form.minutes = num(t.getAttribute('data-dur'));
        $('#cMinutes').value = '';
        $('#sMinutes').value = '';
        renderChips(); updateEstimate();
      }
    });

    ['#cIncline', '#cSpeed', '#cHr', '#cMinutes', '#sMinutes', '#wNote'].forEach(function (s) {
      var el = $(s);
      el.addEventListener('input', updateEstimate);
      selectOnFocus(el);
    });
    $('#wDate').addEventListener('change', function () { form.date = $('#wDate').value; });

    $('#wForm').addEventListener('submit', submitForm);

    ['#pSex', '#pAge', '#pHeight', '#pWeight'].forEach(function (s) {
      var el = $(s);
      el.addEventListener('change', function () {
        state.profile.sex = $('#pSex').value;
        state.profile.age = num($('#pAge').value, 30);
        state.profile.height = num($('#pHeight').value, 175);
        state.profile.weight = num($('#pWeight').value, 70);
        var t = today();
        var found = state.weights.filter(function (x) { return x.date === t; })[0];
        if (found) found.kg = state.profile.weight;
        else state.weights.push({ date: t, kg: state.profile.weight });
        save(); renderAll();
      });
      el.addEventListener('focus', function () { setTimeout(function () { try { el.select(); } catch (e) {} }, 0); });
    });

    $('#exportBtn').addEventListener('click', exportData);
    $('#importBtn').addEventListener('click', function () { $('#importFile').click(); });
    $('#importFile').addEventListener('change', function (e) {
      var f = e.target.files && e.target.files[0];
      if (f) importData(f);
      e.target.value = '';
    });
    $('#resetBtn').addEventListener('click', function () {
      if (!confirm('清空全部记录？不可撤销。')) return;
      state = clone(DEFAULT);
      save(); renderAll(); toast('已清空');
    });
  }

  function shiftWeek(delta) {
    var u = ui();
    var selIdx = (parseYmd(u.selDate).getDay() + 6) % 7;
    u.weekStart = addDays(u.weekStart, delta);
    u.selDate = addDays(u.weekStart, selIdx);
    renderAll();
  }

  function shiftMonth(delta) {
    var u = ui();
    var mk = u.month || monthKey(new Date());
    var y = +mk.slice(0, 4), m = +mk.slice(5, 7) - 1;
    var d = new Date(y, m + delta, 1);
    u.month = monthKey(d);
    renderAll();
  }

  /* ---------------- PWA ---------------- */
  function initPwa() {
    var el = $('#pwaState');
    var standalone = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
    if (location.protocol === 'file:') {
      el.textContent = '本地文件模式，PWA 与离线缓存需要在网址下打开才生效。';
      return;
    }
    el.textContent = standalone ? '已作为独立应用运行。' : '添加到主屏幕后即可全屏、离线使用。';
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('sw.js').then(function () {
        if (!standalone) el.textContent = '离线缓存已就绪，可以添加到主屏幕。';
      }).catch(function () {});
    }
  }

  /* ---------------- 示例数据 ---------------- */
  function seedDemo() {
    if (state.workouts.length) return;
    var t = today();
    var rows = [
      [0, 'cardio', 'treadmill', 15, 4, 50, 130],
      [0, 'strength', null, 0, 0, 45, 0],
      [-1, 'cardio', 'elliptical', 0, 0, 35, 122],
      [-2, 'strength', null, 0, 0, 40, 0],
      [-3, 'cardio', 'bike', 0, 0, 40, 135],
      [-5, 'cardio', 'incline-walk', 10, 5, 45, 118],
      [-6, 'strength', null, 0, 0, 30, 0],
      [-7, 'cardio', 'treadmill', 12, 4.5, 45, 0]
    ];
    rows.forEach(function (r, i) {
      var d = addDays(t, r[0]);
      var w;
      if (r[1] === 'strength') {
        w = { type: 'strength', moves: i === 1 ? ['卧推', '推肩', '三头下压'] : ['深蹲', '腿举', '腿弯举'],
          minutes: r[5], level: 'mid' };
      } else {
        w = { type: 'cardio', machine: r[2], incline: r[3], speed: r[4], minutes: r[5], hr: r[6] || null };
      }
      w.date = d; w.id = 'demo' + i; w.createdAt = Date.now() - i * 1000;
      w.kcal = round(estimate(w));
      w.hrKcal = w.hr ? round(keytelKcal(w.hr, w.minutes)) : null;
      state.workouts.push(w);
    });
    state.weights = [
      { date: addDays(t, -21), kg: state.profile.weight + 1.4 },
      { date: addDays(t, -14), kg: state.profile.weight + .8 },
      { date: addDays(t, -7), kg: state.profile.weight + .3 },
      { date: t, kg: state.profile.weight }
    ];
    save();
  }

  /* ---------------- 启动 ---------------- */
  document.addEventListener('DOMContentLoaded', function () {
    ui();
    if (/[?&]demo=1/.test(location.search)) seedDemo();
    if (!state.weights.length) {
      state.weights.push({ date: today(), kg: state.profile.weight });
      save();
    }
    bind();
    renderAll();
    if (/[?&]demo=1/.test(location.search) && location.hash === '#new') openSheet('new');
    initPwa();
  });
})();
