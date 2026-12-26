// Reconocimiento facial. La imagen no sale de tu dispositivo.
const Face = (() => {
  const MODELS = 'https://cdn.jsdelivr.net/npm/@vladmandic/face-api@1.7.15/model/';
  let ready, stream, run = 0;
  const load = () => ready ||= Promise.all([
    faceapi.nets.tinyFaceDetector.loadFromUri(MODELS),
    faceapi.nets.faceLandmark68Net.loadFromUri(MODELS),
    faceapi.nets.faceRecognitionNet.loadFromUri(MODELS)
  ]).catch(e => { ready = null; throw e; });
  const $ = id => document.getElementById(id);
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const ear = p => (dist(p[1], p[5]) + dist(p[2], p[4])) / (2 * dist(p[0], p[3])); // apertura del ojo

  // Si la librería no cargó desde un servidor, prueba con otro.
  async function library() {
    if (window.faceapi) return;
    await new Promise((ok, no) => {
      const s = document.createElement('script');
      s.src = 'https://unpkg.com/@vladmandic/face-api@1.7.15/dist/face-api.js';
      s.onload = ok; s.onerror = () => { s.remove(); no(new Error('No se cargó la librería. Revisa tu internet.')); };
      document.head.append(s);
    });
  }

  function stop() {
    run++;
    stream?.getTracks().forEach(t => t.stop());
    stream = null;
    $('scan').hidden = true;
  }

  // saved = null registra (devuelve muestras); si es [{user, d}], identifica y devuelve el usuario.
  async function scan(saved) {
    stop();
    const me = run, msg = t => $('scanMsg').textContent = t;
    $('scan').hidden = false; $('result').hidden = true; $('scanFill').style.width = '5%'; $('scanCancel').textContent = 'Cancelar'; msg('Preparando cámara…');
    try {
      await library();
      if (!navigator.mediaDevices) throw new Error('La cámara necesita una dirección https://');
      const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user' } });
      if (me !== run) { s.getTracks().forEach(t => t.stop()); return null; }
      stream = s; $('video').srcObject = s; await $('video').play();
      msg('Cargando reconocimiento… la primera vez tarda');
      await load();
      if (me !== run) return null;
      msg('Mira de frente a la cámara');
      const samples = [], end = Date.now() + 25000;
      let open = 0, closed = false, blinked = false, who = null;
      while (me === run && Date.now() < end) {
        const r = await faceapi.detectSingleFace($('video'), new faceapi.TinyFaceDetectorOptions())
          .withFaceLandmarks().withFaceDescriptor();
        if (me !== run) return null;
        if (!r) { msg('Pon tu rostro dentro del marco'); await wait(150); continue; }
        const e = (ear(r.landmarks.getLeftEye()) + ear(r.landmarks.getRightEye())) / 2;
        open = Math.max(open, e);
        if (e < open * 0.75) closed = true; else if (closed && e > open * 0.88) blinked = true;
        const match = !saved || saved.map(x => ({ user: x.user, n: faceapi.euclideanDistance(x.d, r.descriptor) }))
          .filter(x => x.n < 0.48).sort((a, b) => a.n - b.n)[0];
        if (saved && match && who && match.user !== who) { blinked = closed = false; samples.length = 0; }
        if (saved && match) who = match.user;
        if (!match) { blinked = closed = false; samples.length = 0; msg('Rostro no reconocido'); await wait(200); continue; }
        if ((!saved || e > open * 0.88) && samples.length < 3) samples.push(Array.from(r.descriptor));
        $('scanFill').style.width = (saved ? (blinked ? 90 : 50) : samples.length * 33) + '%';
        if (saved ? blinked && samples.length >= 1 : samples.length >= 3) {
          $('scanFill').style.width = '100%';
          $('result').hidden = false; $('result').className = 'orb ok';
          msg(saved ? 'Desbloqueado' : 'Rostro registrado');
          await wait(900);
          if (me !== run) return null;
          stop(); return saved ? who : samples;
        }
        msg(saved ? 'Parpadea para continuar' : `Registrando rostro ${samples.length}/3`);
        await wait(saved ? 80 : 350);
      }
      if (me === run) throw new Error('Se agotó el tiempo. Intenta con más luz.');
    } catch (e) {
      if (me === run) {
        stream?.getTracks().forEach(t => t.stop()); stream = null;
        const why = { NotAllowedError: 'La cámara está bloqueada. Permítela en el navegador (candado junto a la dirección).', NotFoundError: 'No se encontró una cámara.', NotReadableError: 'Otra aplicación está usando la cámara.' };
        msg(why[e.name] || e.message || 'No se pudo cargar el reconocimiento. Revisa tu internet.');
        $('scanCancel').textContent = 'Cerrar';
      }
    }
    return null;
  }
  return { scan, stop };
})();
