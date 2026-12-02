const { supabaseUrl, supabaseKey, adminEmail } = window.QUIZ_CONFIG;
const db = window.supabase.createClient(supabaseUrl, supabaseKey);
const root = document.querySelector('#admin');
const baseUrl = new URL('.', location.href).href;
const stations = [
  { slug: 'stanoviste-1', title: 'Koledy' },
  { slug: 'stanoviste-2', title: 'Ježíšek a tradice' },
  { slug: 'stanoviste-3', title: 'Stromy' },
  { slug: 'stanoviste-4', title: 'Sníh' },
];
function escapeHtml(value) { const el = document.createElement('div'); el.textContent = value ?? ''; return el.innerHTML; }
function escapeAttribute(value) {
  return escapeHtml(value).replaceAll('"', '&quot;');
}
function playerUrl(token) {
  const url = new URL('index.html', baseUrl);
  url.searchParams.set('player', token);
  return url.href;
}
function playerQrButton(url, nickname) {
  const filename = nickname.toLowerCase().normalize('NFD')
    .replace(/\p{M}/gu, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'hrac';
  return `<button type="button" class="download-qr" data-qr-url="${escapeHtml(url)}" data-qr-filename="vanocni-kviz-${filename}-qr.png">Stáhnout QR kód</button>`;
}
function playerQrCanvas(url, moduleSize) {
  const qr = window.qrcode(0, 'M');
  qr.addData(url);
  qr.make();

  const modules = qr.getModuleCount();
  const border = 4;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = (modules + border * 2) * moduleSize;
  const context = canvas.getContext('2d');
  context.fillStyle = '#fff';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.fillStyle = '#000';
  for (let row = 0; row < modules; row += 1) {
    for (let column = 0; column < modules; column += 1) {
      if (qr.isDark(row, column)) {
        context.fillRect((column + border) * moduleSize, (row + border) * moduleSize, moduleSize, moduleSize);
      }
    }
  }

  return canvas;
}
function downloadPlayerQr(url, filename) {
  const link = document.createElement('a');
  link.href = playerQrCanvas(url, 12).toDataURL('image/png');
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
}
async function rpc(name, args = {}) { const { data, error } = await db.rpc(name, args); if (error) throw error; return data; }
function login() { root.innerHTML = `<p class="lead">Jen pro správce kvízu. Pošleme vám přihlašovací odkaz e‑mailem.</p><form id="login"><label>E‑mail<input value="${escapeHtml(adminEmail)}" type="email" required></label><button class="primary">Poslat přihlašovací odkaz</button></form><p id="message"></p>`; document.querySelector('#login').addEventListener('submit', async event => { event.preventDefault(); const email = event.currentTarget.querySelector('input').value; const message = document.querySelector('#message'); const { error } = await db.auth.signInWithOtp({ email, options: { emailRedirectTo: new URL('admin.html', baseUrl).href } }); message.className = error ? 'error' : 'success'; message.textContent = error ? error.message : 'Odkaz je odeslaný. Otevřete ho ve stejném prohlížeči.'; }); }
async function renderAdmin() { const { data: { session } } = await db.auth.getSession(); if (!session || session.user.email?.toLowerCase() !== adminEmail) { login(); return; }
  const stationCards = stations.map(({ slug, title }, index) => {
    const label = `${index + 1}. ${title}`;
    const stationUrl = new URL(`index.html?station=${slug}`, baseUrl).href;
    const qrFile = `qr/${slug}.svg`;
    return `<article class="station-qr">
      <h3>${label}</h3>
      <img src="${qrFile}" width="160" height="160" alt="QR kód pro stanoviště ${label}">
      <a href="${stationUrl}" target="_blank" rel="noopener" aria-label="Otevřít stanoviště ${label}">Otevřít stanoviště</a>
      <a href="${qrFile}" download="vanocni-kviz-${slug}-qr.svg" aria-label="Stáhnout QR kód pro stanoviště ${label}">Stáhnout QR kód</a>
    </article>`;
  }).join('');
  root.innerHTML = `<p><a class="button primary dashboard-link" href="tabule.html" target="_blank" rel="noopener">Tabule s výsledky</a></p><section class="notice" aria-labelledby="entry-page-title"><h2 id="entry-page-title">Vstupní stránka pro hráče</h2><p>Společný QR kód otevře uvítání a pravidla hry. Hráči se přihlásí osobním QR kódem nebo přezdívkou a čtyřmístným kódem.</p><img src="vstup-qr.png" width="180" height="180" alt="QR kód na společnou vstupní stránku hry" style="display:block;max-width:100%;height:auto;background:white;padding:.5rem"><p><a href="${baseUrl}vstup.html" target="_blank" rel="noopener">Otevřít vstupní stránku</a> · <a href="vstup-qr.png" download="vanocni-kviz-vstup-qr.png">Stáhnout QR kód pro tisk</a></p><code style="overflow-wrap:anywhere">${escapeHtml(baseUrl)}vstup.html</code></section><section class="station-section" aria-labelledby="station-title"><h2 id="station-title">Stanoviště</h2><div class="station-links">${stationCards}</div></section><div class="admin-grid"><section><h2>Přidat hráče</h2><form id="add-player"><label>Přezdívka<input name="nickname" required maxlength="40" placeholder="např. Sněhulák 7"></label><button class="primary">Vytvořit osobní adresu</button></form><p id="result"></p></section><section><h2>Hráči a jejich osobní adresy</h2><div id="players" class="player-list"><p class="muted">Načítám…</p></div></section></div>`;
  document.querySelector('#add-player').addEventListener('submit', createPlayer); await loadPlayers(); }
async function createPlayer(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const nickname = new FormData(form).get('nickname').trim();
  const result = document.querySelector('#result');
  const button = form.querySelector('button');
  button.disabled = true;
  try {
    const [player] = await rpc('admin_create_participant', { p_nickname: nickname });
    const url = playerUrl(player.qr_token);
    result.className = 'success';
    result.innerHTML = `Hotovo: <code>${escapeHtml(url)}</code><span class="player-actions">${playerQrButton(url, nickname)}</span>`;
    form.reset();
    await loadPlayers();
  } catch (error) {
    result.className = 'error';
    result.textContent = error.message;
  } finally {
    button.disabled = false;
  }
}
async function deletePlayer(id, nickname) { if (!confirm(`Opravdu chcete smazat hráče „${nickname}“ včetně jeho odpovědí?`)) return; try { await rpc('admin_delete_participant', { p_participant_id: id }); await loadPlayers(); } catch (error) { alert(error.message); } }
function playerImageForm(id, nickname, intro) {
  const hasImage = Boolean(intro);
  return `<details class="player-image">
    <summary>Uvítací obrázek<span class="muted" data-image-saved ${hasImage ? '' : 'hidden'}> · uložen</span></summary>
    <form data-player-image="${id}">
      <label>Jméno postavy
        <input type="text" name="character-name" maxlength="80" placeholder="${escapeAttribute(nickname)}"
          value="${escapeAttribute(intro?.character_name ?? '')}">
      </label>
      <label>Vybrat obrázek
        <input type="file" name="image" accept="image/gif,image/jpeg,image/png,image/webp,.gif,.jpg,.jpeg,.png,.webp" ${hasImage ? '' : 'required'}>
      </label>
      <small class="muted">GIF do 4 MB. JPG, PNG nebo WebP do 12 MB.</small>
      <div class="player-actions">
        <button type="submit">Uložit uvítání</button>
        <button type="button" class="delete" data-remove-image ${hasImage ? '' : 'hidden'}>Odebrat obrázek</button>
      </div>
      <p class="image-status" role="status"></p>
    </form>
  </details>`;
}
async function preparePlayerImage(file) {
  const isGif = file?.type === 'image/gif' || (file && !file.type && /\.gif$/i.test(file.name));
  const fileTypes = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
  if (!file || (file.type && !fileTypes.includes(file.type))) {
    throw new Error('Vyberte obrázek GIF, JPG, PNG nebo WebP.');
  }
  if (isGif && file.size > 4 * 1024 * 1024) throw new Error('GIF smí mít nejvýše 4 MB.');
  if (file.size > 12 * 1024 * 1024) throw new Error('Obrázek smí mít nejvýše 12 MB.');
  const source = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = source;
    await image.decode();

    if (isGif) {
      const encoded = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result.split(',')[1]);
        reader.onerror = () => reject(reader.error);
        reader.readAsDataURL(file);
      });
      return { encoded, mediaType: 'image/gif' };
    }

    const scale = Math.min(1, 1200 / Math.max(image.naturalWidth, image.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    const context = canvas.getContext('2d');
    context.fillStyle = '#fff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    const encoded = canvas.toDataURL('image/jpeg', 0.84).split(',')[1];
    if (!encoded || encoded.length > 1398104) throw new Error('Výsledný obrázek je příliš velký.');
    return { encoded, mediaType: 'image/jpeg' };
  } finally {
    URL.revokeObjectURL(source);
  }
}
async function savePlayerImage(form, remove) {
  const input = form.elements.namedItem('image');
  const nameInput = form.elements.namedItem('character-name');
  const save = form.querySelector('[type="submit"]');
  const removeButton = form.querySelector('[data-remove-image]');
  const savedIndicator = form.closest('.player-image').querySelector('[data-image-saved]');
  const status = form.querySelector('[role="status"]');
  if (save.disabled) return;

  const file = input.files[0];
  const characterName = nameInput.value.trim();
  input.disabled = nameInput.disabled = save.disabled = removeButton.disabled = true;
  status.className = 'image-status muted';
  status.textContent = remove ? 'Odebírám obrázek…' : 'Ukládám uvítání…';
  try {
    const participantId = form.dataset.playerImage;
    if (remove) {
      await rpc('admin_set_player_image', { p_participant_id: participantId, p_image_base64: null });
    } else {
      const image = file ? await preparePlayerImage(file) : null;
      await rpc('admin_save_player_intro', {
        p_participant_id: participantId,
        p_image_base64: image?.encoded ?? null,
        p_media_type: image?.mediaType ?? null,
        p_character_name: characterName,
      });
    }
    nameInput.defaultValue = remove ? '' : characterName;
    form.reset();
    input.required = remove;
    savedIndicator.hidden = removeButton.hidden = remove;
    status.className = 'image-status success';
    status.textContent = remove ? 'Obrázek byl odebrán.' : 'Uvítání je uložené.';
  } catch (error) {
    status.className = 'image-status error';
    status.textContent = error instanceof DOMException ? 'Obrázek se nepodařilo načíst. Vyberte jiný soubor.' : error.message;
  } finally {
    input.disabled = nameInput.disabled = save.disabled = removeButton.disabled = false;
  }
}
async function loadPlayers() {
  const holder = document.querySelector('#players');
  try {
    const [players, codes, imagePlayers] = await Promise.all([
      rpc('admin_list_participants'),
      rpc('admin_list_player_codes').catch(() => null),
      rpc('admin_list_player_intros').catch(() => null),
    ]);
    const codesByPlayer = new Map((codes ?? []).map(player => [player.id, player.login_code]));
    const playerIntros = new Map((imagePlayers ?? []).map(intro => [intro.participant_id, intro]));
    const leaderboard = [...players].sort((a, b) => b.points - a.points || b.answered - a.answered || a.nickname.localeCompare(b.nickname, 'cs'));
    const cards = players.map(player => {
      const url = playerUrl(player.qr_token);
      const rank = leaderboard.findIndex(item => item.id === player.id) + 1;
      const code = codesByPlayer.get(player.id);
      return `<article class="player">
        <div class="player-summary">
          <div>
            <span class="rank">${rank}.</span>
            <strong>${escapeHtml(player.nickname)}</strong>
            ${code ? `<span>Hráčský kód <b>${escapeHtml(code)}</b></span>` : ''}
            <span class="muted">${player.points} bodů · ${player.answered} odpovědí</span>
            <code>${escapeHtml(url)}</code>
          </div>
          <img class="player-qr" data-qr-preview="${escapeAttribute(url)}" width="116" height="116" alt="Osobní QR kód" hidden>
        </div>
        <div class="player-actions">
          <button class="copy" data-copy="${escapeHtml(url)}">Kopírovat adresu</button>
          ${playerQrButton(url, player.nickname)}
          <button class="delete" data-delete-id="${player.id}" data-delete-nickname="${escapeAttribute(player.nickname)}">Smazat</button>
        </div>
        ${playerImageForm(player.id, player.nickname, playerIntros.get(player.id))}
      </article>`;
    }).join('');
    const codeError = codes === null ? '<p class="error">Číselné kódy se nepodařilo načíst.</p>' : '';
    const imageError = imagePlayers === null ? '<p class="error">Stav uložených obrázků se nepodařilo načíst.</p>' : '';
    holder.innerHTML = codeError + imageError + (cards || '<p class="muted">Zatím žádní hráči.</p>');
    if (window.qrcode) holder.querySelectorAll('[data-qr-preview]').forEach(image => {
      image.src = playerQrCanvas(image.dataset.qrPreview, 4).toDataURL('image/png');
      image.hidden = false;
    });
    holder.querySelectorAll('[data-copy]').forEach(button => button.addEventListener('click', async () => {
      await navigator.clipboard.writeText(button.dataset.copy);
      button.textContent = 'Zkopírováno';
      setTimeout(() => button.textContent = 'Kopírovat adresu', 1400);
    }));
    holder.querySelectorAll('[data-delete-id]').forEach(button => button.addEventListener('click', () => deletePlayer(button.dataset.deleteId, button.dataset.deleteNickname)));
    holder.querySelectorAll('[data-player-image]').forEach(form => {
      form.addEventListener('submit', event => {
        event.preventDefault();
        savePlayerImage(form, false);
      });
      form.querySelector('[data-remove-image]').addEventListener('click', () => savePlayerImage(form, true));
    });
  } catch (error) {
    holder.innerHTML = `<p class="error">${escapeHtml(error.message)}</p>`;
  }
}
root.addEventListener('click', event => {
  const button = event.target.closest('[data-qr-url]');
  if (!button) return;
  try {
    downloadPlayerQr(button.dataset.qrUrl, button.dataset.qrFilename);
  } catch {
    alert('QR kód se nepodařilo vytvořit. Zkuste to znovu.');
  }
});
db.auth.onAuthStateChange(() => renderAdmin());
renderAdmin();
