(() => {
  'use strict';
  const ROOT = '/student/teachingEvaluation/newEvaluation/';
  const INDEX = ROOT + 'index';
  const ID = 'evaluation-assistant-panel';
  const now = () => performance.now();
  const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
  const clean = s => String(s || '').replace(/[\s\u200b\ue000-\uf8ff]/g, '');
  const txt = el => clean(el && (el.innerText || el.textContent));
  const all = (el, css) => Array.from(el.querySelectorAll(css));
  const check = (ok, why) => { if (!ok) throw new Error(why); };
  const one = (items, why) => { check(items.length === 1, why); return items[0]; };
  const visible = el => !!el && !!el.getClientRects().length &&
    el.ownerDocument.defaultView.getComputedStyle(el).visibility === 'visible';
  const disabled = el => el.matches(':disabled,[disabled],[readonly]') ||
    !!el.closest('.disabled,[aria-disabled="true"],[inert]') ||
    el.ownerDocument.defaultView.getComputedStyle(el).pointerEvents === 'none';
  const formPath = path => path.startsWith(ROOT + 'evaluation/') &&
    /^[A-Za-z0-9_-]+\/?$/.test(path.slice((ROOT + 'evaluation/').length));
  if (window.top !== window || !location.hostname ||
      !/^https?:$/.test(location.protocol) || !(location.pathname === INDEX || formPath(location.pathname))) {
    window.alert('请在教务平台的教学评估列表或待评问卷中使用。');
    return;
  }
  const old = document.getElementById(ID);
  if (old) {old.animate([{opacity:.3},{opacity:1}],450);return}
  const batch = location.pathname === INDEX;
  const initialPath = location.pathname;
  const panel = document.createElement('aside');
  panel.id = ID;
  panel.style.cssText = 'position:fixed;right:18px;bottom:22px;z-index:2147483646;width:min(355px,90vw);color:#18344b;background:white;border:1px solid #99b7c7;border-radius:14px;padding:17px;box-shadow:0 8px 38px #17384b38;box-sizing:border-box;font:14px/1.65 system-ui,sans-serif;text-align:left';
  function add(tag, label, style) {
    const el = document.createElement(tag);
    el.textContent = label;
    el.style.cssText = style || '';
    if (tag === 'button') el.type = 'button';
    panel.appendChild(el);
    return el;
  }
  add('strong', '评教助手 · ' + (batch ? '后台逐份评估' : '当前问卷'), 'font-size:17px;color:#103955');
  add('div', '全部 100 分 · 单选及多选仅 A · 意见“无”', 'margin:6px 0');
  const status = add('div', '', 'background:#edf6fa;padding:10px;border-radius:8px;margin-bottom:10px;white-space:pre-wrap');
  const note = add('div', batch ? '每次处理一份问卷，等平台允许保存并核实结果后再打开下一份。请保留本页。' :
    '只处理这份问卷。保留符合要求的答案，遇到不同答案会停止。', 'font-size:13px;margin-bottom:10px');
  const btn = (s, primary) => add('button', s, 'font:inherit;cursor:pointer;margin:3px 6px 0 0;padding:5px 10px;border-radius:7px;border:1px solid #146959;background:'+(primary?'#146959;color:white':'white;color:#146959'));
  const preview = btn('重新检查');
  const start = btn(batch ? '开始后台逐份评估' : '准备本份', true);
  const stop = btn('关闭');
  const probe = batch && btn('只读检查首份');
  document.body.appendChild(panel);
  let active = false, armed = false, child = null, worker = null, count = 0, snapshot = null, replies = [];
  const say = message => { status.textContent = message; };
  const guard = () => {
    check(active && panel.isConnected && location.pathname === initialPath, '控制页已停止或变更。');
    if (batch) check(worker && worker.isConnected && child && child.document, '后台工作页不可用或已停止。');
  };
  function openWorker() {
    check(batch && !worker, '后台工作页状态异常。');
    const frame = document.createElement('iframe');
    frame.id = 'evaluation-assistant-worker';
    frame.title = '评教后台工作页';
    frame.tabIndex = -1;
    frame.setAttribute('aria-hidden', 'true');
    frame.style.cssText = 'position:fixed;left:-20000px;top:0;width:1200px;height:900px;border:0;opacity:0;pointer-events:none;z-index:-1';
    (document.body || document.documentElement).appendChild(frame);
    worker = frame;
    child = frame.contentWindow;
    frame.src = INDEX;
  }
  function closeWorker() {
    if (worker) worker.remove();
    worker = null;
    child = null;
  }
  function getList(doc) {
    check(doc.location.pathname === INDEX, '请返回教学评估列表。');
    const table = one(all(doc, 'table#codeTable').filter(visible), '请先打开期末评教，等列表加载后重新检查。');
    const rows = Array.from(table.rows).filter(visible);
    const header = one(Array.from(table.rows).filter(r => Array.from(r.cells).some(c => txt(c) === '是否已评估')), '找不到评估状态列。');
    const names = Array.from(header.cells,txt).filter(Boolean);
    const cols = ['序号','操作','问卷名称','被评人','评估内容','评估课程号','评估课序号','是否已评估'];
    check(cols.every((n,i)=>names.filter(s=>cols.includes(s))[i]===n),'课程表列名已变化。');
    const list = [];
    for (const row of rows) {
      if (row === header || row.closest('tfoot')) continue;
      const cells = Array.from(row.cells).filter(c=>visible(c)&&txt(c));
      if (!cells.length) continue;
      if (cells.length!==8 && !cells.some(c=>/^(查看|评估)$/.test(txt(c)))) continue;
      check(cells.length===8,'课程行有效列数为 '+cells.length+'，预期 8 列。');
      const [num,op,title,teacher,course,code,seq,state] = cells.map(txt);
      check(/^\d+$/.test(num) && title.includes('期末学生评教') && teacher && course && code && seq, '请确认已选期末评教，且列表已完整载入。');
      const pending = state === '否' && op === '评估';
      check(pending || (state === '是' && op === '查看'), '评估状态和操作不对应。');
      let button;
      if (pending) {
        button = one(all(cells[1], 'button,a,input[type=button],[role=button]').filter(e => visible(e) &&
          (txt(e) || clean(e.value)) === '评估'), '未找到唯一评估按钮。');
        check(!disabled(button) && !button.matches('[target=_blank]'), '评估入口不可用或另开窗口。');
      }
      const key = JSON.stringify([title,teacher,course,code,seq]);
      check(!list.some(x => x.key === key), '有重复的课程标识。');
      list.push({key, num, course, teacher, title, seq, pending, button});
    }
    const total = txt(doc.body).match(/当前显示第\d+[~～\-至]\d+条[，,]共(\d+)条/);
    check(list.length && (!total || Number(total[1]) === list.length) && list.every((r,i)=>list.some(t=>+t.num===i+1)), '识别 '+list.length+' 行，请核对页码和总数。');
    return list.sort((a,b)=>Number(a.num)-Number(b.num));
  }
  function letter(input) {
    const label = input.labels && input.labels[0];
    const sibling = input.nextElementSibling;
    const parts = [txt(label), clean(input.getAttribute('aria-label')), clean(input.nextSibling?.textContent),
      sibling && sibling.matches('span,b,em') ? txt(sibling) : ''];
    for (const part of parts) {
      const m = part && part.match(/^(?:[（(]([A-Z])[）)]|([A-Z])[、.．:：])/);
      if (m) return m[1] || m[2];
    }
    return '';
  }
  function inspect(doc, item) {
    check(formPath(doc.location.pathname), '当前并非评教问卷。');
    const body = txt(doc.body);
    check(body.includes('学生评教') && body.includes('问卷内容') && body.includes('评教指标内容'), '未识别学生评教问卷。');
    if (item) {
      const info = body.split('问卷内容')[0].split('被评人').pop();
      const people = s => s.split(/[,，、]/).sort().join(',');
      check(people(info.split('评估内容')[0]) === people(item.teacher) &&
        info.includes('评估内容'+item.course+'课序号'+item.seq) && body.includes(item.title), '问卷与目标课程或教师不一致。');
    }
    const save = one(all(doc, '#savebutton'), '没有唯一的保存按钮。');
    const table = one(all(doc,'table').filter(t => visible(t) && Array.from(t.rows).some(r =>
      Array.from(r.cells).some(c => txt(c) === '评教指标内容'))), '未识别唯一问卷表。');
    const fields = [], groups = [];
    const summary = {scores:0, single:0, multi:0, comments:0};
    let type = '', questions = 0;
    for (const row of Array.from(table.rows)) {
      if (!visible(row)) continue;
      const match = txt(row).match(/[（(](分数题|单选题|多选题|主观评价)[）)]$/);
      if (match) {
        check(!type, '有题目未识别到答案区。');
        type = match[1];
        questions++;
      }
      const inputs = all(row,'input:not([type=hidden]),textarea,select,[contenteditable=true]');
      if (!inputs.length) { check(match || !txt(row), '存在不支持的题型。'); continue; }
      check(type && inputs.every(e => !e.matches(':disabled,[readonly],[aria-disabled=true]')), '存在无法填写的题目。');
      if (type === '分数题' || type === '主观评价') {
        const score = type === '分数题';
        for (const el of inputs) {
          const target = score ? '100' : '无';
          check(visible(el) && (score ? el.tagName === 'INPUT' && ['number','text','tel'].includes(el.type) &&
            (/1[-~至～—]100/.test(clean(el.placeholder)) || el.max === '100') :
            el.matches('textarea') || (el.tagName === 'INPUT' && el.type === 'text')), '分数或意见控件不符。');
          check(!el.value || el.value === target, '已有不同的分数或意见，已保留原值。');
          fields.push({el,target});
          if (score) summary.scores++; else summary.comments++;
        }
      } else {
        const single = type === '单选题';
        const letters = inputs.map(letter);
        check(inputs.length >= 2 && inputs.every(e => e.type === (single ? 'radio' : 'checkbox')) &&
          letters.every(Boolean) && new Set(letters).size === inputs.length && letters.includes('A'), '无法从选项文字唯一识别 A。');
        const a = inputs[letters.indexOf('A')];
        check(inputs.every(e => !e.checked || e === a), '已有非 A 选项，未改动。');
        groups.push(a);
        if (single) summary.single++; else summary.multi++;
      }
      type = '';
    }
    check(!type && summary.scores && summary.single && summary.comments && questions === groups.length + 2 &&
      all(table, 'input:not([type=hidden]),textarea,select,[contenteditable=true]').every(el => fields.some(f=>f.el===el) || groups.some(g=>g.closest('tr')===el.closest('tr'))), '问卷不完整或题型有变化。');
    const missing = fields.filter(f=>!f.el.value).length + groups.filter(a=>!a.checked).length;
    return {save, fields, groups, missing, summary, table, questions};
  }
  function fill(plan) {
    for (const {el,target} of plan.fields) {
      if (el.value === target) continue;
      check(el.isConnected && !el.value, '填写时问卷发生变化。');
      el.value = target;
      for (const event of ['input','change','blur']) el.dispatchEvent(new el.ownerDocument.defaultView.Event(event,{bubbles:event!=='blur'}));
    }
    for (const a of plan.groups) if (!a.checked) {
      check(a.isConnected && !a.disabled, '选项发生变化。');
      a.click();
    }
  }
  function blocked(doc, save) {
    const label = txt(save) || clean(save.value);
    if (!visible(save) || disabled(save) || label !== '保存') return true;
    if (all(doc, '.modal.show,.modal.in,.bootbox,.layui-layer,[role=dialog],dialog[open]').some(visible)) return true;
    const body = doc.body.innerText.split('评教助手 · ')[0];
    const notice = clean(body).match(/请于(.*?)之后再进行保存操作/);
    if (notice && !/^(?:0+分)?0+秒$/.test(notice[1])) return true;
    const timers = body.match(/(?:倒计时|还需|剩余|请等待|还要等待|请在|距离保存)[^\n。]{0,14}?\d{1,3}\s*(?:分钟?(?:\s*\d{1,2}\s*秒)?|秒|[:：]\s*\d{1,2})|\d{1,3}\s*秒(?:钟)?(?:后)?|(?:^|\s)\d{1,2}[:：]\d{2}(?=\s|$)/gm) || [];
    return timers.some(t=>/[1-9]/.test(t));
  }
  function watchSave(doc) {
    const w=doc.defaultView,jq=w.jQuery;
    check(jq&&typeof jq.ajax==='function','未识别到平台保存请求实现。');
    if(w.__evaluationAssistantWatched)return;
    const ajax=jq.ajax;
    jq.ajax=function(opts){
      if(opts&&typeof opts.url==='string'&&/\/questionsAdd\/doSave(?:\?|$)/.test(opts.url)){
        const success=opts.success,error=opts.error;
        opts.success=function(data){
          replies.push({at:now(),result:String(data&&data.result==null?'':data.result),msg:String(data&&data.msg==null?'':data.msg),msg2:String(data&&data.msg2==null?'':data.msg2)});
          if(typeof success==='function')return success.apply(this,arguments);
        };
        if(typeof error==='function')opts.error=function(xhr,status,err){
          replies.push({at:now(),result:'__network_error',msg:'HTTP '+xhr.status+' '+(status||err||'请求失败')});
          return error.apply(this,arguments);
        };
      }
      return ajax.apply(this,arguments);
    };
    w.__evaluationAssistantWatched=true;
  }
  async function handle(doc, item, prefix) {
    guard();
    replies=[];
    watchSave(doc);
    const plan = inspect(doc,item);
    fill(plan);
    say(prefix+'已填写 · 正在等待平台真实倒计时放行。');
    const limit = now()+30*60*1000;
    while (true) {
      await sleep(1000);
      guard();
      check((batch ? child.document : document) === doc && plan.table.isConnected, '问卷已离开或刷新。');
      check(now()<limit, '等待超时，请人工检查倒计时和保存状态。');
      if (blocked(doc,plan.save)) {
        const hint=clean(doc.body.innerText).match(/请于((?:\d+分)?\d+秒)之后再进行保存操作/);
        say(prefix+'已填写 · '+(hint?'平台剩余 '+hint[1]:'等待平台允许保存'));
        continue;
      }
      const current = inspect(doc,item);
      check(!current.missing && current.save === plan.save && current.table === plan.table &&
        JSON.stringify(current.summary) === JSON.stringify(plan.summary) &&
        current.fields.every(({el})=>!el.validity || el.validity.valid), '答案未全部通过复核。');
      if (blocked(doc,current.save)) continue;
      guard();
      say(prefix+'平台已放行 · 正在提交这一份。');
      current.save.click();
      return;
    }
  }
  async function waitFor(test, ms, why) {
    const since = now();
    while (now()-since < ms) {
      guard();
      if (child.location.href !== 'about:blank') {
        check(child.location.origin === location.origin, '工作页离开了教务平台。');
        const doc = child.document;
        if (doc.readyState !== 'loading') {
          const result = test(doc);
          if (result) return result;
        }
      }
      await sleep(600);
    }
    throw new Error(why);
  }
  function readList(doc) {
    if (doc.location.pathname !== INDEX || !doc.querySelector('#codeTable')) return null;
    if (!all(doc,'#codeTable td').some(c=>['是','否'].includes(txt(c)))) return null;
    return getList(doc);
  }
  async function runBatch(queue,readOnly=false) {
    count=0;
    const pending = getList(document).filter(r=>r.pending);
    check(queue.length===pending.length && pending.every((r,i)=>r.key===queue[i].key), '待评列表已变化，请重新检查。');
    say('正在后台加载工作页，首份为第 '+queue[0].num+' 行。');
    openWorker();
    let fresh = await waitFor(readList, 60000, '后台工作页未加载列表。');
    for (const item of queue) {
      guard();
      const row = one(fresh.filter(r=>r.key===item.key), '新列表中的目标不唯一或已消失。');
      if (!row.pending) { count++; continue; }
      check(row.button.isConnected && !disabled(row.button) && txt(row.button)==='评估', '评估按钮已变更。');
      const prefix = '已核实 '+count+'/'+queue.length+' 份 · 第 '+row.num+' 行\n'+item.course+'\n';
      say(prefix+'正在打开问卷。');
      row.button.click();
      const doc = await waitFor(d=> formPath(d.location.pathname) && d.querySelector('#savebutton') &&
        txt(d.body).includes('主观评价') && d, 45000, '未打开问卷，请检查工作页。');
      if (readOnly) {
        const s=inspect(doc,item).summary;
        say('第 '+row.num+' 行检查通过，未填写或保存。\n'+s.scores+' 个分数，'+s.single+' 单选，'+s.multi+' 多选，'+s.comments+' 个意见框。');
        return;
      }
      await handle(doc,item,prefix);
      say(prefix+'平台已放行，已点保存一次 · 等待保存回执和列表核实。');
      let confirmed = 0, returning = false;
      fresh = await waitFor(d=>{
        const reply=replies[0];
        if(reply){
          if(reply.result==='ok'){if(!confirmed)confirmed=reply.at}
          else if(reply.result.startsWith('/login'))throw Error('平台要求重新登录，已停止');
          else if(!reply.result.startsWith('/'))throw Error('平台未接受保存，原因是'+(reply.msg2||reply.msg||reply.result));
        }
        if (d === doc && !confirmed) {
          const ok = all(d, '.modal,.bootbox,.layui-layer,[role=dialog],.alert-success,.toast-success,.sweet-alert').filter(e=>visible(e) && /成功/.test(txt(e)) && !/失败|错误|未成功|是否|取消|[?？]/.test(txt(e)));
          if (ok.length === 1) {
            const close = all(ok[0], 'button,a').filter(e=>visible(e) && !disabled(e) && /^(确定|确认|关闭|知道了|OK)$/.test(txt(e)));
            if (close.length === 1) close[0].click();
            confirmed = now();
          }
        }
        if (d === doc && confirmed && !returning && now()-confirmed > 3500 && formPath(d.location.pathname)) {
          returning = true;
          child.location.assign(INDEX);
          return null;
        }
        if(d!==doc&&!formPath(d.location.pathname)&&d.location.pathname!==INDEX)throw Error('平台返回 '+d.location.pathname+'，可能要求重新登录');
        const list = readList(d);
        if (list && list.some(r=>r.key===item.key && !r.pending)) return list;
        return null;
      }, 300000, '尚未核实保存结果。请手动核对列表，本次不会重试。');
      count++;
    }
    say('已在后台核实 '+count+' 份变为“是 / 查看”。任务完成，请刷新原列表核对。');
  }
  function scan() {
    armed = false;
    start.textContent = batch ? '开始后台逐份评估' : '准备本份';
    start.disabled = true;
    if (probe) probe.disabled=true;
    try {
      if (batch) {
        const list = getList(document);
        snapshot = list.filter(r=>r.pending);
        const first = snapshot[0];
        say('共 '+list.length+' 份，跳过 '+(list.length-snapshot.length)+' 份，待评 '+snapshot.length+' 份。\n'+(first ? '从第 '+first.num+' 行开始 · '+first.course+'\n运行时请保持浏览器和本页打开。' : '没有待评课程。'));
        if (first) start.textContent = '开始后台逐份评估 '+snapshot.length+' 份';
        start.disabled = !snapshot.length;
        probe.disabled=start.disabled;
      } else {
        const {summary:s,missing} = inspect(document);
        say('只读检查 · '+s.scores+' 个分数，'+s.single+' 单选，'+s.multi+' 多选，'+s.comments+' 个意见框。\n'+(missing ? '还需填写 '+missing+' 项。' : '全部符合，无需重填。'));
        start.disabled = false;
      }
    } catch (e) { say('仅检查，未保存。'+e.message); }
  }
  preview.onclick = scan;
  if (probe) probe.onclick=async()=>{
    if(active||probe.disabled)return;
    active=probe.disabled=start.disabled=preview.disabled=true;
    stop.textContent='停止';
    try {await runBatch(snapshot,true)}
    catch(e){if(active)say('只读检查停止。'+e.message)}
    finally {active=false;closeWorker();start.disabled=preview.disabled=probe.disabled=false;stop.textContent='关闭'}
  };
  stop.onclick = () => {
    if (!active) { closeWorker(); panel.remove(); return; }
    active = false;
    say('已停止。已发出的保存无法撤回，请核对平台。');
    stop.textContent = '关闭';
  };
  start.onclick = async () => {
    if (active || start.disabled) return;
    if (!batch && !armed) {
      armed = true;
      start.textContent = '确认保存本份';
      note.textContent = '再次点击将真实填写，平台允许后保存。请核对答案符合实际。';
      return;
    }
    active = true;
    if (probe) probe.disabled=true;
    start.disabled = preview.disabled = true;
    stop.textContent = '停止';
    try {
      if (batch) await runBatch(snapshot);
      else {
        await handle(document,null,'当前问卷 · ');
        say('已点击一次保存。请核对平台结果，确认状态变为“是”后再批量。');
      }
    } catch (e) {
      if (active) say('已停止。'+(e.name === 'SecurityError' ? '工作页已离开同源页面。' : e.message)+' 请核对平台。');
    } finally {
      active = false;
      closeWorker();
      stop.textContent = '关闭';
    }
  };
  scan();
})();
