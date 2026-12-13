// Régua em realidade aumentada (WebXR + hit-test).
// O celular detecta superfícies reais; cada ponto marcado tem posição 3D
// em metros, então altura, largura, comprimento e profundidade são a
// distância real entre dois pontos — sem objeto de referência.

const $ = (id) => document.getElementById(id);
const btnAR = $("btnAR"), arHint = $("arHint"), overlay = $("arOverlay");
const arStatus = $("arStatus"), arLive = $("arLive"), arList = $("arList");

function fmtM(m) {
  const cm = m * 100;
  return m >= 1
    ? `${m.toFixed(2).replace(".", ",")} m (${cm.toFixed(0)} cm)`
    : `${cm.toFixed(1).replace(".", ",")} cm`;
}

async function checkSupport() {
  if (!navigator.xr) {
    btnAR.textContent = "RA não disponível neste navegador";
    arHint.textContent = "Use o Chrome no Android para a régua em RA. Neste aparelho, use o modo por foto abaixo.";
    return;
  }
  try {
    const ok = await navigator.xr.isSessionSupported("immersive-ar");
    if (ok) {
      btnAR.disabled = false;
      btnAR.textContent = "📏 Abrir régua em RA";
      arHint.textContent = "Funciona melhor com boa luz. Mova o celular devagar para ele reconhecer o chão e as paredes.";
    } else {
      btnAR.textContent = "RA não suportada neste aparelho";
      arHint.textContent = "Este aparelho/navegador não oferece realidade aumentada na web. Use o modo por foto abaixo.";
    }
  } catch {
    btnAR.textContent = "RA não disponível";
    arHint.textContent = "Não consegui verificar o suporte à RA. Use o modo por foto abaixo.";
  }
}
checkSupport();

let THREE = null;
let renderer, scene, camera, reticle, hitTestSource = null, refSpace = null;
let points = [];        // THREE.Vector3 marcados
let kinds = [];         // tipo de cada medição concluída
let group = null;       // esferas, linhas e marcas da régua

function rebuild() {
  if (!group) return;
  group.clear();
  const sphereGeo = new THREE.SphereGeometry(0.012, 20, 16);
  const tickGeo = new THREE.SphereGeometry(0.0045, 10, 8);
  const green = new THREE.MeshBasicMaterial({ color: 0x22c55e });
  const white = new THREE.MeshBasicMaterial({ color: 0xffffff });

  points.forEach((p) => {
    const s = new THREE.Mesh(sphereGeo, green);
    s.position.copy(p);
    group.add(s);
  });

  for (let i = 0; i + 1 < points.length; i += 2) {
    const a = points[i], b = points[i + 1];
    const geo = new THREE.BufferGeometry().setFromPoints([a, b]);
    group.add(new THREE.Line(geo, new THREE.LineBasicMaterial({ color: 0x22c55e })));
    // Marcas da régua a cada 10 cm ao longo da linha.
    const len = a.distanceTo(b);
    for (let d = 0.1; d < len; d += 0.1) {
      const t = new THREE.Mesh(tickGeo, white);
      t.position.lerpVectors(a, b, d / len);
      group.add(t);
    }
  }
  renderList();
}

function renderList() {
  const items = [];
  for (let i = 0; i + 1 < points.length; i += 2) {
    const d = points[i].distanceTo(points[i + 1]);
    items.push(`<li>${kinds[i / 2] || "Distância"}: <strong>${fmtM(d)}</strong></li>`);
  }
  arList.innerHTML = items.join("");
  arStatus.textContent = points.length % 2 === 1
    ? "Primeiro ponto marcado. Mire no ponto final e marque de novo."
    : "Mire o círculo no ponto inicial e marque. Depois mire no ponto final.";
}

function currentReticlePoint() {
  return reticle && reticle.visible ? reticle.position.clone() : null;
}

function markPoint() {
  const p = currentReticlePoint();
  if (!p) {
    arStatus.textContent = "Ainda não detectei superfície aí. Mova o celular devagar, com boa luz, mirando o chão ou a parede.";
    return;
  }
  points.push(p);
  if (points.length % 2 === 0) kinds.push($("arKind").value);
  rebuild();
}

