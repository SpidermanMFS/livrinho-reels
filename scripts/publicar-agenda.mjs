#!/usr/bin/env node
/**
 * Publica no Instagram @livrinhodossonhos os Reels da agenda cuja hora já chegou.
 * Roda no GitHub Actions (.github/workflows/reels.yml) de hora em hora; também roda no PC.
 *
 * agenda.json: [{ "id", "quando" (ISO com fuso), "arquivo" (em reels/), "legenda", "capaMs"?, "segurar"?, "publicado"? }]
 * - "segurar": true  -> não publica (fica esperando liberação).
 * - Item atrasado mais de 24 h não é publicado sozinho: fica marcado "atrasado" para o Mateus decidir.
 * - Depois de publicar, apaga o vídeo de reels/.
 *
 * O vídeo vai direto do arquivo para a Meta (envio "resumable"): o repositório pode ser privado,
 * e nenhum vídeo fica num link público antes da hora.
 * Token: variável META_IG_ACCESS_TOKEN (segredo do repositório). Nunca é impresso.
 */
import fs from 'node:fs';
import path from 'node:path';

const API = 'https://graph.instagram.com/v21.0';
const TOKEN = process.env.META_IG_ACCESS_TOKEN;
const AGENDA = path.resolve('agenda.json');
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
if (!TOKEN) { console.error('falta META_IG_ACCESS_TOKEN'); process.exit(1); }

async function post(seg, params) {
  const r = await fetch(`${API}/${seg}`, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ ...params, access_token: TOKEN }) });
  const d = await r.json().catch(() => ({}));
  if (!r.ok || d.error) throw new Error(`${seg}: ${d.error?.message || r.status}`);
  return d;
}

async function publicar(item) {
  const arq = path.join('reels', item.arquivo);
  if (!fs.existsSync(arq)) throw new Error(`o vídeo não está em ${arq}`);
  const bytes = fs.readFileSync(arq);
  if (item.legenda.length > 2200) throw new Error('legenda com mais de 2200 caracteres');

  // 1. contêiner do Reel com envio direto do arquivo
  const cont = await post('me/media', { media_type: 'REELS', upload_type: 'resumable', caption: item.legenda, thumb_offset: String(item.capaMs ?? 3000), share_to_feed: 'true' });
  // 2. envio do vídeo
  const up = await fetch(cont.uri || `https://rupload.facebook.com/ig-api-upload/v21.0/${cont.id}`, {
    method: 'POST', headers: { Authorization: `OAuth ${TOKEN}`, offset: '0', file_size: String(bytes.length) }, body: bytes,
  });
  const upd = await up.json().catch(() => ({}));
  if (!up.ok || upd.success === false) throw new Error(`envio do vídeo falhou: ${JSON.stringify(upd).slice(0, 200)}`);
  // 3. espera a Meta processar e publica
  for (let i = 0; i < 60; i++) {
    await espera(5000);
    const st = await (await fetch(`${API}/${cont.id}?fields=status_code,status&access_token=${encodeURIComponent(TOKEN)}`)).json().catch(() => ({}));
    if (st.status_code === 'FINISHED') {
      const pub = await post('me/media_publish', { creation_id: cont.id });
      const info = await (await fetch(`${API}/${pub.id}?fields=permalink&access_token=${encodeURIComponent(TOKEN)}`)).json().catch(() => ({}));
      return { mediaId: pub.id, permalink: info.permalink || null };
    }
    if (st.status_code === 'ERROR' || st.status_code === 'EXPIRED') throw new Error(`a Meta não processou o vídeo: ${st.status || st.status_code}`);
  }
  throw new Error('o vídeo não ficou pronto em 5 minutos');
}

const agenda = JSON.parse(fs.readFileSync(AGENDA, 'utf8'));
const agora = Date.now();
let mudou = false;
for (const item of agenda) {
  if (item.publicado || item.segurar || item.atrasado) continue;
  const quando = Date.parse(item.quando);
  if (Number.isNaN(quando) || quando > agora) continue;
  if (agora - quando > 24 * 3600e3) { item.atrasado = true; mudou = true; console.log(`ATRASADO (não publicado): ${item.id}`); continue; }
  try {
    console.log(`publicando ${item.id}…`);
    const r = await publicar(item);
    Object.assign(item, { publicado: new Date().toISOString(), mediaId: r.mediaId, permalink: r.permalink });
    delete item.erro;
    const arq = path.join('reels', item.arquivo);
    if (fs.existsSync(arq)) fs.rmSync(arq);
    console.log(`OK ${item.id}: ${r.permalink || r.mediaId}`);
  } catch (e) {
    item.erro = `${new Date().toISOString()} ${e.message}`;
    console.error(`ERRO ${item.id}: ${e.message}`);
  }
  mudou = true;
}
if (mudou) fs.writeFileSync(AGENDA, JSON.stringify(agenda, null, 2) + '\n');
console.log(mudou ? 'agenda atualizada' : 'nada para publicar agora');
// erro faz a execução falhar: o GitHub manda e-mail ao dono do repositório (ex.: token vencido)
if (agenda.some((i) => i.erro && !i.publicado && Date.now() - Date.parse(i.erro.slice(0, 24)) < 90 * 60e3)) process.exitCode = 1;
