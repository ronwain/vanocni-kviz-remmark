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
function downloadPlayerQr(url, filename) {
  const qr = window.qrcode(0, 'M');
  qr.addData(url);
  qr.make();

  const modules = qr.getModuleCount();
  const moduleSize = 12;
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

  const link = document.createElement('a');
  link.href = canvas.toDataURL('image/png');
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
async function loadPlayers() {
  const holder = document.querySelector('#players');
  try {
    const [players, codes] = await Promise.all([
      rpc('admin_list_participants'),
      rpc('admin_list_player_codes').catch(() => null),
    ]);
    const codesByPlayer = new Map((codes ?? []).map(player => [player.id, player.login_code]));
    const leaderboard = [...players].sort((a, b) => b.points - a.points || b.answered - a.answered || a.nickname.localeCompare(b.nickname, 'cs'));
    const cards = players.map(player => {
      const url = playerUrl(player.qr_token);
      const rank = leaderboard.findIndex(item => item.id === player.id) + 1;
      const code = codesByPlayer.get(player.id);
      return `<article class="player">
        <span class="rank">${rank}.</span>
        <strong>${escapeHtml(player.nickname)}</strong>
        ${code ? `<span>Hráčský kód <b>${escapeHtml(code)}</b></span>` : ''}
        <span class="muted">${player.points} bodů · ${player.answered} odpovědí</span>
        <code>${escapeHtml(url)}</code>
        <div class="player-actions">
          <button class="copy" data-copy="${escapeHtml(url)}">Kopírovat adresu</button>
          ${playerQrButton(url, player.nickname)}
          <button class="delete" data-delete-id="${player.id}" data-delete-nickname="${escapeHtml(player.nickname)}">Smazat</button>
        </div>
      </article>`;
    }).join('');
    const codeError = codes === null ? '<p class="error">Číselné kódy se nepodařilo načíst.</p>' : '';
    holder.innerHTML = codeError + (cards || '<p class="muted">Zatím žádní hráči.</p>');
    holder.querySelectorAll('[data-copy]').forEach(button => button.addEventListener('click', async () => {
      await navigator.clipboard.writeText(button.dataset.copy);
      button.textContent = 'Zkopírováno';
      setTimeout(() => button.textContent = 'Kopírovat adresu', 1400);
    }));
    holder.querySelectorAll('[data-delete-id]').forEach(button => button.addEventListener('click', () => deletePlayer(button.dataset.deleteId, button.dataset.deleteNickname)));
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
