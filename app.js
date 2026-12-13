"use strict";

const $ = (id) => document.getElementById(id);
const stage = $("stage"), video = $("video"), photo = $("photo"), overlay = $("overlay");
const stepBox = $("stepBox"), resultEl = $("result"), measureList = $("measureList");

let stream = null;
let naturalW = 0, naturalH = 0;
// Pontos em coordenadas normalizadas (0..1) sobre a foto.
let refPoints = [];        // até 2 pontos da referência
let measures = [];         // [{points:[p1,p2]}] medições concluídas
let pendingMeasure = [];   // pontos da medição em andamento

function isPlane() { return $("surfaceSelect").value === "plane"; }
function refNeeded() { return isPlane() ? 4 : 2; }

function referenceSize() {
  const sel = $("referenceSelect");
  if (sel.value === "custom") {
    const w = parseFloat($("customW").value.replace(",", "."));
    const h = parseFloat($("customH").value.replace(",", "."));
    return (Number.isFinite(w) && w > 0 && Number.isFinite(h) && h > 0) ? { w, h } : null;
  }
  const [w, h] = sel.value.split("x").map(Number);
  return { w, h };
}

// Homografia: mapeia pontos da foto (pixels) para o plano real (cm),
// usando os 4 cantos da referência. Corrige a perspectiva.
function solveLinear(A, b) {
  const n = b.length;
  const M = A.map((row, i) => [...row, b[i]]);
  for (let c = 0; c < n; c++) {
    let piv = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[piv][c])) piv = r;
    if (Math.abs(M[piv][c]) < 1e-12) return null;
    [M[c], M[piv]] = [M[piv], M[c]];
    for (let r = 0; r < n; r++) {
      if (r === c) continue;
      const f = M[r][c] / M[c][c];
      for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k];
    }
  }
  return M.map((row, i) => row[n] / row[i]);
}

function homography() {
  const size = referenceSize();
  if (!size || refPoints.length < 4) return null;
  const src = refPoints.map((p) => [p.x * naturalW, p.y * naturalH]);
  const dst = [[0, 0], [size.w, 0], [size.w, size.h], [0, size.h]];
  const A = [], b = [];
  for (let i = 0; i < 4; i++) {
    const [x, y] = src[i], [u, v] = dst[i];
    A.push([x, y, 1, 0, 0, 0, -u * x, -u * y]); b.push(u);
    A.push([0, 0, 0, x, y, 1, -v * x, -v * y]); b.push(v);
  }
  const h = solveLinear(A, b);
  if (!h) return null;
  return (p) => {
    const x = p.x * naturalW, y = p.y * naturalH;
    const d = h[6] * x + h[7] * y + 1;
    return [(h[0] * x + h[1] * y + h[2]) / d, (h[3] * x + h[4] * y + h[5]) / d];
  };
}

function distPx(a, b) {
  const dx = (a.x - b.x) * naturalW;
  const dy = (a.y - b.y) * naturalH;
  return Math.hypot(dx, dy);
}

function measureCm(points) {
  const size = referenceSize();
  if (!size || points.length < 2) return null;
  if (isPlane()) {
    const H = homography();
    if (!H) return null;
    const [x1, y1] = H(points[0]), [x2, y2] = H(points[1]);
    return Math.hypot(x2 - x1, y2 - y1);
  }
  if (refPoints.length < 2) return null;
  const refPx = distPx(refPoints[0], refPoints[1]);
  if (!refPx) return null;
  return (distPx(points[0], points[1]) / refPx) * size.w;
}

function fmt(cm) {
  if (cm >= 100) return `${(cm / 100).toFixed(2).replace(".", ",")} m (${cm.toFixed(1).replace(".", ",")} cm)`;
  return `${cm.toFixed(1).replace(".", ",")} cm`;
}

function setStep(html) { stepBox.innerHTML = html; }

function updateStep() {
  if (!naturalW) {
    setStep("<strong>Passo 1:</strong> abra a câmera ou escolha uma foto. Coloque a referência ao lado do objeto, no mesmo plano.");
  } else if (refPoints.length < refNeeded()) {
    setStep(isPlane()
      ? `<strong>Passo 2:</strong> toque nos 4 cantos da referência, na ordem: superior esquerdo → superior direito → inferior direito → inferior esquerdo (${refPoints.length}/4).`
      : `<strong>Passo 2:</strong> toque nos dois extremos da referência (${refPoints.length}/2).`);
  } else if (!measures.length && !pendingMeasure.length) {
    setStep("<strong>Passo 3:</strong> agora toque nos dois extremos do objeto que quer medir.");
  } else if (pendingMeasure.length === 1) {
    setStep("<strong>Passo 3:</strong> toque no outro extremo do objeto.");
  } else {
    setStep("<strong>Pronto!</strong> Toque em mais dois pontos para medir outro objeto na mesma foto, ou arraste os pontos para ajustar.");
  }
}

