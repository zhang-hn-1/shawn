const areas = [
  ["现场监测", [["rk3588", "边缘采集"], ["live", "视觉巡检"]]],
  ["病害诊断", [["identify", "影像与症状识别"], ["consult", "专家会诊"], ["history", "诊断档案"], ["knowledge", "植保知识"]]],
  ["田间管理", [["dashboard", "农场概览"], ["map", "地块地图"], ["environment", "环境监测"], ["warnings", "风险预警"]]],
  ["设备设置", [["devices", "设备管理"], ["settings", "系统配置"]]]
];
const plots = [
  ["P01","东区 1 号田","南粳 9108","拔节期"], ["P02","东区 2 号田","南粳 9108","拔节期"],
  ["P03","东区 3 号田","淮稻 5 号","孕穗期"], ["P04","东区 4 号田","淮稻 5 号","孕穗期"],
  ["P05","西区 1 号田","甬优 1540","分蘖期"], ["P06","西区 2 号田","甬优 1540","分蘖期"],
  ["P07","西区 3 号田","扬粳 805","抽穗期"], ["P08","西区 4 号田","扬粳 805","灌浆期"]
];
const notes = [
  ["叶色对照","观察同一光照下的叶色、叶尖和叶缘，供有症状的叶片对照。"],
  ["叶瘟观察","复核梭形病斑的轮廓、灰白色中央和褐色边缘，并补拍整株与病斑近照。"],
  ["褐斑观察","观察叶面散布的小型褐斑，记录叶位、斑点密度与叶片黄化情况。"]
];
const kinds = {edge:"边缘节点", camera:"摄像头", env_sensor:"环境传感"};
const statusApi = location.hostname === "zhang-hn-1.github.io"
  ? "https://shawn-nine.vercel.app/api/riceguard-status" : "/api/riceguard-status";
const localCockpit = "http://127.0.0.1:18986";
const localCapture = "http://127.0.0.1:18988/";
const el = id => document.getElementById(id);
const esc = value => String(value).replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[c]);
const routeLink = (route, label) => `<a class="linkbtn" href="#/${route}">${esc(label)} →</a>`;
const card = (title, body) => `<section class="card"><h2>${esc(title)}</h2>${body}</section>`;
const grid = (a,b) => `<div class="grid">${a}${b}</div>`;
const rows = entries => `<ul class="rows">${entries.map(entry => `<li>${entry}</li>`).join("")}</ul>`;
const stamp = date => new Intl.DateTimeFormat("zh-CN",{timeZone:"Asia/Shanghai",dateStyle:"medium",timeStyle:"medium"}).format(new Date(date));
let samples, devices, captured, activeRoute = "rk3588", selected = 0, plot = "P01", filter = "all";
let connection = {state:"checking"}, checking = false;
let registeredOrigin = "", loadedAddressAt = 0;
const isGateway = value => typeof value === "string" && /^https:\/\/[a-z0-9]+(?:-[a-z0-9]+)*\.trycloudflare\.com$/.test(value);

async function readRegisteredOrigin() {
  if (registeredOrigin && Date.now() - loadedAddressAt < 120000) return;
  for (const url of ["https://raw.githubusercontent.com/zhang-hn-1/shawn/riceguard-endpoint/connection.json","./connection.json"]) {
    const abort = new AbortController();
    const timer = setTimeout(()=>abort.abort(),2500);
    try {
      const response = await fetch(url,{cache:"no-store",signal:abort.signal});
      if (response.ok) {
        const {origin} = await response.json();
        if (isGateway(origin)) {
          registeredOrigin=origin;
          loadedAddressAt=Date.now();
          return;
        }
      }
    } catch { /* Fall back to the last address in this release. */ }
    finally { clearTimeout(timer); }
  }
}
const titles = {rk3588:"水稻现场监测", live:"叶片影像巡检", identify:"影像与症状识别", history:"板端诊断档案"};
const stateText = {checking:"正在检查网关",available:"真机网关可连接",online:"板端 NPU 在线",unreachable:"板端暂不可达",unknown:"连接状态待确认"};