// Pré-carrega o three.js assim que a página abre. Se o download acontecesse
// só no clique, o Chrome poderia descartar o gesto do usuário antes do
// requestSession e a RA falharia ao abrir.
const threePromise = import("https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js")
  .then((m) => { THREE = m; return m; })
  .catch(() => null);

async function startAR() {
  btnAR.disabled = true;
  btnAR.textContent = "Abrindo câmera RA…";
  try {
    // Pede a sessão RA imediatamente, ainda dentro do gesto do clique.
    const sessionPromise = navigator.xr.requestSession("immersive-ar", {
      requiredFeatures: ["hit-test"],
      optionalFeatures: ["dom-overlay", "local-floor"],
      domOverlay: { root: overlay },
    });
    if (!THREE) await threePromise;
    if (!THREE) throw new Error("não consegui baixar a biblioteca 3D (internet?)");
    const session = await sessionPromise;

    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(window.devicePixelRatio);
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.xr.enabled = true;
    document.body.appendChild(renderer.domElement);
    renderer.domElement.className = "ar-canvas";

    scene = new THREE.Scene();
    camera = new THREE.PerspectiveCamera(70, window.innerWidth / window.innerHeight, 0.01, 30);
    group = new THREE.Group();
    scene.add(group);

    reticle = new THREE.Mesh(
      new THREE.RingGeometry(0.035, 0.045, 32).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: 0x38bdf8 })
    );
    reticle.matrixAutoUpdate = false;
    reticle.visible = false;
    scene.add(reticle);

    points = []; kinds = [];
    overlay.hidden = false;
    renderList();

    await renderer.xr.setSession(session);
    refSpace = renderer.xr.getReferenceSpace();
    const viewerSpace = await session.requestReferenceSpace("viewer");
    hitTestSource = await session.requestHitTestSource({ space: viewerSpace });

    const controller = renderer.xr.getController(0);
    controller.addEventListener("select", markPoint);
    scene.add(controller);

    session.addEventListener("end", () => {
      overlay.hidden = true;
      hitTestSource = null;
      renderer.setAnimationLoop(null);
      renderer.domElement.remove();
      btnAR.disabled = false;
      btnAR.textContent = "📏 Abrir régua em RA";
    });

    renderer.setAnimationLoop((time, frame) => {
      if (frame && hitTestSource) {
        const hits = frame.getHitTestResults(hitTestSource);
        if (hits.length) {
          const pose = hits[0].getPose(refSpace);
          reticle.visible = true;
          reticle.matrix.fromArray(pose.transform.matrix);
          reticle.position.setFromMatrixPosition(reticle.matrix);
        } else {
          reticle.visible = false;
        }
      }
      // Distância ao vivo do ponto pendente até a mira.
      if (points.length % 2 === 1 && reticle.visible) {
        arLive.textContent = `📏 ${fmtM(points[points.length - 1].distanceTo(reticle.position))}`;
      } else {
        arLive.textContent = "";
      }
      renderer.render(scene, camera);
    });
  } catch (err) {
    overlay.hidden = true;
    btnAR.disabled = false;
    btnAR.textContent = "📏 Abrir régua em RA";
    const detail = err ? (err.name ? err.name + ": " : "") + (err.message || err) : "erro desconhecido";
    arHint.textContent = "Não consegui abrir a RA (" + detail + "). Se aparecer pedido de permissão da câmera, aceite. Se persistir, atualize o app \"Google Play Services for AR\" na Play Store e tente de novo.";
  }
}

btnAR.addEventListener("click", startAR);
$("arMark").addEventListener("click", markPoint);
$("arUndo").addEventListener("click", () => {
  if (!points.length) return;
  if (points.length % 2 === 0) kinds.pop();
  points.pop();
  rebuild();
});
$("arClear").addEventListener("click", () => { points = []; kinds = []; rebuild(); });
$("arExit").addEventListener("click", () => {
  const session = renderer && renderer.xr.getSession();
  if (session) session.end();
});