function render() {
  const hasPhoto = naturalW > 0;
  overlay.hidden = !hasPhoto;
  $("btnDownload").disabled = !hasPhoto;
  if (!hasPhoto) { resultEl.textContent = ""; measureList.innerHTML = ""; updateStep(); return; }

  const W = stage.clientWidth, H = stage.clientHeight;
  overlay.setAttribute("viewBox", `0 0 ${W} ${H}`);
  const px = (p) => [p.x * W, p.y * H];
  let svg = "";

  const line = (pts, color, label) => {
    if (pts.length < 2) return "";
    const [x1, y1] = px(pts[0]), [x2, y2] = px(pts[1]);
    const mx = (x1 + x2) / 2, my = (y1 + y2) / 2;
    return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${color}" stroke-width="3" stroke-linecap="round"/>
      ${label ? `<g><rect x="${mx - 52}" y="${my - 30}" width="104" height="24" rx="8" fill="rgba(0,0,0,.72)"/>
      <text x="${mx}" y="${my - 14}" fill="#fff" font-size="14" font-weight="700" text-anchor="middle">${label}</text></g>` : ""}`;
  };
  const dot = (p, color, kind, idx) => {
    const [x, y] = px(p);
    return `<g class="point" data-kind="${kind}" data-idx="${idx}">
      <circle cx="${x}" cy="${y}" r="16" fill="transparent"/>
      <circle cx="${x}" cy="${y}" r="8" fill="${color}" stroke="#fff" stroke-width="2.5"/></g>`;
  };

  const size = referenceSize();
  if (isPlane() && refPoints.length >= 2) {
    const pts = refPoints.map((p) => px(p).join(",")).join(" ");
    svg += `<polygon points="${pts}" fill="rgba(56,189,248,.15)" stroke="#38bdf8" stroke-width="3" stroke-linejoin="round"/>`;
    if (refPoints.length === 4 && size) {
      const [lx, ly] = px(refPoints[0]);
      svg += `<g><rect x="${lx}" y="${ly - 32}" width="150" height="24" rx="8" fill="rgba(0,0,0,.72)"/>
        <text x="${lx + 75}" y="${ly - 16}" fill="#fff" font-size="14" font-weight="700" text-anchor="middle">ref ${size.w}×${size.h} cm</text></g>`;
    }
  } else {
    svg += line(refPoints, "#38bdf8", size ? `ref ${fmt(size.w)}` : "referência");
  }
  measures.forEach((m, i) => {
    const cm = measureCm(m.points);
    svg += line(m.points, "#22c55e", cm != null ? fmt(cm) : "");
  });
  svg += line(pendingMeasure, "#f59e0b", "");

  refPoints.forEach((p, i) => { svg += dot(p, "#38bdf8", "ref", i); });
  measures.forEach((m, mi) => m.points.forEach((p, i) => { svg += dot(p, "#22c55e", `m${mi}`, i); }));
  pendingMeasure.forEach((p, i) => { svg += dot(p, "#f59e0b", "pending", i); });

  overlay.innerHTML = svg;

  if (measures.length) {
    const last = measureCm(measures[measures.length - 1].points);
    resultEl.textContent = last != null ? `📏 ${fmt(last)}` : "";
    measureList.innerHTML = measures.map((m, i) => {
      const cm = measureCm(m.points);
      return `<li>Medição ${i + 1}: <strong>${cm != null ? fmt(cm) : "—"}</strong></li>`;
    }).join("");
  } else {
    resultEl.textContent = "";
    measureList.innerHTML = "";
  }
  updateStep();
}

function loadPhoto(src) {
  const img = new Image();
  img.onload = () => {
    naturalW = img.naturalWidth; naturalH = img.naturalHeight;
    photo.src = src; photo.hidden = false;
    video.hidden = true; $("emptyState").hidden = true;
    refPoints = []; measures = []; pendingMeasure = [];
    render();
  };
  img.src = src;
}

async function openCamera() {
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: { ideal: "environment" }, width: { ideal: 1920 }, height: { ideal: 1080 } },
      audio: false,
    });
    video.srcObject = stream;
    video.hidden = false; photo.hidden = true; overlay.hidden = true;
    $("emptyState").hidden = true;
    await video.play();
    $("btnCapture").disabled = false;
    setStep("<strong>Passo 1:</strong> enquadre a referência ao lado do objeto, bem de frente, e toque em <strong>Capturar foto</strong>.");
  } catch (err) {
    setStep("⚠️ Não consegui abrir a câmera (permissão negada ou página sem HTTPS). Use o botão <strong>Usar foto</strong> para tirar/escolher uma foto da galeria.");
  }
}

function capture() {
  if (!video.videoWidth) return;
  const canvas = document.createElement("canvas");
  canvas.width = video.videoWidth; canvas.height = video.videoHeight;
  canvas.getContext("2d").drawImage(video, 0, 0);
  if (stream) { stream.getTracks().forEach((t) => t.stop()); stream = null; }
  $("btnCapture").disabled = true;
  loadPhoto(canvas.toDataURL("image/jpeg", 0.92));
}

function stagePoint(evt) {
  const r = stage.getBoundingClientRect();
  return {
    x: Math.min(1, Math.max(0, (evt.clientX - r.left) / r.width)),
    y: Math.min(1, Math.max(0, (evt.clientY - r.top) / r.height)),
  };
}

let dragging = null;
overlay.addEventListener("pointerdown", (evt) => {
  const g = evt.target.closest(".point");
  if (g) {
    dragging = { kind: g.dataset.kind, idx: Number(g.dataset.idx) };
    overlay.setPointerCapture(evt.pointerId);
    evt.preventDefault();
  }
});
overlay.addEventListener("pointermove", (evt) => {
  if (!dragging) return;
  const p = stagePoint(evt);
  if (dragging.kind === "ref") refPoints[dragging.idx] = p;
  else if (dragging.kind === "pending") pendingMeasure[dragging.idx] = p;
  else measures[Number(dragging.kind.slice(1))].points[dragging.idx] = p;
  render();
});
overlay.addEventListener("pointerup", () => { dragging = null; });

stage.addEventListener("click", (evt) => {
  if (!naturalW || photo.hidden) return;
  if (evt.target.closest(".point")) return;
  const p = stagePoint(evt);
  if (refPoints.length < refNeeded()) {
    refPoints.push(p);
  } else {
    pendingMeasure.push(p);
    if (pendingMeasure.length === 2) {
      measures.push({ points: pendingMeasure });
      pendingMeasure = [];
    }
  }
  render();
});

$("btnCamera").addEventListener("click", openCamera);
$("btnCapture").addEventListener("click", capture);
$("fileInput").addEventListener("change", (e) => {
  const file = e.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => loadPhoto(reader.result);
  reader.readAsDataURL(file);
  e.target.value = "";
});
$("referenceSelect").addEventListener("change", (e) => {
  $("customField").hidden = e.target.value !== "custom";
  render();
});
$("customW").addEventListener("input", render);
$("customH").addEventListener("input", render);
$("surfaceSelect").addEventListener("change", () => {
  refPoints = []; measures = []; pendingMeasure = [];
  render();
});
$("btnUndo").addEventListener("click", () => {
  if (pendingMeasure.length) pendingMeasure.pop();
  else if (measures.length) measures.pop();
  else if (refPoints.length) refPoints.pop();
  render();
});
$("btnClear").addEventListener("click", () => {
  refPoints = []; measures = []; pendingMeasure = [];
  render();
});
$("btnDownload").addEventListener("click", () => {
  const canvas = document.createElement("canvas");
  canvas.width = naturalW; canvas.height = naturalH;
  const ctx = canvas.getContext("2d");
  ctx.drawImage(photo, 0, 0);
  const draw = (pts, color, label) => {
    if (pts.length < 2) return;
    const [a, b] = pts.map((p) => [p.x * naturalW, p.y * naturalH]);
    ctx.strokeStyle = color; ctx.lineWidth = Math.max(4, naturalW / 300);
    ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke();
    [a, b].forEach(([x, y]) => {
      ctx.fillStyle = color;
      ctx.beginPath(); ctx.arc(x, y, Math.max(8, naturalW / 160), 0, Math.PI * 2); ctx.fill();
    });
    if (label) {
      const font = Math.max(28, naturalW / 28);
      ctx.font = `bold ${font}px sans-serif`;
      const w = ctx.measureText(label).width + 24;
      const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2;
      ctx.fillStyle = "rgba(0,0,0,.72)";
      ctx.beginPath(); ctx.roundRect(mx - w / 2, my - font - 18, w, font + 16, 10); ctx.fill();
      ctx.fillStyle = "#fff"; ctx.textAlign = "center";
      ctx.fillText(label, mx, my - 16);
    }
  };
  if (isPlane() && refPoints.length >= 2) {
    ctx.strokeStyle = "#38bdf8"; ctx.lineWidth = Math.max(4, naturalW / 300);
    ctx.beginPath();
    refPoints.forEach((p, i) => {
      const x = p.x * naturalW, y = p.y * naturalH;
      i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
    });
    ctx.closePath(); ctx.stroke();
  } else {
    draw(refPoints, "#38bdf8", "referência");
  }
  measures.forEach((m) => {
    const cm = measureCm(m.points);
    draw(m.points, "#22c55e", cm != null ? fmt(cm) : "");
  });
  const a = document.createElement("a");
  a.download = "medicao.jpg";
  a.href = canvas.toDataURL("image/jpeg", 0.92);
  a.click();
});
window.addEventListener("resize", render);
render();