function applyConnection() {
  const usable = Boolean(connection.origin);
  const badge = el("connection");
  badge.dataset.online = String(usable);
  badge.textContent = stateText[connection.state] || stateText.unknown;
  const link = el("live");
  link.hidden = !usable;
  if (usable) {
    const showMonitor = connection.fieldMonitor === true && ["rk3588", "live", "history"].includes(activeRoute);
    link.href = new URL(showMonitor ? "/field-monitor" : "/" + activeRoute, connection.origin).href;
    link.textContent = showMonitor ? "打开真机视频与留图 ↗" : activeRoute === "rk3588" ? "进入真机采集 ↗" : "进入板端" + (areas.flatMap(a=>a[1]).find(p=>p[0]===activeRoute)?.[1] || "工作台") + " ↗";
  } else link.removeAttribute("href");
  const manual = el("manualGateway");
  if (manual) {
    manual.hidden = connection.state !== "unknown" || !registeredOrigin;
    if (!manual.hidden) manual.href = registeredOrigin+"/rk3588";
    else manual.removeAttribute("href");
  }
  if (el("probe")) el("probe").disabled = checking;
  if (el("connectionDetail")) el("connectionDetail").textContent = badge.textContent;
}

async function checkConnection() {
  if (checking) return;
  checking = true;
  applyConnection();
  const controller = new AbortController();
  const timer = setTimeout(()=>controller.abort(),9000);
  try {
    const res = await fetch(statusApi,{cache:"no-store",signal:controller.signal});
    if (!res.ok) throw new Error();
    const data = await res.json();
    const ok = ["available","online"].includes(data.state) && /^https:\/\/[a-z0-9-]+\.trycloudflare\.com$/.test(data.origin);
    connection = ok ? data : {state:data.state === "unreachable" ? "unreachable" : "unknown"};
  } catch { connection = {state:"unknown"}; }
  finally { clearTimeout(timer); checking=false; applyConnection(); }
  if (connection.state === "unknown") { await readRegisteredOrigin(); applyConnection(); }
}

