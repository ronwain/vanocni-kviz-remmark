const { supabaseUrl, supabaseKey } = window.QUIZ_CONFIG;
const db = window.supabase.createClient(supabaseUrl, supabaseKey);
const params = new URLSearchParams(location.search);
const heading = document.querySelector('#heading');
const description = document.querySelector('#description');
const welcomeImage = document.querySelector('#welcome-image');
const playerIntro = document.querySelector('#player-intro');
const game = document.querySelector('#game');
const scoreValue = document.querySelector('#score-value');
const tokenFromUrl = params.get('player');
const openedPersonalLink = Boolean(tokenFromUrl) && params.get('entry') !== 'pin';
let storageUnavailable = false;
function readStorage(key) { try { return localStorage.getItem(key); } catch { storageUnavailable = true; return null; } }
function writeStorage(key, value) { try { localStorage.setItem(key, value); if (localStorage.getItem(key) !== value) storageUnavailable = true; } catch { storageUnavailable = true; } }
const storedPlayerToken = readStorage('vanocni-player-token');
const playerToken = tokenFromUrl || storedPlayerToken;
const station = params.get('station');
let deviceId = readStorage('vanocni-device-id');
if (!deviceId) deviceId = crypto.randomUUID();
writeStorage('vanocni-device-id', deviceId);
function escapeHtml(value) { const el = document.createElement('div'); el.textContent = value ?? ''; return el.innerHTML; }
async function rpc(name, args) { const { data, error } = await db.rpc(name, args); if (error) throw error; return data; }
function setScore(points) { scoreValue.textContent = Number(points || 0); }async function loadScore() { const score = await rpc('get_player_score', { p_qr_token: playerToken }); setScore(score[0]?.total_points); }
async function loadProgress() { const progress = await rpc('get_player_progress', { p_qr_token: playerToken }); return progress[0]; }
function isGameComplete(progress) {
  return progress?.remaining_stations != null && Number(progress.remaining_stations) === 0 && Number(progress.completed_stations) > 0;
}
function progressStats(progress) {
  return `<section class="stats" aria-label="Tvůj postup ve hře"><article><strong>${Number(progress.completed_stations)}</strong><span>splněná stanoviště</span></article><article><strong>${Number(progress.total_points)}</strong><span>bodů</span></article><article><strong>${Number(progress.remaining_stations)}</strong><span>zbývající stanoviště</span></article></section>`;
}
function showGameComplete(progress) {
  setScore(progress.total_points);
  heading.textContent = 'Máš hotovo!';
  description.textContent = 'Všechna stanoviště máš objevená a na všechny otázky je odpovězeno.';
  const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const celebration = reducedMotion
    ? '<span aria-hidden="true" style="display:block;font-size:5rem;margin:1rem 0">🎁</span>'
    : '<img src="celebration.gif" alt="" width="360" height="240" style="display:block;width:min(100%,360px);height:auto;margin:0 auto 1rem;border-radius:1rem">';
  game.innerHTML = `<section aria-labelledby="game-complete-title" style="text-align:center">${celebration}<h2 id="game-complete-title" style="margin:.5rem 0;color:var(--evergreen)">Vánoční pátrání je u konce. Gratulujeme!</h2><p style="line-height:1.6">Tvé odpovědi jsou uložené. Děkujeme za hru a přejeme krásné Vánoce!</p></section>${progressStats(progress)}`;
}
async function getCompletedProgress() {
  try {
    const progress = await loadProgress();
    if (isGameComplete(progress)) return progress;
  } catch {
    // Odpověď už je uložená. Při výpadku přehledu ponecháme potvrzení stanoviště.
  }
  return null;
}
async function activatePlayer() { const player = await rpc('activate_player', { p_qr_token: playerToken, p_device_id: deviceId }); if (tokenFromUrl) writeStorage('vanocni-player-token', tokenFromUrl); return player; }
async function showWelcomeImage(nickname) {
  const controller = new AbortController();
  const loadTimeout = setTimeout(() => controller.abort(), 4500);
  try {
    const { data: intro, error } = await db.rpc('get_player_welcome_intro', {
      p_qr_token: playerToken,
      p_device_id: deviceId,
    }).abortSignal(controller.signal);
    if (error || !intro?.image || !['image/gif', 'image/jpeg'].includes(intro.media_type)) return;
    const image = openedPersonalLink ? playerIntro.querySelector('img') : welcomeImage;
    image.src = `data:${intro.media_type};base64,${intro.image}`;
    await image.decode();
    if (!openedPersonalLink) {
      image.hidden = false;
      return;
    }

    playerIntro.querySelector('h2').textContent = intro.character_name || nickname;
    playerIntro.addEventListener('close', () => image.removeAttribute('src'), { once: true });
    playerIntro.showModal();
    setTimeout(() => playerIntro.close(), 6000);
  } catch {
    // Pokud uvítací obrázek není dostupný, hra pokračuje i bez něj.
  } finally {
    clearTimeout(loadTimeout);
  }
}
function showPlayerLogin(message = '') {
  scoreValue.closest('.score-counter').hidden = true;
  heading.textContent = 'Zadej hráčský kód';
  description.textContent = station
    ? 'Stanoviště máš načtené. Přihlas se svým osobním hráčským kódem a otevřou se ti otázky.'
    : 'Zadej čtyřmístný kód nebo vlož osobní odkaz od organizátora.';
  game.innerHTML = `
    <form id="player-login">
      <label>Hráčský kód nebo osobní odkaz
        <input name="player-code" type="text" required autocomplete="off" autocapitalize="none" spellcheck="false" aria-describedby="player-login-message">
      </label>
      <div id="player-nickname-field" hidden>
        <label>Přezdívka k číselnému kódu
          <input name="player-nickname" type="text" autocomplete="off" autocapitalize="none" spellcheck="false">
        </label>
      </div>
      <p id="player-login-message" class="error" role="status" style="margin:0">${escapeHtml(message)}</p>
      <button type="submit" class="primary">Přihlásit se</button>
      <button type="button" data-scan-mode="player">Načíst osobní QR</button>
    </form>`;
  const form = game.querySelector('#player-login');
  const input = form.elements.namedItem('player-code');
  const status = form.querySelector('#player-login-message');
  const nicknameField = form.querySelector('#player-nickname-field');
  const nickname = form.elements.namedItem('player-nickname');
  const submit = form.querySelector('button[type="submit"]');
  const isPin = value => /^[0-9]{4}$/.test(value);
  const showNickname = () => {
    nicknameField.hidden = !isPin(input.value.trim());
    nickname.required = !nicknameField.hidden;
  };
  input.addEventListener('input', showNickname);
  showNickname();
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (submit.disabled) return;
    const code = input.value.trim();
    if (isPin(code)) {
      showNickname();
      const playerNickname = nickname.value.trim();
      if (!playerNickname) {
        status.textContent = 'K číselnému kódu zadej svoji přezdívku.';
        nickname.focus();
        return;
      }
      submit.disabled = true;
      status.textContent = '';
      try {
        const [result] = await rpc('redeem_player_code', {
          p_nickname: playerNickname,
          p_code: code,
          p_device_id: deviceId,
        });
        if (result?.qr_token) {
          const target = new URL(parseQuizQr(result.qr_token, 'player'));
          target.searchParams.set('entry', 'pin');
          location.replace(target.href);
        } else {
          status.textContent = result?.message || 'Přihlášení se nepodařilo.';
        }
      } catch (error) {
        status.textContent = error.message || 'Přihlášení se nepodařilo. Zkus to znovu.';
      } finally {
        submit.disabled = false;
      }
      return;
    }

    let target;
    try {
      target = parseQuizQr(code, 'player');
    } catch {
      status.textContent = 'Zadej čtyřmístný hráčský kód nebo vlož celý osobní odkaz ke kvízu.';
      input.focus();
      return;
    }
    location.replace(target);
  });
}
async function boot() {
  if (storageUnavailable) { scoreValue.closest('.score-counter').hidden = true; heading.textContent = 'Otevři hru v běžném prohlížeči'; description.textContent = 'Tento prohlížeč nedovoluje uložit přihlášení. Otevři osobní QR odkaz v běžném Safari nebo Chromu a povol ukládání dat webu.'; return; }
  if (!playerToken) { showPlayerLogin(); return; }
  let player;
  try {
    player = await activatePlayer();
  } catch (error) {
    showPlayerLogin(error.message || 'Přihlášení se nepodařilo. Zkus zadat svůj hráčský kód znovu.');
    return;
  }
  if (openedPersonalLink) await showWelcomeImage(player[0].nickname);
  else if (!station || tokenFromUrl) void showWelcomeImage(player[0].nickname);
  await loadScore();
  description.textContent = `Hraje ${player[0].nickname}.`;
  const progress = await loadProgress();
  if (isGameComplete(progress)) { showGameComplete(progress); return; }
  if (!station) {
    heading.textContent = `Vítej, ${player[0].nickname}!`;
    description.textContent = 'Úspěšně jste zapsáni do hry.';
    game.innerHTML = `${progressStats(progress)}<p class="notice">Hledej QR kód s otázkami. Načti ho tlačítkem přímo tady ve hře.</p><button type="button" class="primary" data-scan-mode="station">Načíst QR stanoviště</button>`;
    return;
  }
  const stationTitles = new Map([
    ['stanoviste-1', 'Stanoviště koled aneb nesem vám otázky'],
    ['stanoviste-2', 'Stanoviště Ježíška a tradic aneb Ježíšku, panáčku, dej nám otázečku'],
    ['stanoviste-3', 'Stanoviště stromů aneb Půjdem spolu mezi smrčky, máme pro vás otázečky'],
    ['stanoviste-4', 'Stanoviště sněhu aneb Narodil se Kristus Pán, pět otázek sněží k vám'],
  ]);
  try {
    const questions = await rpc('get_station_questions', { p_qr_token: playerToken, p_station_slug: station });
    if (!questions.length && station === 'stanoviste-4') {
      showNumericGuess();
      return;
    }
    heading.textContent = stationTitles.get(station) ?? 'Stanoviště';
    if (!questions.length) {
      game.innerHTML = '<p class="notice">Otázky pro toto stanoviště ještě nejsou vložené.</p>';
      return;
    }
    document.body.classList.add('quiz-station');
    showQuestion(questions, 0);
  } catch (error) {
    game.innerHTML = `<p class="error">${escapeHtml(error.message)}</p>`;
  }
}
function showNumericGuess() {
  heading.textContent = 'Finále – číselný tip'; description.textContent = 'Tipni si a získej až tři body.';
  game.innerHTML = '<p class="question">Kolik minut má film Sám doma?</p><p class="muted">Zapiš celé číslo od 1 do 500. Přesný tip má 3 body, rozdíl do 2 minut 2 body a do 5 minut 1 bod.</p><form id="numeric-guess"><label>Tvůj tip v minutách<input name="guess" type="number" min="1" max="500" required inputmode="numeric"></label><button class="primary">Potvrdit tip</button></form>';
  game.querySelector('#numeric-guess').addEventListener('submit', async (event) => { event.preventDefault(); const form = event.currentTarget; const guess = Number(new FormData(form).get('guess')); form.querySelector('button').disabled = true; try { const result = await rpc('submit_numeric_guess', { p_qr_token: playerToken, p_guess: guess }); const outcome = result[0]; setScore(outcome.total_points); const progress = await getCompletedProgress(); if (progress) { showGameComplete(progress); return; } game.innerHTML = `<p class="success">Tip je uložený.</p><p>Za finále získáváš ${outcome.points_awarded} ${outcome.points_awarded === 1 ? 'bod' : outcome.points_awarded < 5 ? 'body' : 'bodů'}.</p><p>Celkem máte ${outcome.total_points} bodů.</p><div class="station-complete"><strong>Stanoviště 4 je dokončeno.</strong><span>Tip je uložený. Pokud ti ještě něco zbývá, pokračuj na další stanoviště.</span></div><button class="primary">Zpět na úvod</button><button type="button" data-scan-mode="station">Načíst další stanoviště</button>`; game.querySelector('button').addEventListener('click', () => { location.href = location.pathname; }); } catch (error) { game.innerHTML = `<p class="error">${escapeHtml(error.message)}</p>`; } });
}
function showQuestion(questions, index) {
  const q = questions[index]; const image = q.image_url ? `<img class="question-image" src="${escapeHtml(q.image_url)}" alt="Ilustrační obrázek k otázce">` : '';
  game.innerHTML = `<p class="muted">Otázka ${index + 1} z ${questions.length}</p>${image}<p class="question">${escapeHtml(q.question_text)}</p><div class="options">${q.answer_options.map((answer, answerIndex) => `<button data-answer="${answerIndex + 1}">${escapeHtml(answer)}</button>`).join('')}</div>`;
  game.querySelectorAll('[data-answer]').forEach(button => button.addEventListener('click', async () => {
    game.querySelectorAll('button').forEach(item => item.disabled = true);
    try {
      const [outcome] = await rpc('submit_answer', {
        p_qr_token: playerToken,
        p_question_id: q.id,
        p_selected_option: Number(button.dataset.answer),
      });
      const good = outcome.is_correct;
      const finished = index + 1 === questions.length;
      const completedProgress = finished ? await getCompletedProgress() : null;
      setScore(outcome.total_points);
      if (good && completedProgress) {
        showGameComplete(completedProgress);
        return;
      }

      const correctAnswer = !good && outcome.correct_answer
        ? `<p>Správná odpověď je <strong>${escapeHtml(outcome.correct_answer)}</strong></p>`
        : '';
      const stationName = station.replace('stanoviste-', 'Stanoviště ');
      const stationComplete = finished && !completedProgress;
      const nextLabel = completedProgress ? 'Zobrazit výsledek' : finished ? 'Zpět na úvod' : 'Další otázka';
      game.innerHTML = `
        <p class="${good ? 'success' : 'error'}">${good ? 'Správně!' : 'Tentokrát ne.'}</p>
        ${correctAnswer}
        <p>Celkem máte ${outcome.total_points} bodů.</p>
        ${stationComplete ? `<div class="station-complete"><strong>${escapeHtml(stationName)} je dokončeno.</strong><span>Můžeš pátrat po dalším stanovišti.</span></div>` : ''}
        <button class="primary">${nextLabel}</button>
        ${stationComplete ? '<button type="button" data-scan-mode="station">Načíst další stanoviště</button>' : ''}
      `;
      game.querySelector('button').addEventListener('click', () => {
        if (completedProgress) showGameComplete(completedProgress);
        else if (finished) location.href = location.pathname;
        else showQuestion(questions, index + 1);
      });
    } catch (error) {
      game.innerHTML = `<p class="error">${escapeHtml(error.message)}</p>`;
    }
  }));
}
function parseQuizQr(value, mode) {
  const base = new URL('.', location.href);
  const target = new URL('index.html', base);
  const playerCode = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const url = mode === 'player' && playerCode.test(value)
    ? new URL(`?player=${value}`, target)
    : new URL(value);
  if (url.origin !== base.origin || ![base.pathname, `${base.pathname}index.html`].includes(url.pathname) || url.username || url.password) throw new Error('Tento QR kód nepatří k tomuto kvízu.');
  if (mode === 'player') {
    const token = url.searchParams.get('player');
    if (!playerCode.test(token || '')) throw new Error('Načti svůj osobní QR kód hráče, ne kód stanoviště.');
    target.searchParams.set('player', token);
    if (station) target.searchParams.set('station', station);
  } else {
    const slug = url.searchParams.get('station');
    if (!/^stanoviste-[1-9]\d*$/.test(slug || '') || url.searchParams.has('player')) throw new Error('Načti společný QR kód stanoviště, ne osobní QR hráče.');
    target.searchParams.set('station', slug);
  }
  return target.href;
}
let qrLibrary;
let closeCurrentScanner;
function loadQrLibrary() {
  if (!qrLibrary) qrLibrary = import('https://cdn.jsdelivr.net/npm/qr-scanner@1.4.2/qr-scanner.min.js').then(module => module.default).catch(error => { qrLibrary = null; throw error; });
  return qrLibrary;
}
function cameraScanRegion(video) {
  const width = video.videoWidth || 1280;
  const height = video.videoHeight || 720;
  const scale = Math.min(1, 1024 / Math.max(width, height));
  return { x: 0, y: 0, width, height, downScaledWidth: Math.round(width * scale), downScaledHeight: Math.round(height * scale) };
}
async function openQrScanner(mode) {
  if (closeCurrentScanner) return;
  const dialog = document.createElement('dialog');
  dialog.setAttribute('aria-labelledby', 'qr-title');
  dialog.style.cssText = 'width:min(94vw,32rem);max-height:90vh;overflow:auto;border:1px solid var(--line);border-radius:1rem;padding:1.25rem;color:var(--ink);background:white;';
  dialog.innerHTML = `<h2 id="qr-title">${mode === 'player' ? 'Načíst osobní QR' : 'Načíst QR stanoviště'}</h2><p>Namiř zadní kameru na celý QR kód a chvíli drž telefon v klidu. Obraz zůstává ve tvém prohlížeči.</p><div style="position:relative"><video playsinline webkit-playsinline muted autoplay style="display:none;width:100%;max-height:45vh;border-radius:.75rem;object-fit:contain;background:#002c3d" aria-label="Náhled kamery"></video></div><p role="status" id="qr-status">Spusť kameru nebo vyber uložený obrázek QR kódu.</p><div style="display:grid;gap:.75rem"><button type="button" class="primary" id="qr-camera">Spustit kameru</button><label id="qr-camera-choice" hidden>Vybrat kameru<select id="qr-camera-select" style="width:100%;padding:.8rem;border:1px solid var(--line);border-radius:.65rem;font:inherit"></select></label><label>Vybrat obrázek QR kódu z galerie nebo souborů<input type="file" accept="image/*" id="qr-image"></label><button type="button" id="qr-close">Zavřít</button></div>`;
  document.body.append(dialog);
  const video = dialog.querySelector('video');
  const status = dialog.querySelector('#qr-status');
  const cameraButton = dialog.querySelector('#qr-camera');
  const imageInput = dialog.querySelector('#qr-image');
  const cameraChoice = dialog.querySelector('#qr-camera-choice');
  const cameraSelect = dialog.querySelector('#qr-camera-select');
  let scanner;
  let closed = false;
  let navigating = false;
  let imageBusy = false;
  let frameTimer;
  let frameWorker;
  let frameRun = 0;
  let lastRecognizedAt = 0;
  let cameraStartedAt = 0;
  const stopFrameReader = () => {
    frameRun++;
    clearTimeout(frameTimer);
    frameWorker?.terminate();
    frameWorker = null;
  };
  const close = () => {
    if (closed) return;
    closed = true;
    stopFrameReader();
    scanner?.destroy();
    dialog.close();
    dialog.remove();
    closeCurrentScanner = null;
  };
  closeCurrentScanner = close;
  const accept = result => {
    if (closed || navigating || imageBusy) return;
    lastRecognizedAt = Date.now();
    try {
      const target = parseQuizQr(typeof result === 'string' ? result : result.data, mode);
      navigating = true;
      close();
      location.assign(target);
    } catch (error) { status.textContent = error.message; }
  };
  // Read complete frames on a timer as well: some mobile browsers stop firing
  // video-frame callbacks even while the camera preview continues to play.
  const startFrameReader = async QrScanner => {
    stopFrameReader();
    const run = frameRun;
    try {
      const module = await import('https://cdn.jsdelivr.net/npm/qr-scanner@1.4.2/qr-scanner-worker.min.js');
      const worker = module.createWorker();
      if (closed || run !== frameRun) { worker.terminate(); return; }
      frameWorker = worker;
      const readFrame = async () => {
        if (closed || run !== frameRun || imageBusy || navigating) return;
        if (!document.hidden && video.readyState >= 2 && video.videoWidth > 0 && !video.paused) {
          try {
            const result = await QrScanner.scanImage(video, { qrEngine: worker, scanRegion: cameraScanRegion(video), returnDetailedScanResult: true });
            if (!closed && run === frameRun) accept(result);
          } catch (error) {
            if (!closed && run === frameRun && Date.now() - Math.max(cameraStartedAt, lastRecognizedAt) > 8000) {
              status.textContent = error === QrScanner.NO_QR_CODE_FOUND
                ? 'QR zatím není přečtený. Oddal telefon, nech zaostřit a ukaž celý kód. Můžeš také vybrat jinou kameru nebo fotografii.'
                : 'Čtení obrazu se nedaří. Zkus spustit kameru znovu, nebo vyfoť QR kód tlačítkem níže.';
            }
          }
        }
        if (!closed && run === frameRun) frameTimer = setTimeout(readFrame, 650);
      };
      readFrame();
    } catch (error) {
      console.warn('Záložní čtení QR není dostupné:', error);
      if (!closed && run === frameRun) status.textContent = 'Pokud QR kód nereaguje, vyber jinou kameru nebo použij fotografii kódu níže.';
    }
  };
  const focusCamera = async () => {
    const track = video.srcObject?.getVideoTracks()[0];
    try {
      if (track?.getCapabilities?.().focusMode?.includes('continuous')) await track.applyConstraints({ advanced: [{ focusMode: 'continuous' }] });
    } catch { /* Continuous focus is optional on older cameras. */ }
  };
  const cameraReady = async QrScanner => {
    cameraStartedAt = Date.now();
    lastRecognizedAt = 0;
    status.textContent = 'Čtu celý záběr. Ukaž celý QR kód a drž telefon chvíli v klidu.';
    cameraButton.textContent = 'Spustit kameru znovu';
    cameraButton.disabled = false;
    await focusCamera();
    if (!closed) startFrameReader(QrScanner);
    try {
      const cameras = await QrScanner.listCameras(false);
      if (closed) return;
      const selectedId = video.srcObject?.getVideoTracks()[0]?.getSettings?.().deviceId;
      cameraSelect.replaceChildren(...cameras.map((camera, index) => {
        const option = document.createElement('option');
        option.value = camera.id;
        option.textContent = camera.label || `Kamera ${index + 1}`;
        option.selected = camera.id === selectedId;
        return option;
      }));
      cameraChoice.hidden = cameras.length < 2;
    } catch { cameraChoice.hidden = true; }
  };
  dialog.addEventListener('cancel', event => { event.preventDefault(); close(); });
  dialog.querySelector('#qr-close').addEventListener('click', close);
  dialog.showModal();
  cameraButton.addEventListener('click', async () => {
    cameraButton.disabled = true;
    status.textContent = 'Připravuji kameru…';
    try {
      const QrScanner = await loadQrLibrary();
      if (closed) return;
      stopFrameReader();
      if (scanner) await scanner.pause(true);
      else scanner = new QrScanner(video, accept, { preferredCamera: cameraSelect.value || 'environment', maxScansPerSecond: 3, calculateScanRegion: cameraScanRegion, highlightScanRegion: true, highlightCodeOutline: true, returnDetailedScanResult: true });
      scanner.setInversionMode('both');
      video.style.display = 'block';
      await scanner.start();
      if (closed) { scanner.destroy(); return; }
      await cameraReady(QrScanner);
    } catch {
      if (closed) return;
      stopFrameReader();
      scanner?.stop();
      video.style.display = 'none';
      status.textContent = 'Kameru se nepodařilo spustit. Povol k ní přístup, nebo použij fotografii QR kódu níže.';
      cameraButton.disabled = false;
      cameraButton.textContent = 'Zkusit kameru znovu';
    }
  });
  cameraSelect.addEventListener('change', async () => {
    if (!scanner || closed) return;
    cameraSelect.disabled = true;
    stopFrameReader();
    try {
      status.textContent = 'Přepínám kameru…';
      await scanner.setCamera(cameraSelect.value);
      if (!closed) await cameraReady(await loadQrLibrary());
    } catch {
      if (!closed) status.textContent = 'Tuto kameru se nepodařilo zapnout. Vyber jinou nebo použij fotografii QR.';
    } finally { cameraSelect.disabled = false; }
  });
  imageInput.addEventListener('change', async () => {
    const file = imageInput.files?.[0];
    if (!file || imageBusy) return;
    imageBusy = true;
    stopFrameReader();
    scanner?.stop();
    cameraButton.disabled = true;
    cameraButton.textContent = 'Spustit kameru';
    imageInput.disabled = true;
    status.textContent = 'Čtu QR kód z fotografie…';
    try {
      const QrScanner = await loadQrLibrary();
      if (closed) return;
      const result = await QrScanner.scanImage(file, { returnDetailedScanResult: true });
      imageBusy = false;
      accept(result);
    } catch { if (!closed) status.textContent = 'QR kód se nepodařilo přečíst. Vyber ostřejší fotografii s celým QR kódem.'; }
    finally { imageBusy = false; imageInput.disabled = false; imageInput.value = ''; cameraButton.disabled = false; }
  });
}
game.addEventListener('click', event => {
  const button = event.target.closest('[data-scan-mode]');
  if (button && game.contains(button)) openQrScanner(button.dataset.scanMode);
});
window.addEventListener('pagehide', () => closeCurrentScanner?.());
boot().catch(() => { heading.textContent = 'Hru se nepodařilo načíst'; description.textContent = 'Zkontroluj připojení a obnov stránku. Přihlášení i uložené odpovědi zůstanou zachované.'; });
