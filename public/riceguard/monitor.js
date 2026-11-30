const board = "https://jokes-geology-defines-tend.trycloudflare.com";
const byId = id => document.getElementById(id);
byId("live").href = board + "/rk3588";
byId("consult").href = board + "/consult";

async function loadSamples() {
  const response = await fetch("./samples.json");
  if (!response.ok) throw new Error();
  const {captured, samples} = await response.json();
  byId("date").textContent = new Intl.DateTimeFormat("zh-CN", {
    timeZone: "Asia/Shanghai", dateStyle: "short", timeStyle: "medium"
  }).format(new Date(captured));
  const choices = samples.map((sample, index) => {
    const button = document.createElement("button");
    const thumb = new Image();
    thumb.src = "./" + sample.filename;
    thumb.alt = "";
    button.append(thumb, document.createTextNode(sample.top1_class_cn));
    button.onclick = () => select(index);
    byId("samples").append(button);
    return button;
  });
  function select(index) {
    const sample = samples[index];
    byId("leaf").src = "./" + sample.filename;
    byId("leaf").alt = sample.top1_class_cn + "叶片实测样本";
    byId("label").textContent = sample.top1_class_cn;
    byId("confidence").textContent = (sample.top1_confidence * 100).toFixed(1) + "%";
    byId("latency").textContent = sample.inference_ms.toFixed(2) + " ms";
    byId("device").textContent = sample.device;
    choices.forEach((item, i) => item.setAttribute("aria-pressed", String(i === index)));
  }
  select(0);
}
loadSamples().catch(() => { byId("label").textContent = "样本记录暂不可用"; });