function sampleLink(page,i,label) { return routeLink(page+"?sample="+(i+1),label); }
function samplePicker() {
  return '<div class="samples">'+samples.map((s,i)=>`<button type="button" data-sample="${i}" aria-pressed="${i===selected}"><img src="./${esc(s.filename)}" alt=""><span>${esc(s.top1_class_cn)}</span></button>`).join("")+'</div>';
}
function viewer() {
  const s = samples[selected];
  return `<section class="viewer" aria-label="板端实测回放"><div class="photo">
    <img src="./${esc(s.filename)}" alt="${esc(s.top1_class_cn)}叶片实测样本"><span class="source">板端实测回放</span></div>
    <div class="reading"><div><small>识别结果</small><h2>${esc(s.top1_class_cn)}</h2></div><dl>
    <div><dt>置信度</dt><dd>${(s.top1_confidence*100).toFixed(1)}%</dd></div><div><dt>模型耗时</dt><dd>${s.inference_ms.toFixed(2)} ms</dd></div></dl></div></section>`;
}
function records() {
  return rows(samples.map((s,i)=>`<img class="thumb" src="./${esc(s.filename)}" alt=""><div class="grow"><b>${esc(s.top1_class_cn)}</b>
    <small>${(s.top1_confidence*100).toFixed(1)}% · ${s.inference_ms.toFixed(2)} ms</small></div>${sampleLink("identify",i,"查看影像")}`));
}
function stats() {
  return '<div class="stats">'+Object.entries(kinds).map(([key,label])=>`<div class="tile"><small>${label}</small><b>${devices.filter(d=>d.kind===key).length}</b></div>`).join("")+'</div>';
}
function equipment(list) {
  if (!list.length) return '<p>此地块未登记设备。</p>';
  return rows(list.map(d=>`<div class="grow"><b>${esc(d.name)}</b><small>${esc(d.id)} · ${esc(kinds[d.kind])}</small></div>
    <a href="#/map?plot=${esc(d.plotId)}">${esc(d.plotId)}</a>`));
}
function fieldWorkflow() {
  return card("现场联调", '<p>Windows 摄像头采集画面，RK3588 执行识别。已配对的手机可查看实时预览、照片和简报。</p>' +
    '<p>先双击 Windows 的 RiceGuard 快捷方式。摄像头开始采集后，可在电脑端查看自动留图状态或手动保存待复核画面。</p>' +
    `<div class="actions"><a class="linkbtn" href="${localCockpit}/rk3588?source=pc">打开电脑采集 ↗</a><a class="linkbtn" href="${localCapture}">打开留图面板 ↗</a></div>`);
}
function markup() {
  const s = samples[selected];
  const date = stamp(captured);
  const meta = `<p class="meta">${esc(s.device)}<br>实测于 ${esc(date)}（北京时间）</p>`;
  switch(activeRoute) {
    case "rk3588":
      return fieldWorkflow()+grid(viewer(),card("叶片影像识别",samplePicker()+meta+sampleLink("identify",selected,"查看诊断详情")));
    case "live":
      return fieldWorkflow()+grid(card("巡检影像",records()),card("巡检来源",'<p>本次归档包含三张送入 RK3588 的叶片影像。</p>'+meta+routeLink("history","查看本批次记录")));
    case "identify":
      return grid(viewer(),card("影像复核",samplePicker()+`<h3>${notes[selected][0]}</h3><p>${notes[selected][1]}</p>`+sampleLink("consult",selected,"准备会诊材料")));
    case "consult":
      return grid(card("会诊材料",samplePicker()+`<label for="complaint">田间观察</label><textarea id="complaint" rows="3" placeholder="记录叶位、症状和出现时间"></textarea>
        <div class="actions"><button id="download">下载会诊材料摘要</button><a class="linkbtn" download href="./${esc(s.filename)}">保存样本影像</a></div>`),
        card("影像初筛",`<p>${esc(s.top1_class_cn)} · 置信度 ${(s.top1_confidence*100).toFixed(1)}%</p>`+meta+'<p>连接板端后，可提交影像与观察记录，查看专家意见和报告。</p>'));
    case "history":
      return card("归档样本",'<p>'+esc(date)+' · RK3588 NPU 实测</p>'+records());
    case "knowledge":
      return grid(card("叶片观察要点",samplePicker()+`<h3>${notes[selected][0]}</h3><p>${notes[selected][1]}</p>`),viewer());
    case "dashboard":
      return grid(card("杭州监测点",'<p>设备登记</p>'+stats()+routeLink("devices","查看设备")),card("田间地块",`<p>地块档案共 ${plots.length} 块，按东区、西区编排。</p>`+routeLink("map","打开地块地图")+routeLink("environment","查看传感器布设")));
    case "map": {
      const field = plots.find(p=>p[0]===plot) || plots[0];
      const tiles = plots.map(p=>`<button class="tile" data-plot="${p[0]}" aria-pressed="${p[0]===field[0]}"><small>${p[0]}</small><b>${p[1]}</b></button>`).join("");
      return grid(card("田块分区示意",'<div class="plots">'+tiles+'</div>'),card(field[1],`<p>档案品种 · ${field[2]}<br>档案生育期 · ${field[3]}</p>`+equipment(devices.filter(d=>d.plotId===field[0]))));
    }
    case "environment":
      return grid(card("环境传感器布设",equipment(devices.filter(d=>d.kind==="env_sensor"))),card("环境读数","<p>此档案仅保存布设位置。当前温湿度和历史曲线可在接通的板端工作台查看。</p>"+routeLink("map","查看布设地块")));
    case "warnings":
      return grid(card("风险预警","<p>公开档案未收录现场告警。实时预警由板端工作台提供。</p>"+routeLink("settings","查看连接")),card("影像复核记录",records()));
    case "devices":
      return card("设备登记",stats()+'<div class="filters">'+Object.entries({all:"全部",...kinds}).map(([k,v])=>`<button data-kind="${k}" aria-pressed="${filter===k}">${v}</button>`).join("")+'</div>'+equipment(devices.filter(d=>filter==="all"||d.kind===filter)));
    case "settings":
      return grid(card("板端连接",'<p id="connectionDetail"></p><button id="probe">重新检测</button> <a id="manualGateway" class="linkbtn" hidden>手动访问已登记网关 ↗</a>'),
        fieldWorkflow());
  }
}

