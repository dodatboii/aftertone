'use strict';
const el = id => document.getElementById(id);
const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
let language = 'zh-CN';
try { language = localStorage.getItem('aftertone-language') === 'en' ? 'en' : 'zh-CN'; } catch {}
const t = (chinese, english) => language === 'en' ? english : chinese;
const tracksCount = count => t(`${count} 首`, `${count} track${count === 1 ? '' : 's'}`);
const bands = ['拉完了','NPC','人上人','顶级','夯爆了'];
const modal = el('modal');
let reviews = [], current = null, dirty = false, requestId = 0;
let noticeText = '';
const note = message => {
  noticeText = message;
  el('notice').textContent = typeof message === 'function' ? message() : message;
};
const errors = {
  '网易云暂未开放这次查询。可前往官网查看，或先手工录入。':'NetEase did not allow this lookup. Visit NetEase or enter the album manually.',
  '没有取得该专辑的曲目，请检查链接或改为手工录入。':'No tracks were returned. Check the link or enter the album manually.',
  '请输入专辑名或艺人名（最多 200 字）。':'Enter an album or artist name (up to 200 characters).',
  '未能连接网易云音乐。可稍后重试，或先手工录入。':'Cannot reach NetEase Music. Try again later or enter the album manually.',
  '内容过长，请缩短后再保存。':'This review is too long. Shorten it before saving.',
  '请检查标题、评分和短评长度后重试。':'Check the title, ratings and review lengths, then try again.',
  '本机写入失败。请保留当前页面，检查磁盘后重试。':'Could not save to disk. Keep this page open, check your disk and try again.',
  '本机服务没有响应，请重新启动余听。':'The local server is unavailable. Restart Aftertone.',
  '请粘贴含专辑 ID 的网易云完整专辑链接，或直接搜索专辑名。':'Paste a full NetEase album URL containing an album ID, or search by album title.'
};
const errorText = message => t(message, errors[message] || 'Request failed. Please try again.');
async function api(path, options) {
  let response;
  try { response = await fetch(path, options); } catch { throw Error('本机服务没有响应，请重新启动余听。'); }
  const result = await response.json();
  if (!response.ok) throw Error(result.error || '请求失败，请重试。');
  return result;
}
function cover(album) {
  const source = album.cover;
  return `<div class="cover">${source ? `<img src="${esc(source)}" loading="lazy" alt="${esc(album.title)} ${t('封面','cover')}">` : 'Side A.'}</div>`;
}
document.addEventListener('error', event => {
  if (event.target.matches?.('.cover img')) event.target.replaceWith(document.createTextNode('Side A.'));
}, true);
function shelf() {
  el('shelf').hidden = false; el('desk').hidden = true;
  el('navShelf').classList.add('active'); el('navDesk').classList.remove('active');
  el('total').textContent = `${t('收藏量','Collection size')} · ${reviews.length}`;
  el('racks').innerHTML = [4,3,2,1,0].map(index => {
    const group = reviews.filter(album => Math.min(4, Math.floor(album.score / 2)) === index).sort((left,right) => right.score - left.score);
    return `<section class="rack"><div class="racktitle"><span class="band">${index*2}–${index*2+2}</span><b>${t(bands[index], ['Skip','On the fence','Worth a listen','A favorite','On repeat'][index])}</b><small>${group.length} ${t('张唱片',group.length === 1 ? 'record' : 'records')}</small></div>${group.length ? `<div class="cards">${group.map(album => `<button class="card" data-id="${esc(album.id)}">${cover(album)}<strong>${esc(album.title)}</strong><small>${esc(album.artist)}</small><em>${album.score.toFixed(1)} / 10</em></button>`).join('')}</div>` : ''}</section>`;
  }).join('');
}
function sheet(title, body) {
  el('dialogTitle').textContent = t(title, ({'手工录入':'Manual entry','正在读取曲目':'Loading tracks','匹配专辑':'Album matches','已读取专辑':'Album loaded','未能匹配':'Lookup failed'})[title]); el('dialogBody').innerHTML = body;
  if (!modal.open) modal.showModal();
}
function manual() {
  ++requestId;
  sheet('手工录入', `<form id="entry" class="entryform"><label>${t('专辑名','Album title')}<input name="title" required maxlength="500"></label><label>${t('艺人','Artist')}<input name="artist" required maxlength="500"></label><label>${t('曲目清单','Track list')}<textarea name="tracks" placeholder="${t('按专辑顺序，每行一首','One track per line, in album order')}"></textarea></label><button class="primary">${t('进入工作台','Open review desk')}</button></form>`);
  el('entry').onsubmit = event => {
    event.preventDefault(); const data = new FormData(event.target);
    if (!data.get('title').trim() || !data.get('artist').trim()) return;
    openAlbum({id:`local-${crypto.randomUUID()}`,title:data.get('title').trim(),artist:data.get('artist').trim(),year:'',cover:'',tracks:data.get('tracks').split('\n').map(item=>item.trim()).filter(Boolean).map(title=>({title,score:null,note:''}))});
  };
}
function openAlbum(album) {
  if (current?.id !== album.id) {
    if (dirty && !confirm(t('切换专辑会替换尚未归档的草稿，继续吗？','Switching albums will replace your unsaved draft. Continue?'))) return;
    const saved = reviews.find(item => item.id === album.id);
    current = JSON.parse(JSON.stringify(saved || {...album,score:null,note:''}));
    dirty = !saved; if (dirty) remember(); else clearDraft();
  }
  if (modal.open) modal.close(); desk(); window.scrollTo(0,0);
}
function remember() {
  try { localStorage.setItem('aftertone-draft', JSON.stringify(current)); }
  catch { note(() => t('浏览器无法保留草稿，请在离开前保存到专辑架。','Draft storage is unavailable. Save to your shelf before leaving.')); }
}
function clearDraft() { try { localStorage.removeItem('aftertone-draft'); } catch {} }
function albumId(query) {
  if (/^\d{1,20}$/.test(query)) return query;
  const link = query.match(/https?:\/\/(?:y\.)?music\.163\.com\/(?:#\/)?(?:m\/)?album(?:\/(\d{1,20})(?:[/?#\s]|$)|\?[^\s#]*?\bid=(\d{1,20})(?!\d))/i);
  return link && (link[1] || link[2]);
}
async function lookup(query, direct = false) {
  const token = ++requestId;
  const id = direct ? query : albumId(query);
  sheet(id ? '正在读取曲目' : '匹配专辑', `<p class="hint" role="status">${t('正在查询网易云音乐…','Searching NetEase Music…')}</p>`);
  try {
    if (!id && /https?:\/\//i.test(query)) throw Error('请粘贴含专辑 ID 的网易云完整专辑链接，或直接搜索专辑名。');
    if (id) {
      const album = reviews.find(item => item.id === id) || await api('/api/album/' + id);
      if (token === requestId && modal.open) { if (dirty && current?.id !== id) sheet('已读取专辑',`<p>${esc(album.title)} · ${esc(album.artist)}</p>`); openAlbum(album); }
    } else {
      const albums = await api('/api/search?q=' + encodeURIComponent(query));
      if (token !== requestId || !modal.open) return;
      sheet('匹配专辑',`<p class="hint">${albums.length ? t(`「${esc(query)}」的匹配结果，选择你听的版本。`, `Matches for “${esc(query)}”. Choose your edition.`) : t('未找到匹配项。试试艺人名、专辑链接，或手工录入。','No matches. Try an artist, paste an album link, or enter the album manually.')}</p><div class="results">${albums.map(album=>`<button class="result" data-album="${esc(album.id)}">${cover(album)}<strong>${esc(album.title)}</strong><small>${esc(album.artist)}</small><small>${esc(album.year)} · ${esc(tracksCount(album.size))}</small></button>`).join('')}</div><button id="fallback" class="textbtn">${t('手工录入','Enter manually')}</button>`);
      el('fallback').onclick = manual;
    }
  } catch (error) {
    if (token !== requestId || !modal.open) return;
    sheet('未能匹配',`<p class="hint">${esc(errorText(error.message))}</p><button id="fallback" class="textbtn muted">${t('手工录入专辑','Enter album manually')}</button>`); el('fallback').onclick = manual;
  }
}
function scoreInput(value, field, title, required=false) {
  return `<label>${title}<input data-field="score" ${field} type="number" step="0.1" min="0" max="10" ${required?'required':''} value="${esc(value)}" placeholder="—"></label>`;
}
function noteInput(value, field, title, placeholder) {
  return `<label>${title}<textarea data-field="note" ${field} maxlength="20000" placeholder="${placeholder}">${esc(value)}</textarea></label>`;
}
function startSearch() { shelf(); window.scrollTo(0,0); el('query').focus(); }
function desk() {
  el('shelf').hidden = true; el('desk').hidden = false; note('');
  el('navDesk').classList.add('active'); el('navShelf').classList.remove('active');
  if (!current) {
    el('desk').innerHTML = `<div class="emptydesk"><div class="kicker">LISTENING DESK</div><h2>${t('乐评工作台','Review desk')}</h2><p>${t('从一张专辑开始。导入封面和曲序，再写下你的第一耳印象。','Start with an album. Import its artwork and tracks, then write down your first impressions.')}</p><button class="primary" id="begin">${t('搜索网易云专辑','Search NetEase Music')}</button><button class="textbtn" id="manualDesk">${t('手工录入','Enter manually')}</button></div>`;
    el('begin').onclick=startSearch; el('manualDesk').onclick=manual; return;
  }
  const album=current;
  el('desk').innerHTML=`<div class="deskbar"><div class="kicker">${t('LISTENING DESK / 乐评工作台','LISTENING DESK')}</div><button id="back" class="textbtn">${t('返回专辑架','Back to shelf')}</button></div><div class="albumhead">${cover(album)}<div><div class="meta">ALBUM REVIEW</div><h2>${esc(album.title)}</h2><p>${esc(album.artist)} · ${album.year?esc(album.year)+' · ':''}${tracksCount(album.tracks.length)}</p>${/^\d+$/.test(album.id)?`<a href="https://music.163.com/#/album?id=${album.id}" target="_blank" rel="noopener noreferrer">${t('在网易云音乐打开','Open in NetEase Music')}</a>`:''}</div></div><form id="editor"><div class="reviewbox">${scoreInput(album.score,'',t('专辑总分 / 10','Album rating / 10'),true)}${noteInput(album.note,'',t('全专简评','Album review'),t('整张听下来，最打动你的是什么？','What stayed with you after listening?'))}</div><div class="sectionline"><h2>${t('逐曲手记','Track notes')}</h2><span class="meta">TRACK NOTES</span></div>${album.tracks.map((track,index)=>`<div class="track"><div class="trackhead"><h3>${String(index+1).padStart(2,'0')} &nbsp;${esc(track.title)}</h3>${scoreInput(track.score,`data-track="${index}"`,t('评分 / 10','Rating / 10'))}</div>${noteInput(track.note,`data-track="${index}"`,t('单曲简评','Track review'),t('留下一句听感…','Add a listening note…'))}</div>`).join('')}<div class="toolbar"><button class="primary">${t('保存到专辑架','Save to shelf')}</button></div></form>`;
  el('back').onclick=shelf;
  el('editor').oninput = event => {
    const {track,field}=event.target.dataset; if (!field) return;
    const target = track === undefined ? album : album.tracks[Number(track)];
    target[field] = field === 'note' ? event.target.value : event.target.value === '' ? null : Number(event.target.value);
    dirty=true; remember();
  };
  el('editor').onsubmit = async event => {
    event.preventDefault(); const form=event.currentTarget;
    const snapshot=JSON.parse(JSON.stringify(album));
    form.inert=true;
    try {
      await api('/api/reviews',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(snapshot)});
      reviews=[snapshot,...reviews.filter(item=>item.id!==snapshot.id)];
      if (current===album) {dirty=false;clearDraft();shelf();note(() => t(`《${snapshot.title}》已归档`, `Saved “${snapshot.title}”`) + ` · ${snapshot.score.toFixed(1)} / 10`);window.scrollTo(0,0);}
    } catch(error) {note(() => errorText(error.message));} finally {form.inert=false;}
  };
}
el('manual').onclick=manual; el('navShelf').onclick=shelf; el('navDesk').onclick=desk;
el('close').onclick=()=>modal.close();
modal.addEventListener('close',()=>{if(!modal.open) ++requestId;});
el('searchForm').onsubmit=event=>{event.preventDefault();const query=el('query').value.trim();if(query) lookup(query);else el('query').focus();};
el('dialogBody').onclick=event=>{const button=event.target.closest('[data-album]');if(button) lookup(button.dataset.album,true);};
el('racks').onclick=event=>{const button=event.target.closest('[data-id]');if(button) openAlbum(reviews.find(item=>item.id===button.dataset.id));};
const copy = [
  ['title','余听 · 私人乐评志','Aftertone · Listening journal'],
  ['#navShelf','专辑架','Album shelf'], ['#navDesk','乐评工作台','Review desk'],
  ['h1 .heading','私人乐评志','Listening journal'], ['h1 .period','。','.'],
  ['#searchForm button','搜专辑','Search'], ['#manual','或手工录入专辑','Or enter an album manually'],
  ['.library h2','我的专辑架','My album shelf'], ['footer span','私人收藏','Private collection'],
  ['.logo','余听首页','Aftertone home','aria-label'], ['nav','主导航','Main navigation','aria-label'],
  ['#query','搜索网易云专辑','Search NetEase Music albums','aria-label'],
  ['#query','搜索专辑、艺人，或粘贴网易云专辑链接','Album, artist or NetEase album link','placeholder'],
  ['#close','关闭','Close','aria-label']
];
function applyLanguage() {
  document.documentElement.lang = language;
  el('language').value = language;
  for (const [selector,chinese,english,attribute] of copy) {
    const element = document.querySelector(selector);
    if (attribute) element.setAttribute(attribute,t(chinese,english));
    else element.textContent = t(chinese,english);
  }
}
el('language').onchange = event => {
  language = event.target.value;
  try { localStorage.setItem('aftertone-language',language); } catch {}
  const previousNotice = noticeText;
  applyLanguage();
  if (el('desk').hidden) shelf(); else desk();
  note(previousNotice);
};
async function init() {
  applyLanguage();
  try {reviews=await api('/api/reviews');} catch(error){note(() => errorText(error.message));}
  try {const draft=JSON.parse(localStorage.getItem('aftertone-draft'));if(draft?.id && Array.isArray(draft.tracks)){current=draft;dirty=true;note(() => t('有一份未归档的草稿，打开「乐评工作台」可继续。','You have an unfinished draft. Open the review desk to continue.'));}} catch {}
  shelf();
}
init();