function render() {
  const [path, query] = location.hash.slice(1).replace(/^\//,"").split("?");
  const area = areas.find(([,pages])=>pages.some(([p])=>p===path)) || areas[0];
  activeRoute = area[1].some(([p])=>p===path) ? path : "rk3588";
  const params = new URLSearchParams(query);
  const index = Number(params.get("sample"))-1;
  if (Number.isInteger(index) && samples[index]) selected=index;
  if (plots.some(p=>p[0]===params.get("plot"))) plot=params.get("plot");
  el("areas").innerHTML = areas.map(a=>`<a href="#/${a[1][0][0]}" ${a===area?'aria-current="page"':""}>${a[0]}</a>`).join("");
  el("tabs").innerHTML = area[1].map(([p,n])=>`<a href="#/${p}" ${p===activeRoute?'aria-current="page"':""}>${n}</a>`).join("");
  const subtitle=area[1].find(p=>p[0]===activeRoute)[1];
  el("section").textContent=area[0]+"　/　"+subtitle;
  el("title").textContent=titles[activeRoute]||subtitle;
  document.title="稻影知微 · "+el("title").textContent;
  el("content").innerHTML=markup();
  let note=el("complaint");
  if (note) {
    try { note.value=sessionStorage.getItem("riceguard-note-"+selected)||""; } catch {}
    note.oninput=()=>{try { sessionStorage.setItem("riceguard-note-"+selected,note.value); } catch {}};
    el("download").onclick=()=>{
      const s=samples[selected];
      const content=["稻影知微 · 会诊材料摘要",stamp(captured)+"（北京时间）",s.filename,s.top1_class_cn,
        "置信度 "+(s.top1_confidence*100).toFixed(1)+"%　耗时 "+s.inference_ms+" ms",s.device,"田间观察",note.value].join("\n");
      const url=URL.createObjectURL(new Blob([content],{type:"text/plain;charset=utf-8"}));
      const a=document.createElement("a"); a.href=url; a.download="叶片会诊材料.txt"; a.click();
      setTimeout(()=>URL.revokeObjectURL(url),2000);
    };
  }
  if (el("probe")) el("probe").onclick=checkConnection;
  applyConnection();
}
el("content").addEventListener("click",e=>{
  const b=e.target.closest("button"); if (!b) return;
  if (b.dataset.sample !== undefined) location.hash="/"+activeRoute+"?sample="+(Number(b.dataset.sample)+1);
  if (b.dataset.plot) location.hash="/map?plot="+b.dataset.plot;
  if (b.dataset.kind) { filter=b.dataset.kind; render(); }
});
async function localData(file) {
  const res=await fetch("./"+file); if (!res.ok) throw new Error(file);
  return res.json();
}
try {
  const [batch, site]=await Promise.all([localData("samples.json"),localData("farm-site.json")]);
  samples=batch.samples; captured=batch.captured; devices=site.devices;
  render(); window.addEventListener("hashchange",render);
  void checkConnection();
  setInterval(()=>{if (!document.hidden) void checkConnection();},30000);
  document.addEventListener("visibilitychange",()=>{if (!document.hidden) void checkConnection();});
} catch {
  el("content").textContent="样本档案暂时无法读取，请刷新重试。";
}
