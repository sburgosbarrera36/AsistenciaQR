/* â”€â”€â”€ DATOS â”€â”€â”€ */
const AV_BG   = ['#B5D4F4','#9FE1CB','#F5C4B3','#F4C0D1','#FAC775','#C0DD97','#CECBF6'];
const AV_TEXT = ['#0C447C','#085041','#993C1D','#72243E','#854F0B','#3B6D11','#3C3489'];
const ASIG_COLORS = ['#1D9E75','#185FA5','#D85A30','#7F77DD','#BA7517','#639922','#A32D2D','#0F6E56'];

let profesores = [];

let estudiantes = [];
let asignaturasCatalogo = [];

const API_BASE = 'http://localhost:3000/asistencia3';

let currentUser = null;
let currentAsig = null;
let scanIndex = 0;
let profToDelete = null;
let dayCache = [];
let weekCache = [];
let weekDaysCount = 7;
const SESSION_USER_KEY = 'a3_active_user';
const SESSION_ASIG_KEY = 'a3_active_asig';
const bulkImportFiles = { students: null, teachers: null };
let cameraScanner = null;
let cameraScannerRunning = false;
let scanBusy = false;
let lastScanText = '';
let lastScanTime = 0;
let scannerCameras = [];
let selectedScannerCameraId = '';
let scannerAlertTimer = null;
const PAGE_SIZE = 50;
const paginationState = {
  dashboard: 1,
  students: 1,
  qrs: 1,
};

function paginateRows(rows, section){
  const total = rows.length;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  paginationState[section] = Math.min(Math.max(paginationState[section] || 1, 1), totalPages);
  const page = paginationState[section];
  const start = (page - 1) * PAGE_SIZE;
  return {
    page,
    total,
    totalPages,
    start,
    end: Math.min(start + PAGE_SIZE, total),
    rows: rows.slice(start, start + PAGE_SIZE),
  };
}

function renderPagination(section, containerId, total){
  const box = document.getElementById(containerId);
  if(!box) return;
  if(total <= PAGE_SIZE){
    box.innerHTML='';
    return;
  }

  const page = paginationState[section] || 1;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const from = ((page - 1) * PAGE_SIZE) + 1;
  const to = Math.min(page * PAGE_SIZE, total);

  box.innerHTML=`<div class="pagination-row">
    <div class="pagination-meta">Mostrando ${from}-${to} de ${total}</div>
    <div style="display:flex;gap:8px;align-items:center;">
      <button class="btn btn-sm" onclick="changePage('${section}',-1)" ${page<=1?'disabled':''}>Anterior</button>
      <span style="font-size:12px;color:var(--muted);">Página ${page} de ${totalPages}</span>
      <button class="btn btn-sm" onclick="changePage('${section}',1)" ${page>=totalPages?'disabled':''}>Siguiente</button>
    </div>
  </div>`;
}

function changePage(section, delta){
  paginationState[section] = Math.max(1, (paginationState[section] || 1) + Number(delta || 0));
  if(section==='dashboard'){
    refreshDashboard();
    return;
  }
  if(section==='students'){
    renderEstudiantes();
    return;
  }
  if(section==='qrs'){
    renderQRs();
  }
}

function onDashboardFiltersChanged(){
  paginationState.dashboard = 1;
  refreshDashboard();
}

function onStudentsFiltersChanged(){
  paginationState.students = 1;
  renderEstudiantes();
}

function onQrFiltersChanged(){
  paginationState.qrs = 1;
  renderQRs();
}

function saveSessionState(){
  if(currentUser){
    localStorage.setItem(SESSION_USER_KEY, JSON.stringify({
      id: currentUser.id,
      nombre: currentUser.nombre,
      user: currentUser.user,
      rol: currentUser.rol,
      asignaturas: Array.isArray(currentUser.asignaturas) ? currentUser.asignaturas : [],
      grados: Array.isArray(currentUser.grados) ? currentUser.grados : [],
    }));
  }else{
    localStorage.removeItem(SESSION_USER_KEY);
  }

  if(currentAsig){
    localStorage.setItem(SESSION_ASIG_KEY, currentAsig);
  }else{
    localStorage.removeItem(SESSION_ASIG_KEY);
  }
}

function clearSessionState(){
  localStorage.removeItem(SESSION_USER_KEY);
  localStorage.removeItem(SESSION_ASIG_KEY);
}

function restoreSessionState(){
  try{
    const rawUser = localStorage.getItem(SESSION_USER_KEY);
    if(!rawUser) return false;
    const storedUser = JSON.parse(rawUser);
    const match = profesores.find((p) => p.id === storedUser.id);
    if(!match) return false;

    currentUser = {
      id: match.id,
      nombre: match.nombre,
      user: match.user,
      rol: match.rol,
      asignaturas: Array.isArray(match.asignaturas) ? match.asignaturas : [],
      grados: Array.isArray(match.grados) ? match.grados : [],
    };

    const storedAsig = localStorage.getItem(SESSION_ASIG_KEY);
    const availableSubjects = currentUser.rol === 'admin' ? getAllSubjects() : currentUser.asignaturas;
    currentAsig = storedAsig && availableSubjects.includes(storedAsig)
      ? storedAsig
      : (availableSubjects[0] || null);
    return true;
  }catch{
    clearSessionState();
    return false;
  }
}

async function apiRequest(path, options = {}) {
  const requestHeaders = { 'Content-Type': 'application/json', ...(options.headers || {}) };
  if (currentUser?.id) {
    requestHeaders['x-teacher-id'] = currentUser.id;
  }
  const res = await fetch(`${API_BASE}${path}`, {
    headers: requestHeaders,
    ...options,
  });

  const text = await res.text();
  let payload = text;
  try { payload = text ? JSON.parse(text) : null; } catch {}

  if (!res.ok) {
    const msg = payload && typeof payload === 'object' && payload.message
      ? (Array.isArray(payload.message) ? payload.message.join(', ') : payload.message)
      : `HTTP ${res.status}`;
    throw new Error(msg);
  }

  return payload;
}

async function syncTeachersFromApi(){
  const data = await apiRequest('/teachers');
  profesores = data.map(p => ({
    id: p.id,
    nombre: p.nombre,
    user: p.user,
    pass: '',
    rol: p.rol,
    asignaturas: Array.isArray(p.asignaturas) ? p.asignaturas : [],
    grados: Array.isArray(p.grados) ? p.grados.map(normalizeGradeLabel).filter(Boolean) : [],
    asistenciaResumen: Array.isArray(p.asistenciaResumen) ? p.asistenciaResumen : [],
  }));
}

async function syncSubjectsFromApi(){
  const data = await apiRequest('/subjects');
  asignaturasCatalogo = Array.isArray(data)
    ? data
        .map((item)=>String(item?.nombre||'').trim())
        .filter(Boolean)
        .sort((a,b)=>a.localeCompare(b,'es',{sensitivity:'base'}))
    : [];
}

function teacherQueryParam(){
  return currentUser?.rol === 'profesor' && currentUser?.id
    ? `?teacherId=${encodeURIComponent(currentUser.id)}`
    : '';
}

async function syncStudentsFromApi(){
  const data = await apiRequest('/students');
  const mapped = data.map(s => ({
    id: s.id,
    nombre: s.nombre,
    grado: normalizeGradeLabel(s.grado),
    curso: s.curso,
    email: s.email || '',
    qrStableCode: s.qrStableCode,
    qrData: s.qrData || JSON.stringify({ studentId: s.id, qrStableCode: s.qrStableCode }),
  }));

  const teacherGrades = currentUser?.rol==='profesor' ? getTeacherGrades() : [];
  estudiantes = currentUser?.rol==='profesor' && teacherGrades.length>0
    ? mapped.filter((student) => teacherGrades.includes(student.grado))
    : mapped;
}

async function markAttendanceApi(studentId, status, source='manual'){
  if(!currentAsig) throw new Error('Selecciona una asignatura primero');
  const payload = {
    subject: currentAsig,
    date: `${hoy()}T12:00:00.000Z`,
    studentId,
    status,
    source,
    teacherId: currentUser?.id,
  };
  return apiRequest('/attendance/mark', { method:'POST', body: JSON.stringify(payload) });
}

/* â”€â”€â”€ HELPERS â”€â”€â”€ */
function initFecha(){ document.getElementById('fecha-hoy').value = new Date().toISOString().split('T')[0]; }
function hoy(){ return document.getElementById('fecha-hoy').value; }
function nowTime(){ return new Date().toLocaleTimeString('es-CO',{hour:'2-digit',minute:'2-digit'}); }
function avatar(nombre,i){
  const p=nombre.split(' ');
  const ini=p.length>=2?p[0][0]+p[1][0]:p[0].substring(0,2);
  const ci=Math.abs(i)%AV_BG.length;
  return `<div class="avatar" style="background:${AV_BG[ci]};color:${AV_TEXT[ci]};">${ini.toUpperCase()}</div>`;
}
function avatarLg(nombre,i,size=40){
  const p=nombre.split(' ');
  const ini=p.length>=2?p[0][0]+p[1][0]:p[0].substring(0,2);
  const ci=Math.abs(i)%AV_BG.length;
  return `<div style="width:${size}px;height:${size}px;border-radius:50%;background:${AV_BG[ci]};color:${AV_TEXT[ci]};display:flex;align-items:center;justify-content:center;font-size:${Math.round(size*0.35)}px;font-weight:700;flex-shrink:0;">${ini.toUpperCase()}</div>`;
}

function getStudentQrText(student){
  if(student?.qrData && String(student.qrData).trim()) return String(student.qrData);
  return JSON.stringify({ studentId: student.id, qrStableCode: student.qrStableCode });
}

function downloadQrDataUrl(dataUrl, filename){
  const a=document.createElement('a');
  a.href=dataUrl;
  a.download=filename;
  a.click();
}

function generateStudentQrDataUrl(student){
  return new Promise((resolve, reject)=>{
    const temp=document.createElement('div');
    temp.style.position='fixed';
    temp.style.left='-9999px';
    temp.style.top='-9999px';
    document.body.appendChild(temp);

    try{
      new QRCode(temp,{text:getStudentQrText(student),width:500,height:500,colorDark:'#000',colorLight:'#fff'});
      const canvas=temp.querySelector('canvas');
      const image=temp.querySelector('img');

      if(canvas){
        resolve(canvas.toDataURL('image/png'));
        return;
      }

      if(image && image.src){
        resolve(image.src);
        return;
      }

      reject(new Error('No se pudo generar el archivo QR'));
    }catch(err){
      reject(err);
    }finally{
      temp.remove();
    }
  });
}

function roundRect(ctx, x, y, width, height, radius){
  const r=Math.min(radius, width/2, height/2);
  ctx.beginPath();
  ctx.moveTo(x+r, y);
  ctx.arcTo(x+width, y, x+width, y+height, r);
  ctx.arcTo(x+width, y+height, x, y+height, r);
  ctx.arcTo(x, y+height, x, y, r);
  ctx.arcTo(x, y, x+width, y, r);
  ctx.closePath();
}

function drawBadge(ctx, text, x, y, bgColor, textColor){
  ctx.font='600 28px "Segoe UI", sans-serif';
  const paddingX=20;
  const width=Math.ceil(ctx.measureText(text).width)+(paddingX*2);
  const height=46;
  roundRect(ctx, x, y, width, height, 23);
  ctx.fillStyle=bgColor;
  ctx.fill();
  ctx.fillStyle=textColor;
  ctx.textAlign='center';
  ctx.textBaseline='middle';
  ctx.fillText(text, x+(width/2), y+(height/2));
  return width;
}

function getBadgeWidth(ctx, text){
  ctx.font='600 28px "Segoe UI", sans-serif';
  const paddingX=20;
  return Math.ceil(ctx.measureText(text).width)+(paddingX*2);
}

function loadImageFromDataUrl(dataUrl){
  return new Promise((resolve, reject)=>{
    const image=new Image();
    image.onload=()=>resolve(image);
    image.onerror=()=>reject(new Error('No se pudo cargar la imagen QR'));
    image.src=dataUrl;
  });
}

function drawStudentQrCard(ctx, student, qrImage, cardX, cardY, cardW, cardH){
  roundRect(ctx, cardX, cardY, cardW, cardH, 24);
  ctx.fillStyle='#ffffff';
  ctx.fill();
  ctx.strokeStyle='rgba(12, 68, 124, 0.16)';
  ctx.lineWidth=2;
  ctx.stroke();

  ctx.fillStyle='#0c447c';
  ctx.font='700 34px "Segoe UI", sans-serif';
  ctx.textAlign='center';
  ctx.textBaseline='middle';
  ctx.fillText('Codigo QR de Asistencia', cardX+(cardW/2), cardY+56);

  const qrBoxSize=Math.min(cardW*0.56, cardH*0.5);
  const qrBoxX=cardX+((cardW-qrBoxSize)/2);
  const qrBoxY=cardY+96;

  roundRect(ctx, qrBoxX, qrBoxY, qrBoxSize, qrBoxSize, 14);
  ctx.fillStyle='#ffffff';
  ctx.fill();
  ctx.strokeStyle='rgba(0,0,0,0.08)';
  ctx.lineWidth=2;
  ctx.stroke();

  const qrInnerPadding=34;
  ctx.drawImage(qrImage, qrBoxX+qrInnerPadding, qrBoxY+qrInnerPadding, qrBoxSize-(qrInnerPadding*2), qrBoxSize-(qrInnerPadding*2));

  const textStartY=qrBoxY+qrBoxSize+44;
  ctx.fillStyle='#1f2937';
  ctx.font='700 40px "Segoe UI", sans-serif';
  ctx.fillText(student.nombre, cardX+(cardW/2), textStartY);

  const gradeText=`Grado ${student.grado}`;
  const courseText=`Curso ${student.curso}`;
  const gradeWidth=getBadgeWidth(ctx, gradeText);
  const courseWidth=getBadgeWidth(ctx, courseText);
  const totalBadgeWidth=gradeWidth+16+courseWidth;
  const startX=cardX+((cardW-totalBadgeWidth)/2);
  const badgeY=textStartY+36;
  drawBadge(ctx, gradeText, startX, badgeY, '#dbeafe', '#1e3a8a');
  drawBadge(ctx, courseText, startX+gradeWidth+16, badgeY, '#e0e7ff', '#4338ca');

  ctx.fillStyle='#4b5563';
  ctx.font='600 32px "Segoe UI", sans-serif';
  ctx.fillText(student.id, cardX+(cardW/2), badgeY+86);

  ctx.fillStyle='#6b7280';
  ctx.font='500 22px "Segoe UI", sans-serif';
  ctx.fillText('AsistenciaQR', cardX+(cardW/2), cardY+cardH-38);
}

async function downloadVisibleQrCards(){
  const visibleStudents=filteredEst('filtro-qr-grado','filtro-qr-curso');
  if(visibleStudents.length===0){
    showToast('No hay estudiantes visibles para descargar', true);
    return;
  }

  try{
    const perPage=6;
    const totalPages=Math.ceil(visibleStudents.length/perPage);

    for(let pageIndex=0;pageIndex<totalPages;pageIndex++){
      const pageStudents=visibleStudents.slice(pageIndex*perPage, (pageIndex+1)*perPage);
      const canvas=document.createElement('canvas');
      canvas.width=2100;
      canvas.height=2970;
      const ctx=canvas.getContext('2d');
      if(!ctx) throw new Error('No se pudo preparar la descarga masiva');

      ctx.fillStyle='#eef3fb';
      ctx.fillRect(0,0,canvas.width,canvas.height);

      const cols=2;
      const gapX=84;
      const gapY=84;
      const marginX=120;
      const marginY=120;
      const cardW=(canvas.width-(marginX*2)-gapX)/cols;
      const cardH=(canvas.height-(marginY*2)-(gapY*2))/3;

      for(let i=0;i<pageStudents.length;i++){
        const student=pageStudents[i];
        const qrDataUrl=await generateStudentQrDataUrl(student);
        const qrImage=await loadImageFromDataUrl(qrDataUrl);
        const row=Math.floor(i/cols);
        const col=i%cols;
        const cardX=marginX+(col*(cardW+gapX));
        const cardY=marginY+(row*(cardH+gapY));
        drawStudentQrCard(ctx, student, qrImage, cardX, cardY, cardW, cardH);
      }

      const suffix=totalPages>1 ? `_lote_${pageIndex+1}_de_${totalPages}` : '';
      downloadQrDataUrl(canvas.toDataURL('image/png'), `qrs_tarjetas${suffix}.png`);
    }

    showToast(`Tarjetas QR descargadas: ${visibleStudents.length} estudiante(s)`);
  }catch(err){
    showToast(err?.message || 'No se pudo descargar el lote de QR', true);
  }
}

async function downloadStudentQr(studentId){
  const student=estudiantes.find((item)=>item.id===studentId);
  if(!student){
    showToast('Estudiante no encontrado', true);
    return;
  }

  try{
    const qrDataUrl=await generateStudentQrDataUrl(student);
    const qrImage=await loadImageFromDataUrl(qrDataUrl);

    const exportCanvas=document.createElement('canvas');
    exportCanvas.width=900;
    exportCanvas.height=1200;
    const ctx=exportCanvas.getContext('2d');
    if(!ctx) throw new Error('No se pudo preparar la descarga');

    const cardX=60;
    const cardY=60;
    const cardW=780;
    const cardH=1080;

    ctx.fillStyle='#eef3fb';
    ctx.fillRect(0,0,exportCanvas.width,exportCanvas.height);

    roundRect(ctx, cardX, cardY, cardW, cardH, 28);
    ctx.fillStyle='#ffffff';
    ctx.fill();
    ctx.strokeStyle='rgba(12, 68, 124, 0.16)';
    ctx.lineWidth=2;
    ctx.stroke();

    ctx.fillStyle='#0c447c';
    ctx.font='700 36px "Segoe UI", sans-serif';
    ctx.textAlign='center';
    ctx.textBaseline='middle';
    ctx.fillText('Codigo QR de Asistencia', exportCanvas.width/2, 138);

    const qrBoxSize=470;
    const qrBoxX=(exportCanvas.width-qrBoxSize)/2;
    const qrBoxY=220;
    roundRect(ctx, qrBoxX, qrBoxY, qrBoxSize, qrBoxSize, 16);
    ctx.fillStyle='#ffffff';
    ctx.fill();
    ctx.strokeStyle='rgba(0,0,0,0.08)';
    ctx.lineWidth=2;
    ctx.stroke();

    ctx.drawImage(qrImage, qrBoxX+35, qrBoxY+35, qrBoxSize-70, qrBoxSize-70);

    ctx.fillStyle='#1f2937';
    ctx.font='700 44px "Segoe UI", sans-serif';
    ctx.fillText(student.nombre, exportCanvas.width/2, 760);

    const gradeText=`Grado ${student.grado}`;
    const courseText=`Curso ${student.curso}`;
    const gradeWidth=getBadgeWidth(ctx, gradeText);
    const courseWidth=getBadgeWidth(ctx, courseText);
    const totalBadgeWidth=gradeWidth+16+courseWidth;
    const startX=(exportCanvas.width-totalBadgeWidth)/2;
    drawBadge(ctx, gradeText, startX, 810, '#dbeafe', '#1e3a8a');
    drawBadge(ctx, courseText, startX+gradeWidth+16, 810, '#e0e7ff', '#4338ca');

    ctx.fillStyle='#4b5563';
    ctx.font='600 34px "Segoe UI", sans-serif';
    ctx.fillText(student.id, exportCanvas.width/2, 910);

    ctx.fillStyle='#6b7280';
    ctx.font='500 24px "Segoe UI", sans-serif';
    ctx.fillText('AsistenciaQR', exportCanvas.width/2, 1020);

    downloadQrDataUrl(exportCanvas.toDataURL('image/png'), `${student.id}_tarjeta_qr.png`);
  }catch(err){
    showToast(err?.message || 'Error descargando QR', true);
  }
}

function renderCreatedStudentQr(student){
  const box=document.getElementById('student-created-qr');
  if(!box || !student) return;
  box.style.display='block';
  box.innerHTML=`<div style="font-weight:600;font-size:13px;margin-bottom:8px;">QR generado para ${student.nombre}</div>
    <div style="display:flex;gap:12px;align-items:center;flex-wrap:wrap;">
      <div id="student-created-qr-code" class="qr-wrap"></div>
      <div style="font-size:12px;color:var(--muted);">
        <div><b>ID:</b> ${student.id}</div>
        <div><b>Grado:</b> ${student.grado} · <b>Curso:</b> ${student.curso}</div>
        <div style="margin-top:4px;font-family:'DM Mono',monospace;">${student.qrStableCode}</div>
      </div>
    </div>`;
  const target=document.getElementById('student-created-qr-code');
  if(target){
    new QRCode(target,{text:getStudentQrText(student),width:120,height:120,colorDark:'#000',colorLight:'#fff'});
  }
}
function asigColor(idx){ return ASIG_COLORS[idx%ASIG_COLORS.length]; }
function getGrados(){ return [...new Set(estudiantes.map(e=>e.grado))].sort(); }
function getCursos(){ return [...new Set(estudiantes.map(e=>e.curso))].sort(); }
function asigKey(asig){ return asig.replace(/\s+/g,'_').toLowerCase(); }
function getAllSubjects(){ return [...new Set(asignaturasCatalogo)].sort((a,b)=>a.localeCompare(b,'es',{sensitivity:'base'})); }
function getAvailableSubjects(){
  return currentUser?.rol==='admin'
    ? getAllSubjects()
    : (Array.isArray(currentUser?.asignaturas) ? currentUser.asignaturas : []);
}
function normalizeGradeLabel(value){
  const text=String(value||'').trim();
  if(!text) return '';
  const match=text.match(/^(\d{1,2})/);
  if(match) return `${match[1]}°`;
  return text.replace(/[\u0000-\u001f\ufffd]/g,'').replace(/\s+/g,' ');
}
function getTeacherGrades(){
  const fromRoster=profesores.find(p=>p.id===currentUser?.id)?.grados || [];
  const fromCurrent=Array.isArray(currentUser?.grados)?currentUser.grados:[];
  const source=fromRoster.length>0 ? fromRoster : fromCurrent;
  return source.map(normalizeGradeLabel).filter(Boolean);
}

function populateFilters(){
  const grados=getGrados(), cursos=getCursos();
  ['filtro-grado','filtro-est-grado','filtro-qr-grado','filtro-alerta-grado'].forEach(id=>{
    const s=document.getElementById(id); if(!s) return;
    const v=s.value;
    s.innerHTML='<option value="">Todos los grados</option>'+grados.map(g=>`<option ${g===v?'selected':''}>${g}</option>`).join('');
  });
  ['filtro-curso','filtro-est-curso','filtro-qr-curso','filtro-alerta-curso'].forEach(id=>{
    const s=document.getElementById(id); if(!s) return;
    const v=s.value;
    s.innerHTML='<option value="">Todos los cursos</option>'+cursos.map(c=>`<option ${c===v?'selected':''}>${c}</option>`).join('');
  });
}
function filteredEst(gId,cId){
  const g=document.getElementById(gId)?.value||'';
  const c=document.getElementById(cId)?.value||'';
  return estudiantes.filter(e=>(!g||e.grado===g)&&(!c||e.curso===c));
}

function renderSubjectsCatalogSelects(){
  const subjectOptions=asignaturasCatalogo.map((name)=>`<option value="${name}">${name}</option>`).join('');

  const multi=document.getElementById('prof-asigs');
  if(multi){
    const prev=Array.from(multi.selectedOptions||[]).map((o)=>o.value);
    multi.innerHTML=subjectOptions;
    Array.from(multi.options).forEach((opt)=>{ opt.selected=prev.includes(opt.value); });
  }

  const assign=document.getElementById('asig-nombre');
  if(assign){
    const prev=assign.value;
    assign.innerHTML='<option value="">Seleccionar asignatura...</option>'+subjectOptions;
    if(asignaturasCatalogo.includes(prev)) assign.value=prev;
  }
}

/* â”€â”€â”€ LOGIN â”€â”€â”€ */
function buildQuickChips(){
  const c=document.getElementById('quick-chips');
  c.innerHTML=profesores.map((p,i)=>`<span class="login-account-chip" onclick="quickLogin('${p.user}','${p.pass}')">
    ${avatarLg(p.nombre,i,20)} ${p.nombre}${p.rol==='admin'?' (Admin)':''}
  </span>`).join('');
}

function quickLogin(user,pass){
  document.getElementById('login-user').value=user;
  if(pass){
    document.getElementById('login-pass').value=pass;
    doLogin();
    return;
  }
  document.getElementById('login-pass').focus();
  showToast('Usuario cargado. Ingresa la contraseña para continuar.');
}

async function doLogin(){
  const user=document.getElementById('login-user').value.trim();
  const pass=document.getElementById('login-pass').value;
  if(!user||!pass){
    document.getElementById('login-err').style.display='block';
    return;
  }
  try{
    const prof = await apiRequest('/auth/login', {
      method:'POST',
      body: JSON.stringify({ user, pass }),
    });
    await syncSubjectsFromApi();
    await syncTeachersFromApi();
    currentUser={
      id: prof.id,
      nombre: prof.nombre,
      user: prof.user,
      rol: prof.rol,
      asignaturas: Array.isArray(prof.asignaturas)?prof.asignaturas:[],
      grados: Array.isArray(prof.grados)?prof.grados.map(normalizeGradeLabel).filter(Boolean):[],
    };
    currentAsig=currentUser.asignaturas.length>0?currentUser.asignaturas[0]:null;
    saveSessionState();
    document.getElementById('login-err').style.display='none';
    document.getElementById('login-screen').style.display='none';
    document.getElementById('app-screen').style.display='block';
    await setupAppForUser();
  }catch(err){
    document.getElementById('login-err').style.display='block';
    showToast(err.message||'Error de autenticación',true);
  }
}

function doLogout(){
  currentUser=null; currentAsig=null;
  clearSessionState();
  document.getElementById('app-screen').style.display='none';
  document.getElementById('login-screen').style.display='flex';
  document.getElementById('login-user').value='';
  document.getElementById('login-pass').value='';
  buildQuickChips();
}

async function setupAppForUser(){
  const u=currentUser;
  const idx=profesores.findIndex(p=>p.id===u.id);
  currentUser.grados = getTeacherGrades();
  // header
  const av=document.getElementById('header-av');
  const p=u.nombre.split(' ');
  const ini=p.length>=2?p[0][0]+p[1][0]:p[0].substring(0,2);
  const ci=Math.abs(idx)%AV_BG.length;
  av.style.background=AV_BG[ci]; av.style.color=AV_TEXT[ci];
  av.textContent=ini.toUpperCase();
  document.getElementById('header-name').textContent=u.nombre;
  document.getElementById('header-role').textContent=u.rol==='admin'?'Administrador':'Profesor';
  // admin nav
  const isAdmin=u.rol==='admin';
  document.getElementById('admin-divider').style.display=isAdmin?'':'none';
  document.getElementById('admin-label').style.display=isAdmin?'':'none';
  document.getElementById('nav-profesores').style.display=isAdmin?'flex':'none';
  const navImportacion=document.getElementById('nav-importacion');
  if(navImportacion) navImportacion.style.display=isAdmin?'flex':'none';
  const importPage=document.getElementById('page-importacion');
  if(importPage) importPage.style.display=isAdmin?'':'none';

  const importExportTeachers=document.getElementById('import-export-teachers');
  const importUploadStudents=document.getElementById('import-upload-students');
  const importUploadTeachers=document.getElementById('import-upload-teachers');
  const importStepUpload=document.getElementById('import-step-upload');
  const importStepSummary=document.getElementById('import-step-summary');
  const importSummaryStudents=document.getElementById('import-summary-students');
  const importSummaryTeachers=document.getElementById('import-summary-teachers');

  if(importExportTeachers) importExportTeachers.style.display = isAdmin ? '' : 'none';
  if(importUploadStudents) importUploadStudents.style.display = isAdmin ? '' : 'none';
  if(importUploadTeachers) importUploadTeachers.style.display = isAdmin ? '' : 'none';
  if(importStepUpload) importStepUpload.style.display = isAdmin ? '' : 'none';
  if(importStepSummary) importStepSummary.style.display = isAdmin ? '' : 'none';
  if(importSummaryStudents) importSummaryStudents.style.display = isAdmin ? '' : 'none';
  if(importSummaryTeachers) importSummaryTeachers.style.display = isAdmin ? '' : 'none';

  const studentCreateCard=document.querySelector('#page-estudiantes #student-create-card');
  if(studentCreateCard){
    studentCreateCard.style.display = isAdmin ? '' : 'none';
  }
  if(isAdmin){
    const totalProf = profesores.filter(p=>p.rol!=='admin').length;
    const totalGrados = getGrados().length;
    const totalMaterias = getAllSubjects().length;
    document.getElementById('header-role').textContent=`Administrador · ${totalProf} profesores · ${totalGrados} grados · ${totalMaterias} materias`;
  }
  if(!isAdmin && (!currentAsig || !u.asignaturas.includes(currentAsig))){
    currentAsig = u.asignaturas[0] || null;
  }
  if(isAdmin && (!currentAsig || !getAllSubjects().includes(currentAsig))){
    currentAsig = getAllSubjects()[0] || null;
  }
  // sidebar asigs
  renderSidebarAsigs();
  refreshAttendanceSubjectSelect();
  refreshAsignacionProfesoresSelect();
  renderSubjectsCatalogSelects();
  await syncStudentsFromApi();
  if(currentAsig){
    setAttendanceSubject(currentAsig);
  }
  saveSessionState();
  ['filtro-est-grado','filtro-est-curso'].forEach((id)=>{
    const select=document.getElementById(id);
    if(select) select.value='';
  });
  initFecha(); populateFilters(); refreshQRSelect();
  await refreshDashboard();
  showPage('dashboard');
}

function renderSidebarAsigs(){
  const u=currentUser;
  const sb=document.getElementById('sidebar-asigs');
  const subjects = getAvailableSubjects();
  if(!u||subjects.length===0){
    sb.innerHTML='<div style="font-size:12px;color:var(--muted);padding:4px 10px;">Sin asignaturas</div>'; return;
  }
  sb.innerHTML=subjects.map((a,i)=>`
    <div class="nav-asig ${currentAsig===a?'active':''}" onclick="selectAsig('${a}')">
      <div class="nav-asig-dot" style="background:${asigColor(i)};"></div>
      ${a}
    </div>`).join('');
}

function selectAsig(asig){
  currentAsig=asig;
  paginationState.dashboard = 1;
  const subjectSelect=document.getElementById('attendance-subject-select');
  if(subjectSelect){
    subjectSelect.value=asig;
  }
  renderSidebarAsigs();
  refreshAttendanceSubjectSelect();
  updateAsigLabels();
  const tbody=document.getElementById('tabla-registro');
  if(tbody){
    tbody.innerHTML=`<tr><td colspan="7" style="text-align:center;color:var(--muted);padding:1.5rem;">Cargando asistencia de ${asig}...</td></tr>`;
  }
  refreshDashboard();
  if(document.getElementById('page-reporte')?.classList.contains('active')){
    renderReporte();
  }
  if(document.getElementById('page-alertas')?.classList.contains('active')){
    renderAlertas();
  }
  showToast(`Asignatura: ${asig}`);
  saveSessionState();
}

function refreshAttendanceSubjectSelect(){
  const select=document.getElementById('attendance-subject-select');
  if(!select) return;
  const subjects=getAvailableSubjects();
  const previous=select.value;
  select.innerHTML='<option value="">Selecciona una asignatura...</option>'+subjects.map((a)=>`<option value="${a}">${a}</option>`).join('');
  if(currentAsig && subjects.includes(currentAsig)){
    select.value=currentAsig;
  }else if(subjects.includes(previous)){
    select.value=previous;
  }

  const scannerSelect=document.getElementById('scanner-subject-select');
  if(scannerSelect){
    const scannerPrevious=scannerSelect.value;
    scannerSelect.innerHTML='<option value="">Selecciona una asignatura...</option>'+subjects.map((a)=>`<option value="${a}">${a}</option>`).join('');
    if(currentAsig && subjects.includes(currentAsig)){
      scannerSelect.value=currentAsig;
    }else if(subjects.includes(scannerPrevious)){
      scannerSelect.value=scannerPrevious;
    }
  }
}

function setAttendanceSubject(asig){
  if(!asig) return;
  currentAsig=asig;
  paginationState.dashboard = 1;
  const subjectSelect=document.getElementById('attendance-subject-select');
  if(subjectSelect){
    subjectSelect.value=asig;
  }
  const scannerSelect=document.getElementById('scanner-subject-select');
  if(scannerSelect){
    scannerSelect.value=asig;
  }
  renderSidebarAsigs();
  refreshAttendanceSubjectSelect();
  updateAsigLabels();
  const tbody=document.getElementById('tabla-registro');
  if(tbody){
    tbody.innerHTML=`<tr><td colspan="7" style="text-align:center;color:var(--muted);padding:1.5rem;">Cargando asistencia de ${asig}...</td></tr>`;
  }
  refreshDashboard();
  if(document.getElementById('page-reporte')?.classList.contains('active')){
    renderReporte();
  }
  if(document.getElementById('page-alertas')?.classList.contains('active')){
    renderAlertas();
  }
  saveSessionState();
}

function updateAsigLabels(){
  const label=currentAsig||'Sin asignatura';
  document.getElementById('header-asig-label').textContent=label;
  document.getElementById('dash-sub').textContent=currentAsig ? `Asistencia de ${label}` : 'Selecciona una asignatura';
  document.getElementById('scanner-sub').textContent=currentAsig ? `Escaneo de asistencia · ${label}` : 'Registra la asistencia';
  document.getElementById('reporte-sub').textContent=currentAsig ? `Reporte de ${label} — Últimos 7 días` : 'Últimos 7 días';
  const attendanceTitle=document.getElementById('attendance-card-title');
  const attendanceSubtitle=document.getElementById('attendance-card-subtitle');
  if(attendanceTitle){
    attendanceTitle.textContent=currentAsig ? `Registro de ${label}` : 'Registro del día';
  }
  if(attendanceSubtitle){
    attendanceSubtitle.textContent=currentAsig
      ? 'Cada asignatura mantiene su asistencia por separado.'
      : 'Selecciona una asignatura para ver su asistencia.';
  }
  const subjectSelect=document.getElementById('attendance-subject-select');
  if(subjectSelect && currentAsig){
    subjectSelect.value=currentAsig;
  }
}

/* â”€â”€â”€ DASHBOARD â”€â”€â”€ */
async function refreshDashboard(){
  updateAsigLabels();
  if(!currentAsig){ document.getElementById('tabla-registro').innerHTML='<tr><td colspan="7" style="text-align:center;color:var(--muted);padding:1.5rem;">Selecciona una asignatura en el menú lateral</td></tr>'; document.getElementById('stat-total').textContent='—'; document.getElementById('stat-presentes').textContent='—'; document.getElementById('stat-ausentes').textContent='—'; document.getElementById('stat-tardanzas').textContent='—'; renderPagination('dashboard','pagination-dashboard',0); return; }
  const dia=hoy();
  const grado=document.getElementById('filtro-grado')?.value||'';
  const curso=document.getElementById('filtro-curso')?.value||'';
  const teacherFilter=currentUser?.rol==='profesor'&&currentUser?.id?`&teacherId=${encodeURIComponent(currentUser.id)}`:'';
  const q=`/attendance/day?subject=${encodeURIComponent(currentAsig)}&date=${encodeURIComponent(`${dia}T12:00:00.000Z`)}${grado?`&grado=${encodeURIComponent(grado)}`:''}${curso?`&curso=${encodeURIComponent(curso)}`:''}${teacherFilter}`;
  try{
    const data=await apiRequest(q);
    dayCache=Array.isArray(data.registros)?data.registros:[];
    document.getElementById('stat-total').textContent=data.total;
    document.getElementById('stat-presentes').textContent=data.presentes;
    document.getElementById('stat-ausentes').textContent=data.ausentes;
    document.getElementById('stat-tardanzas').textContent=data.tardanzas;
  }catch(err){
    dayCache=[];
    showToast(err.message||'Error cargando dashboard',true);
  }
  const tbody=document.getElementById('tabla-registro'); tbody.innerHTML='';
  const paginated=paginateRows(dayCache,'dashboard');
  paginated.rows.forEach((r,i)=>{
    const rowIndex=paginated.start+i;
    const estado=r.estado||'Ausente'; const hora=r.hora?new Date(r.hora).toLocaleTimeString('es-CO',{hour:'2-digit',minute:'2-digit'}):'—';
    const bc=estado==='Presente'?'badge-present':estado==='Tardanza'?'badge-late':'badge-absent';
    tbody.innerHTML+=`<tr>
      <td><div class="cell-name">${avatar(r.nombre,rowIndex)}<span>${r.nombre}</span></div></td>
      <td style="color:var(--muted);font-family:'DM Mono',monospace;font-size:12px;">${r.studentId}</td>
      <td><span class="badge badge-grado">${r.grado}</span></td>
      <td><span class="badge badge-curso">Curso ${r.curso}</span></td>
      <td style="color:var(--muted);">${hora}</td>
      <td><span class="badge ${bc}">${estado}</span></td>
      <td><button class="btn btn-sm" onclick="toggleEstado('${r.studentId}')">${estado==='Presente'?'Marcar ausente':'Marcar presente'}</button></td>
    </tr>`;
  });
  renderPagination('dashboard','pagination-dashboard',dayCache.length);
}

async function toggleEstado(id){
  if(!currentAsig){showToast('Selecciona una asignatura primero',true);return;}
  const row=dayCache.find(x=>x.studentId===id);
  const nextStatus=row?.estado==='Presente'?'Ausente':'Presente';
  try{
    await markAttendanceApi(id,nextStatus,'manual');
    await refreshDashboard();
    await syncTeachersFromApi();
    if(document.getElementById('page-profesores')?.classList.contains('active')){
      renderProfesores();
    }
  }catch(err){
    showToast(err.message||'No se pudo actualizar estado',true);
  }
}

/* â”€â”€â”€ SCANNER â”€â”€â”€ */
function showScannerAlert(message, isError=false){
  const alertBox=document.getElementById('scan-alert');
  if(!alertBox) return;
  alertBox.textContent=message;
  alertBox.style.display='block';
  alertBox.classList.remove('scan-alert-success','scan-alert-error','is-visible');
  alertBox.classList.add(isError ? 'scan-alert-error' : 'scan-alert-success');
  requestAnimationFrame(()=>alertBox.classList.add('is-visible'));

  if(scannerAlertTimer){
    clearTimeout(scannerAlertTimer);
  }
  scannerAlertTimer=setTimeout(()=>{
    alertBox.classList.remove('is-visible');
    setTimeout(()=>{ alertBox.style.display='none'; }, 180);
  }, 2400);
}

async function simularEscaneo(){
  if(!currentAsig){showToast('Selecciona una asignatura primero',true);return;}
  const est=estudiantes[scanIndex%estudiantes.length]; scanIndex++;
  await registerScannedStudent(est,'scan');
}

async function startCameraScanner(){
  if(!currentAsig){
    showToast('Selecciona una asignatura primero', true);
    return;
  }
  if(typeof Html5Qrcode === 'undefined'){
    showToast('No se pudo cargar el lector de cámara', true);
    return;
  }
  if(cameraScannerRunning){
    showToast('La cámara ya está activa');
    return;
  }

  const regionId='camera-scanner';
  try{
    if(scannerCameras.length===0){
      await loadScannerCameras();
    }
    if(!cameraScanner){
      cameraScanner=new Html5Qrcode(regionId);
    }
    const cameraConfig=selectedScannerCameraId
      ? { deviceId: { exact: selectedScannerCameraId } }
      : { facingMode: 'environment' };
    await cameraScanner.start(
      cameraConfig,
      { fps: 10, qrbox: { width: 250, height: 250 } },
      onCameraScanSuccess,
      () => {}
    );
    cameraScannerRunning=true;
    showToast('Cámara iniciada. Apunta al código QR.');
  }catch(err){
    showToast(err?.message || 'No se pudo iniciar la cámara', true);
  }
}

async function stopCameraScanner(){
  if(!cameraScanner || !cameraScannerRunning){
    return;
  }
  try{
    await cameraScanner.stop();
    await cameraScanner.clear();
  }catch{}
  cameraScannerRunning=false;
}

async function loadScannerCameras(){
  if(typeof Html5Qrcode === 'undefined' || typeof Html5Qrcode.getCameras !== 'function'){
    return;
  }
  try{
    const cameras=await Html5Qrcode.getCameras();
    scannerCameras=Array.isArray(cameras)?cameras:[];
    const sel=document.getElementById('scanner-camera-select');
    if(!sel) return;
    const prev=selectedScannerCameraId || sel.value;
    sel.innerHTML='<option value="">Automática (trasera recomendada)</option>'+
      scannerCameras.map((camera,idx)=>`<option value="${camera.id}">${camera.label || `Cámara ${idx+1}`}</option>`).join('');
    if(prev && scannerCameras.some((camera)=>camera.id===prev)){
      sel.value=prev;
      selectedScannerCameraId=prev;
    }else{
      selectedScannerCameraId='';
    }
  }catch(err){
    const sel=document.getElementById('scanner-camera-select');
    if(sel){
      sel.innerHTML='<option value="">No se detectaron cámaras</option>';
    }
    console.warn('No se pudieron listar cámaras', err);
  }
}

async function selectScannerCamera(cameraId){
  selectedScannerCameraId=String(cameraId || '');
  if(cameraScannerRunning){
    await stopCameraScanner();
    await startCameraScanner();
  }
}

async function onCameraScanSuccess(decodedText){
  if(scanBusy) return;
  const now=Date.now();
  if(decodedText===lastScanText && now-lastScanTime<1600){
    return;
  }
  lastScanText=decodedText;
  lastScanTime=now;
  const student=resolveStudentFromQr(decodedText);
  if(!student){
    showScannerAlert('QR no valido o estudiante no encontrado', true);
    showToast('QR no válido o estudiante no encontrado', true);
    return;
  }
  scanBusy=true;
  try{
    await registerScannedStudent(student,'scan');
  }finally{
    scanBusy=false;
  }
}

function resolveStudentFromQr(decodedText){
  const raw=String(decodedText || '').trim();
  if(!raw) return null;

  let payload=null;
  try{
    payload=JSON.parse(raw);
  }catch{}

  if(payload && typeof payload === 'object'){
    const id=String(payload.id || payload.studentId || '').trim();
    const qr=String(payload.qrStableCode || payload.qr || '').trim();
    if(id){
      const byId=estudiantes.find((e)=>e.id===id);
      if(byId) return byId;
    }
    if(qr){
      const byQr=estudiantes.find((e)=>e.qrStableCode===qr);
      if(byQr) return byQr;
    }
  }

  const byPlainId=estudiantes.find((e)=>e.id===raw);
  if(byPlainId) return byPlainId;
  const byPlainQr=estudiantes.find((e)=>e.qrStableCode===raw);
  if(byPlainQr) return byPlainQr;
  return null;
}

async function registerScannedStudent(est, source='scan'){
  const hora=nowTime();
  const actual=dayCache.find(r=>r.studentId===est.id);
  if(actual?.estado==='Presente'){
    showScannerAlert(`${est.nombre} ya fue registrado/a`, true);
    showToast(`${est.nombre} ya fue registrado/a`);
    return;
  }
  try{
    await markAttendanceApi(est.id,'Presente',source);
    await refreshDashboard();
    await syncTeachersFromApi();
    if(document.getElementById('page-profesores')?.classList.contains('active')){
      renderProfesores();
    }
  }catch(err){
    showScannerAlert(err.message||'Error registrando escaneo', true);
    showToast(err.message||'Error registrando escaneo',true);
    return;
  }
  const i=estudiantes.findIndex((e)=>e.id===est.id);
  const log=document.getElementById('scan-log');
  if(log){
    log.innerHTML=`<div class="scan-entry">
      ${avatar(est.nombre,Math.max(i,0))}
      <div style="flex:1;">
        <div style="font-weight:500;">${est.nombre}</div>
        <div class="scan-meta">
          <span style="font-family:'DM Mono',monospace;font-size:11px;">${est.id}</span>
          <span class="badge badge-grado" style="font-size:10px;">${est.grado}</span>
          <span class="badge badge-curso" style="font-size:10px;">Curso ${est.curso}</span>
          <span class="badge badge-asig" style="font-size:10px;">${currentAsig}</span>
        </div>
      </div>
      <span class="badge badge-present">✓ ${hora}</span>
    </div>`+log.innerHTML;
  }
  showScannerAlert(`Asistencia registrada: ${est.nombre} (${hora})`);
  showToast(`✓ ${est.nombre} — ${currentAsig}`);
}

function registroManual(){
  if(!currentAsig){showToast('Selecciona una asignatura primero',true);return;}
  const id=document.getElementById('manual-id').value.trim();
  const estado=document.getElementById('manual-estado').value;
  const est=estudiantes.find(e=>e.id===id);
  if(!est){showToast('ID no encontrado',true);return;}
  markAttendanceApi(est.id,estado,'manual')
    .then(()=>refreshDashboard())
    .then(()=>syncTeachersFromApi())
    .then(()=>{
      if(document.getElementById('page-profesores')?.classList.contains('active')){
        renderProfesores();
      }
    })
    .then(()=>{
      showToast(`${est.nombre} — ${estado} (${currentAsig})`);
      document.getElementById('manual-id').value='';
    })
    .catch(err=>showToast(err.message||'No se pudo registrar manualmente',true));
}

/* â”€â”€â”€ ESTUDIANTES â”€â”€â”€ */
async function agregarEstudiante(){
  if(currentUser?.rol!=='admin'){
    showToast('Solo el administrador puede registrar estudiantes', true);
    return;
  }
  const nombre=document.getElementById('est-nombre').value.trim();
  const grado=document.getElementById('est-grado').value;
  const curso=document.getElementById('est-curso').value;
  const email=document.getElementById('est-email').value.trim();
  let savedId='';
  if(!nombre){showToast('Nombre es obligatorio',true);return;}
  if(!grado||!curso){showToast('Selecciona grado y curso',true);return;}
  try{
    const saved = await apiRequest('/students', {
      method:'POST',
      body: JSON.stringify({ nombre, grado, curso, email: email || undefined }),
    });
    savedId = saved.id;
    const studentCreated={
      id: saved.id,
      nombre: saved.nombre,
      grado: normalizeGradeLabel(saved.grado),
      curso: saved.curso,
      email: saved.email || '',
      qrStableCode: saved.qrStableCode,
      qrData: saved.qrData || JSON.stringify({ studentId: saved.id, qrStableCode: saved.qrStableCode }),
    };
    estudiantes.push(studentCreated);
    renderCreatedStudentQr(studentCreated);
  }catch(err){
    showToast(err.message||'No se pudo agregar estudiante',true);
    return;
  }
  ['est-nombre','est-email'].forEach(x=>document.getElementById(x).value='');
  document.getElementById('est-grado').value=''; document.getElementById('est-curso').value='';
  populateFilters(); renderEstudiantes(); refreshQRSelect();
  showToast(`${nombre} agregado/a con ID ${savedId||'autogenerado'} — Grado ${grado} / Curso ${curso}`);
}

function renderEstudiantes(){
  const tbody=document.getElementById('tabla-estudiantes'); tbody.innerHTML='';
  const teacherCard=document.getElementById('teacher-grades-card');
  const teacherGradesList=document.getElementById('teacher-grades-list');
  if(teacherCard && teacherGradesList){
    const isProfessor=currentUser?.rol==='profesor';
    teacherCard.style.display=isProfessor?'':'none';
    if(isProfessor){
      const grados=getTeacherGrades();
      teacherGradesList.innerHTML=grados.length
        ? grados.map(g=>`<span class="badge badge-grado">${g}</span>`).join('')
        : '<span style="color:var(--muted);font-size:13px;">Sin grados asignados</span>';
    }
  }
  const rows=filteredEst('filtro-est-grado','filtro-est-curso');
  if(rows.length===0){
    tbody.innerHTML=`<tr><td colspan="7" style="padding:18px;text-align:center;color:var(--muted);font-size:13px;">${currentUser?.rol==='profesor'
      ? 'No hay estudiantes en los grados asignados.'
      : 'No hay estudiantes para mostrar.'}</td></tr>`;
    renderPagination('students','pagination-estudiantes',0);
    return;
  }
  const paginated=paginateRows(rows,'students');
  paginated.rows.forEach((e,i)=>{
    const rowIndex=paginated.start+i;
    const weekly = weekCache.find((w) => w.studentId === e.id);
    const pct = weekly ? `${weekly.porcentaje}%` : '—';
    tbody.innerHTML+=`<tr>
      <td><div class="cell-name">${avatar(e.nombre,rowIndex)}<span>${e.nombre}</span></div></td>
      <td style="color:var(--muted);font-family:'DM Mono',monospace;font-size:12px;">${e.id}</td>
      <td><span class="badge badge-grado">${e.grado}</span></td>
      <td><span class="badge badge-curso">Curso ${e.curso}</span></td>
      <td style="color:var(--muted);font-size:12px;">${e.email||'—'}</td>
      <td style="font-weight:500;">${pct}</td>
      <td>${currentUser?.rol==='admin' ? `<button class="btn btn-sm btn-danger" onclick="eliminarEst('${e.id}')">Eliminar</button>` : '<span style="color:var(--muted);font-size:12px;">Solo admin</span>'}</td>
    </tr>`;
  });
  renderPagination('students','pagination-estudiantes',rows.length);
}

async function eliminarEst(id){
  try{
    await apiRequest(`/students/${encodeURIComponent(id)}`, { method:'DELETE' });
    estudiantes=estudiantes.filter(e=>e.id!==id);
    populateFilters(); renderEstudiantes(); refreshQRSelect(); refreshDashboard();
  }catch(err){
    showToast(err.message||'No se pudo eliminar estudiante',true);
  }
}

/* â”€â”€â”€ QR â”€â”€â”€ */
function refreshQRSelect(){
  const sel=document.getElementById('qr-select');
  if(!sel) return;
  const previousValue=sel.value;
  sel.innerHTML='<option value="">Seleccionar...</option>'+estudiantes.map(e=>`<option value="${e.id}">${e.nombre} — ${e.grado}/Curso ${e.curso}</option>`).join('');

  if(previousValue && estudiantes.some((e)=>e.id===previousValue)){
    sel.value=previousValue;
    return;
  }

  if(estudiantes.length>0){
    sel.value=estudiantes[0].id;
  }
}

function generarQR(){
  const id=document.getElementById('qr-select').value;
  const c=document.getElementById('qr-display'); c.innerHTML='';
  if(!id) return;
  const est=estudiantes.find(e=>e.id===id); if(!est) return;
  const data=getStudentQrText(est);
  c.innerHTML=`<div id="qr-display-wrap" class="qr-wrap"></div>
    <p style="font-size:16px;font-weight:600;margin-top:10px;">${est.nombre}</p>
    <div style="display:flex;gap:6px;justify-content:center;margin-top:6px;">
      <span class="badge badge-grado">Grado ${est.grado}</span>
      <span class="badge badge-curso">Curso ${est.curso}</span>
    </div>
    <p style="font-size:12px;color:var(--muted);margin-top:4px;font-family:'DM Mono',monospace;">${est.id}</p>
    <div style="margin-top:8px;"><button class="btn btn-sm" onclick="downloadStudentQr('${est.id}')">Descargar QR</button></div>`;
  const wrap=document.getElementById('qr-display-wrap');
  if(wrap){
    new QRCode(wrap,{text:data,width:180,height:180,colorDark:'#000',colorLight:'#fff'});
  }
}

function renderQRs(){
  const c=document.getElementById('todos-qrs'); c.innerHTML='';
  const filtered=filteredEst('filtro-qr-grado','filtro-qr-curso');
  const qrStatsTotal=document.getElementById('qr-stats-total');
  const qrStatsVisible=document.getElementById('qr-stats-visible');
  const qrStatsCourses=document.getElementById('qr-stats-courses');
  if(qrStatsTotal) qrStatsTotal.textContent=String(estudiantes.length);
  if(qrStatsVisible) qrStatsVisible.textContent=String(filtered.length);
  if(qrStatsCourses) qrStatsCourses.textContent=String(new Set(filtered.map(e=>e.curso)).size);

  if(filtered.length===0){
    c.innerHTML='<div style="grid-column:1/-1;color:var(--muted);font-size:13px;text-align:center;padding:16px;">No hay QR para los filtros seleccionados.</div>';
    renderPagination('qrs','pagination-qrs',0);
    return;
  }

  const paginated=paginateRows(filtered,'qrs');
  paginated.rows.forEach(e=>{
    const data=getStudentQrText(e);
    const card=document.createElement('div'); card.className='qr-card';
    card.innerHTML=`<div class="qr-image-slot" style="background:white;padding:8px;border-radius:4px;display:inline-block;margin-bottom:8px;"></div>
      <p style="font-size:12px;font-weight:500;">${e.nombre}</p>
      <div style="display:flex;gap:4px;justify-content:center;margin-top:4px;flex-wrap:wrap;">
        <span class="badge badge-grado" style="font-size:10px;">${e.grado}</span>
        <span class="badge badge-curso" style="font-size:10px;">Curso ${e.curso}</span>
      </div>
      <p style="font-size:11px;color:var(--muted);margin-top:3px;font-family:'DM Mono',monospace;">${e.id}</p>
      <div style="margin-top:8px;"><button class="btn btn-sm" onclick="downloadStudentQr('${e.id}')">Descargar</button></div>`;
    const qd=card.querySelector('.qr-image-slot');
    if(qd){
      new QRCode(qd,{text:data,width:110,height:110,colorDark:'#000',colorLight:'#fff'});
    }
    c.appendChild(card);
  });
  renderPagination('qrs','pagination-qrs',filtered.length);
}

function ensureQrPreview(){
  const sel=document.getElementById('qr-select');
  if(!sel) return;
  if(!sel.value && estudiantes.length>0){
    sel.value=estudiantes[0].id;
  }
  generarQR();
}

function cleanupQrPrintMode(){
  const root=document.getElementById('qr-print-root');
  if(root) root.remove();
  document.body.classList.remove('printing-qrs');
}

function buildPrintableQrCard(student){
  const card=document.createElement('article');
  card.className='qr-print-card';
  card.innerHTML=`<div class="qr-print-code" data-student-id="${student.id}"></div>
    <h3>${student.nombre}</h3>
    <div class="qr-print-badges">
      <span class="badge badge-grado">Grado ${student.grado}</span>
      <span class="badge badge-curso">Curso ${student.curso}</span>
    </div>
    <p class="qr-print-id">${student.id}</p>`;
  return card;
}

function renderPrintableQrs(root){
  root.querySelectorAll('.qr-print-code').forEach((slot)=>{
    const studentId=slot.getAttribute('data-student-id');
    const student=estudiantes.find((item)=>item.id===studentId);
    if(!student) return;
    new QRCode(slot,{text:getStudentQrText(student),width:220,height:220,colorDark:'#000',colorLight:'#fff'});
  });
}

function printSingleQrCard(){
  const selectedId=document.getElementById('qr-select')?.value || '';
  const student=estudiantes.find((item)=>item.id===selectedId);
  if(!student){
    showToast('Selecciona un estudiante para imprimir', true);
    return;
  }

  cleanupQrPrintMode();
  const root=document.createElement('div');
  root.id='qr-print-root';
  root.innerHTML='<div class="qr-print-page single"></div>';
  const page=root.querySelector('.qr-print-page');
  page.appendChild(buildPrintableQrCard(student));
  document.body.appendChild(root);
  document.body.classList.add('printing-qrs');
  renderPrintableQrs(root);
  setTimeout(()=>window.print(), 60);
}

function printAllQrCards(){
  const visibleStudents=filteredEst('filtro-qr-grado','filtro-qr-curso');
  if(visibleStudents.length===0){
    showToast('No hay estudiantes visibles para imprimir', true);
    return;
  }

  cleanupQrPrintMode();
  const root=document.createElement('div');
  root.id='qr-print-root';
  const perPage=6;
  const totalPages=Math.ceil(visibleStudents.length/perPage);

  for(let pageIndex=0;pageIndex<totalPages;pageIndex++){
    const pageStudents=visibleStudents.slice(pageIndex*perPage,(pageIndex+1)*perPage);
    const page=document.createElement('section');
    page.className='qr-print-page';
    const grid=document.createElement('div');
    grid.className='qr-print-grid';
    pageStudents.forEach((student)=>grid.appendChild(buildPrintableQrCard(student)));
    page.appendChild(grid);
    if(pageIndex<totalPages-1){
      page.classList.add('page-break');
    }
    root.appendChild(page);
  }

  document.body.appendChild(root);
  document.body.classList.add('printing-qrs');
  renderPrintableQrs(root);
  setTimeout(()=>window.print(), 80);
}

/* â”€â”€â”€ PROFESORES (admin) â”€â”€â”€ */
async function agregarProfesor(){
  const nombre=document.getElementById('prof-nombre').value.trim();
  const user=document.getElementById('prof-user').value.trim();
  const pass=document.getElementById('prof-pass').value.trim();
  const asigSelect=document.getElementById('prof-asigs');
  if(!nombre||!user||!pass){showToast('Nombre, usuario y contraseña son obligatorios',true);return;}
  const asigs=asigSelect ? Array.from(asigSelect.selectedOptions).map((opt)=>opt.value).filter(Boolean) : [];
  try{
    const saved = await apiRequest('/teachers', {
      method:'POST',
      body: JSON.stringify({ nombre, user, pass, rol:'profesor', asignaturas: asigs }),
    });
    profesores.push({
      id: saved.id,
      nombre: saved.nombre,
      user: saved.user,
      pass: '',
      rol: saved.rol,
      asignaturas: saved.asignaturas || [],
    });
  }catch(err){
    showToast(err.message||'No se pudo agregar profesor',true);
    return;
  }
  ['prof-nombre','prof-user','prof-pass'].forEach(x=>document.getElementById(x).value='');
  if(asigSelect){
    Array.from(asigSelect.options).forEach((opt)=>{ opt.selected=false; });
  }
  renderProfesores(); buildQuickChips();
  showToast(`Profesor ${nombre} agregado`);
}

function renderProfesores(){
  const c=document.getElementById('lista-profesores'); c.innerHTML='';
  const search=(document.getElementById('prof-search')?.value||'').trim().toLowerCase();
  const listaFiltrada=profesores.filter((p)=>{
    if(!search) return true;
    const texto=[p.nombre,p.user,...(Array.isArray(p.asignaturas)?p.asignaturas:[]),...(Array.isArray(p.grados)?p.grados:[])].join(' ').toLowerCase();
    return texto.includes(search);
  });

  const totalProfesores=profesores.filter(p=>p.rol==='profesor').length;
  const conAsignaturas=profesores.filter(p=>p.rol==='profesor' && Array.isArray(p.asignaturas) && p.asignaturas.length>0).length;
  const conGrados=profesores.filter(p=>p.rol==='profesor' && Array.isArray(p.grados) && p.grados.length>0).length;

  const statTotal=document.getElementById('prof-stats-total');
  const statSubjects=document.getElementById('prof-stats-subjects');
  const statGrades=document.getElementById('prof-stats-grades');
  if(statTotal) statTotal.textContent=String(totalProfesores);
  if(statSubjects) statSubjects.textContent=String(conAsignaturas);
  if(statGrades) statGrades.textContent=String(conGrados);

  if(listaFiltrada.length===0){
    c.innerHTML='<div style="padding:14px;border:1px dashed rgba(0,0,0,0.12);border-radius:16px;color:var(--muted);font-size:13px;">No hay docentes que coincidan con la búsqueda.</div>';
    refreshAsignacionProfesoresSelect();
    refreshAsignaturasDocenteSelect();
    refreshGradosDocenteSelect();
    renderSubjectsCatalogSelects();
    return;
  }

  listaFiltrada.forEach((p,i)=>{
    const asigBadges=p.asignaturas.map((a,j)=>`<span class="badge badge-asig" style="font-size:10px;background:${asigColor(j)}22;color:${asigColor(j)};">${a}</span>`).join('');
    const gradeBadges=p.grados.map((g,j)=>`<span class="badge badge-grado" style="font-size:10px;">${g}</span>`).join('');
    const attendanceBadges=Array.isArray(p.asistenciaResumen) && p.asistenciaResumen.length>0
      ? p.asistenciaResumen.map((item)=>{
          const fecha=item.ultimaFecha ? new Date(item.ultimaFecha).toLocaleDateString('es-CO') : 'Sin registros';
          const total=typeof item.totalRegistros === 'number' ? item.totalRegistros : 0;
          return `<div style="display:flex;flex-direction:column;gap:2px;align-items:flex-start;background:#eef4ff;color:#2457a5;border-radius:999px;padding:6px 10px;font-size:10px;line-height:1.1;">
            <span style="font-weight:600;">${item.asignatura}</span>
            <span>${fecha}</span>
            <span>${total} registro(s)</span>
          </div>`;
        }).join('')
      : '<span style="font-size:11px;color:var(--muted);">Sin asistencia registrada</span>';
    c.innerHTML+=`<div class="prof-card">
      ${avatarLg(p.nombre,i,40)}
      <div class="prof-info">
        <div class="prof-name">${p.nombre}</div>
        <div style="font-size:12px;color:var(--muted);font-family:'DM Mono',monospace;">@${p.user}</div>
        <div class="prof-asigs">${p.rol==='admin'?'<span class="badge badge-admin">Admin</span>':asigBadges||'<span style="font-size:11px;color:var(--muted);">Sin asignaturas</span>'}</div>
        <div class="prof-asigs" style="margin-top:6px;">${p.rol==='admin'?'' : gradeBadges||'<span style="font-size:11px;color:var(--muted);">Sin grados</span>'}</div>
        <div class="prof-asigs" style="margin-top:6px;">${p.rol==='admin' ? '' : attendanceBadges}</div>
      </div>
      ${currentUser?.rol==='admin' && p.rol!=='admin'?`<button class="btn btn-sm btn-danger" onclick="pedirEliminarProf('${p.id}')">Eliminar</button>`:''}
    </div>`;
  });
  refreshAsignacionProfesoresSelect();
  refreshAsignaturasDocenteSelect();
  refreshGradosDocenteSelect();
  renderSubjectsCatalogSelects();
}

function refreshAsignacionProfesoresSelect(){
  const selAsignar=document.getElementById('asig-profesor');
  const selQuitar=document.getElementById('asig-remove-profesor');
  const docentes=profesores.filter(p=>p.rol==='profesor');

  if(selAsignar){
    const prevAsignar=selAsignar.value;
    selAsignar.innerHTML='<option value="">Seleccionar docente...</option>'+docentes.map(p=>`<option value="${p.id}">${p.nombre} (@${p.user})</option>`).join('');
    if(docentes.some(p=>p.id===prevAsignar)) selAsignar.value=prevAsignar;
  }

  if(selQuitar){
    const prevQuitar=selQuitar.value;
    selQuitar.innerHTML='<option value="">Seleccionar docente...</option>'+docentes.map(p=>`<option value="${p.id}">${p.nombre} (@${p.user})</option>`).join('');
    if(docentes.some(p=>p.id===prevQuitar)) selQuitar.value=prevQuitar;
  }
}

function refreshAsignaturasDocenteSelect(){
  const selDoc=document.getElementById('asig-remove-profesor');
  const selMat=document.getElementById('asig-remove-materia');
  if(!selDoc||!selMat) return;

  const docente=profesores.find(p=>p.id===selDoc.value&&p.rol==='profesor');
  const asigs=Array.isArray(docente?.asignaturas)?docente.asignaturas:[];
  selMat.innerHTML='<option value="">Seleccionar asignatura...</option>'+asigs.map(a=>`<option value="${a}">${a}</option>`).join('');
}

function refreshGradosDocenteSelect(){
  const selDoc=document.getElementById('grade-remove-profesor');
  const selGrad=document.getElementById('grade-remove-item');
  const selAssign=document.getElementById('grade-profesor');
  const docId=selDoc?.value || selAssign?.value || '';
  if(selAssign){
    const docentes=profesores.filter(p=>p.rol==='profesor');
    const prevAssign=selAssign.value;
    selAssign.innerHTML='<option value="">Seleccionar docente...</option>'+docentes.map(p=>`<option value="${p.id}">${p.nombre} (@${p.user})</option>`).join('');
    if(docentes.some(p=>p.id===prevAssign)) selAssign.value=prevAssign;
  }
  if(!selDoc || !selGrad) return;
  const docente=profesores.find(p=>p.id===docId && p.rol==='profesor');
  const grados=Array.isArray(docente?.grados)?docente.grados:[];
  selGrad.innerHTML='<option value="">Seleccionar grado...</option>'+grados.map(g=>`<option value="${g}">${g}</option>`).join('');
}

async function asignarGradoDocente(){
  const teacherId=document.getElementById('grade-profesor').value;
  const grado=document.getElementById('grade-nombre').value;
  if(!teacherId){showToast('Selecciona un docente',true);return;}
  if(!grado){showToast('Selecciona un grado',true);return;}

  let updated;
  try{
    updated = await apiRequest(`/teachers/${encodeURIComponent(teacherId)}/grades`, {
      method:'PATCH',
      body: JSON.stringify({ grado }),
    });
  }catch(err){
    showToast(err.message||'No se pudo asignar el grado',true);
    return;
  }

  profesores = profesores.map(p=>p.id===updated.id?{
    ...p,
    nombre: updated.nombre,
    user: updated.user,
    rol: updated.rol,
    asignaturas: Array.isArray(updated.asignaturas)?updated.asignaturas:[],
    grados: Array.isArray(updated.grados)?updated.grados:[],
  }:p);

  document.getElementById('grade-nombre').value='';
  renderProfesores();
  renderSidebarAsigs();
  if(currentUser?.rol==='profesor'){
    await syncStudentsFromApi();
  }
  if(document.getElementById('page-estudiantes')?.classList.contains('active')){
    renderEstudiantes();
  }
  showToast(`Grado "${grado}" asignado a ${profesores.find(p=>p.id===teacherId)?.nombre||'docente'}`);
}

async function quitarGradoDocente(){
  const teacherId=document.getElementById('grade-remove-profesor').value;
  const grado=document.getElementById('grade-remove-item').value;
  if(!teacherId){showToast('Selecciona un docente',true);return;}
  if(!grado){showToast('Selecciona un grado',true);return;}

  let updated;
  try{
    updated = await apiRequest(`/teachers/${encodeURIComponent(teacherId)}/grades/remove`, {
      method:'PATCH',
      body: JSON.stringify({ grado }),
    });
  }catch(err){
    showToast(err.message||'No se pudo quitar el grado',true);
    return;
  }

  profesores = profesores.map(p=>p.id===updated.id?{
    ...p,
    nombre: updated.nombre,
    user: updated.user,
    rol: updated.rol,
    asignaturas: Array.isArray(updated.asignaturas)?updated.asignaturas:[],
    grados: Array.isArray(updated.grados)?updated.grados:[],
  }:p);

  document.getElementById('grade-remove-item').value='';
  renderProfesores();
  renderSidebarAsigs();
  if(currentUser?.rol==='profesor'){
    await syncStudentsFromApi();
  }
  if(document.getElementById('page-estudiantes')?.classList.contains('active')){
    renderEstudiantes();
  }
  showToast(`Grado "${grado}" retirado de ${profesores.find(p=>p.id===teacherId)?.nombre||'docente'}`);
}

async function asignarAsignaturaDocente(){
  const asignatura=document.getElementById('asig-nombre').value;
  const teacherId=document.getElementById('asig-profesor').value;
  if(!asignatura){showToast('Selecciona una asignatura registrada',true);return;}
  if(!teacherId){showToast('Selecciona un docente',true);return;}

  let updated;
  try{
    updated = await apiRequest(`/teachers/${encodeURIComponent(teacherId)}/subjects`, {
      method:'PATCH',
      body: JSON.stringify({ asignatura }),
    });
  }catch(err){
    showToast(err.message||'No se pudo asignar la asignatura',true);
    return;
  }

  profesores = profesores.map(p=>p.id===updated.id?{
    ...p,
    nombre: updated.nombre,
    user: updated.user,
    rol: updated.rol,
    asignaturas: Array.isArray(updated.asignaturas)?updated.asignaturas:[],
  }:p);

  const docente=profesores.find(p=>p.id===teacherId);
  document.getElementById('asig-nombre').value='';

  renderProfesores();
  renderSidebarAsigs();
  if(currentAsig && !getAllSubjects().includes(currentAsig)){
    currentAsig=getAllSubjects()[0]||null;
  }
  updateAsigLabels();
  if(document.getElementById('page-dashboard')?.classList.contains('active')){
    refreshDashboard();
  }

  showToast(`Asignatura "${asignatura}" asignada a ${docente?.nombre||'docente'}`);
}

async function registrarAsignaturaCatalogo(){
  const input=document.getElementById('asig-new-nombre');
  const nombre=(input?.value||'').trim();
  if(!nombre){showToast('Ingresa el nombre de la asignatura',true);return;}

  let created;
  try{
    created=await apiRequest('/subjects', {
      method:'POST',
      body: JSON.stringify({ nombre }),
    });
  }catch(err){
    showToast(err.message||'No se pudo registrar la asignatura',true);
    return;
  }

  const clean=String(created?.nombre||nombre).trim();
  if(clean && !asignaturasCatalogo.includes(clean)){
    asignaturasCatalogo.push(clean);
    asignaturasCatalogo.sort((a,b)=>a.localeCompare(b,'es',{sensitivity:'base'}));
  }
  renderSubjectsCatalogSelects();
  if(input) input.value='';
  showToast(`Asignatura registrada: ${clean}`);
}

async function quitarAsignaturaDocente(){
  const teacherId=document.getElementById('asig-remove-profesor').value;
  const asignatura=document.getElementById('asig-remove-materia').value;
  if(!teacherId){showToast('Selecciona un docente',true);return;}
  if(!asignatura){showToast('Selecciona una asignatura',true);return;}

  let updated;
  try{
    updated = await apiRequest(`/teachers/${encodeURIComponent(teacherId)}/subjects/remove`, {
      method:'PATCH',
      body: JSON.stringify({ asignatura }),
    });
  }catch(err){
    showToast(err.message||'No se pudo quitar la asignatura',true);
    return;
  }

  profesores = profesores.map(p=>p.id===updated.id?{
    ...p,
    nombre: updated.nombre,
    user: updated.user,
    rol: updated.rol,
    asignaturas: Array.isArray(updated.asignaturas)?updated.asignaturas:[],
  }:p);

  const docente=profesores.find(p=>p.id===teacherId);

  renderProfesores();
  renderSidebarAsigs();
  if(currentAsig && !getAllSubjects().includes(currentAsig)){
    currentAsig=getAllSubjects()[0]||null;
  }
  updateAsigLabels();
  if(document.getElementById('page-dashboard')?.classList.contains('active')){
    refreshDashboard();
  }

  showToast(`Asignatura "${asignatura}" retirada de ${docente?.nombre||'docente'}`);
}

function pedirEliminarProf(id){ profToDelete=id; document.getElementById('modal-del-prof').classList.add('open'); }
function closeModal(){ document.getElementById('modal-del-prof').classList.remove('open'); profToDelete=null; }
async function confirmarEliminarProf(){
  if(currentUser?.rol!=='admin'){showToast('Solo el administrador puede gestionar docentes',true);return;}
  if(!profToDelete){closeModal();return;}
  try{
    await apiRequest(`/teachers/${encodeURIComponent(profToDelete)}`, { method:'DELETE' });
    profesores=profesores.filter(p=>p.id!==profToDelete);
  }catch(err){
    showToast(err.message||'No se pudo eliminar profesor',true);
    closeModal();
    return;
  }
  closeModal(); renderProfesores(); buildQuickChips();
  showToast('Profesor eliminado');
}

/* â”€â”€â”€ REPORTE â”€â”€â”€ */
async function renderReporte(){
  if(!currentAsig){document.getElementById('week-grid').innerHTML='<div style="color:var(--muted);font-size:13px;">Selecciona una asignatura</div>';return;}
  updateAsigLabels();
  const today=new Date();
  const startDate = new Date(today); startDate.setDate(today.getDate()-6);
  const teacherFilter=currentUser?.rol==='profesor'&&currentUser?.id?`&teacherId=${encodeURIComponent(currentUser.id)}`:'';
  try{
    const data = await apiRequest(`/attendance/week?subject=${encodeURIComponent(currentAsig)}&startDate=${encodeURIComponent(startDate.toISOString())}&endDate=${encodeURIComponent(today.toISOString())}${teacherFilter}`);
    weekCache = Array.isArray(data.resumen) ? data.resumen : [];
    weekDaysCount = data.days || 7;
  }catch(err){
    showToast(err.message||'No se pudo cargar reporte semanal',true);
    weekCache=[];
    weekDaysCount=7;
  }
  const days=['Dom','Lun','Mar','Mié','Jue','Vie','Sáb'];
  const weekGrid=document.getElementById('week-grid'); weekGrid.innerHTML='';
  const weekDates=[];
  for(let i=6;i>=0;i--){
    const d=new Date(today); d.setDate(today.getDate()-i); weekDates.push(d);
    const dStr=d.toISOString().split('T')[0];
    const pres=weekCache.filter(e=>e.porcentaje>=0).reduce((acc,e)=>acc + (e.presentes||0),0);
    const totalSlots=Math.max((weekCache.length||1)*weekDaysCount,1);
    const pct=Math.round((pres/totalSlots)*100);
    const color=pct>=80?'var(--green)':pct>=60?'var(--amber)':'var(--red)';
    const isToday=dStr===today.toISOString().split('T')[0];
    weekGrid.innerHTML+=`<div class="week-day" style="${isToday?'border-color:var(--blue);':''}">
      <div class="d-name">${days[d.getDay()]}</div>
      <div class="d-pct" style="color:${color};">${pct}%</div>
      <div class="d-date">${d.getDate()}/${d.getMonth()+1}</div>
    </div>`;
  }
  const tbody=document.getElementById('tabla-semanal'); tbody.innerHTML='';
  weekCache.forEach((e,i)=>{
    const pres=e.presentes||0;
    const aus=e.ausentes||0;
    const tard=e.tardanzas||0;
    const pct=e.porcentaje||0;
    const col=pct>=80?'var(--green)':pct>=60?'var(--amber)':'var(--red)';
    tbody.innerHTML+=`<tr>
      <td><div class="cell-name">${avatar(e.nombre,i)}<span>${e.nombre}</span></div></td>
      <td><span class="badge badge-grado">${e.grado}</span></td>
      <td><span class="badge badge-curso">Curso ${e.curso}</span></td>
      <td style="color:var(--green);font-weight:500;">${pres}</td>
      <td style="color:var(--red);font-weight:500;">${aus}</td>
      <td style="color:var(--amber);font-weight:500;">${tard}</td>
      <td style="color:${col};font-weight:600;">${pct}%</td>
    </tr>`;
  });
}

/* â”€â”€â”€ ALERTAS â”€â”€â”€ */
async function renderAlertas(){
  const umbral=parseInt(document.getElementById('umbral').value);
  const g=document.getElementById('filtro-alerta-grado')?.value||'';
  const c=document.getElementById('filtro-alerta-curso')?.value||'';
  const container=document.getElementById('alertas-container');
  if(!currentAsig){container.innerHTML='<div style="color:var(--muted);font-size:13px;text-align:center;padding:2rem;">Selecciona una asignatura primero</div>';return;}
  if(weekCache.length===0){
    await renderReporte();
  }
  if(weekCache.length===0){container.innerHTML='<div style="color:var(--muted);font-size:13px;text-align:center;padding:2rem;">Sin datos aún. Registra varios días para ver alertas.</div>';return;}
  const enAlerta=weekCache
    .filter(e=>(!g||e.grado===g)&&(!c||e.curso===c))
    .map(e=>({...e,pct:e.porcentaje||0}))
    .filter(e=>e.pct<umbral)
    .sort((a,b)=>a.pct-b.pct);
  if(enAlerta.length===0){container.innerHTML=`<div style="color:var(--green);font-size:13px;text-align:center;padding:2rem;">✓ Sin alertas en ${currentAsig}. Todos superan el ${umbral}%.</div>`;return;}
  container.innerHTML='<div class="card-title">'+enAlerta.length+' estudiante(s) en alerta — '+currentAsig+'</div>'+
    enAlerta.map((e,i)=>{
      const ic=e.pct<50?'⚠':'!';
      const col=e.pct<50?'var(--red-l)':e.pct<60?'var(--amber-l)':'#FAEEDA';
      const tc=e.pct<50?'var(--red)':'var(--amber)';
      return `<div class="alert-row">
        <div class="alert-icon" style="background:${col};color:${tc};">${ic}</div>
        <div class="cell-name">${avatar(e.nombre,i)}
          <div><div style="font-weight:500;">${e.nombre}</div><div style="font-size:12px;color:var(--muted);">${e.id}</div></div>
        </div>
        <span class="badge badge-grado" style="margin-left:8px;">${e.grado}</span>
        <span class="badge badge-curso">Curso ${e.curso}</span>
        <span style="margin-left:auto;font-size:18px;font-weight:700;color:${tc};">${e.pct}%</span>
      </div>`;
    }).join('');
}

/* â”€â”€â”€ EXPORT â”€â”€â”€ */
function exportCSV(){
  if(!currentAsig){showToast('Selecciona una asignatura primero',true);return;}
  const dia=hoy();
  if(dayCache.length===0){
    showToast('Primero carga el panel del día para exportar',true);
    return;
  }
  let csv=`Asignatura,ID,Nombre,Grado,Curso,Estado,Hora\n`;
  dayCache.forEach(r=>{
    const hora=r.hora?new Date(r.hora).toLocaleTimeString('es-CO',{hour:'2-digit',minute:'2-digit'}):'';
    csv+=`"${currentAsig}",${r.studentId},"${r.nombre}","${r.grado}","${r.curso}",${r.estado||'Ausente'},${hora}\n`;
  });
  const a=document.createElement('a');
  a.href=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8;'}));
  a.download=`asistencia_${currentAsig.replace(/\s/g,'_')}_${dia}.csv`; a.click();
  showToast('CSV exportado');
}

function downloadCsvFile(filename, csvText){
  const a=document.createElement('a');
  a.href=URL.createObjectURL(new Blob(['\uFEFF'+String(csvText||'')],{type:'text/csv;charset=utf-8;'}));
  a.download=filename;
  a.click();
}

function buildTemplateCsv(headers, sampleRows = []){
  const rows=[headers, ...sampleRows];
  return rows.map((row)=>row.map((value)=>`"${String(value ?? '').replace(/"/g,'""')}"`).join(',')).join('\n');
}

function setBulkImportFile(kind){
  const inputId=kind==='students' ? 'import-students-file' : 'import-teachers-file';
  const labelId=kind==='students' ? 'import-students-selected-file' : 'import-teachers-selected-file';
  const input=document.getElementById(inputId);
  const file=input?.files?.[0] || null;
  bulkImportFiles[kind]=file;
  const label=document.getElementById(labelId);
  if(label){
    label.textContent=file ? `Archivo seleccionado: ${file.name}` : 'Ningún archivo seleccionado.';
  }
}

function updateBulkImportSummary(kind, result){
  const prefix=kind==='students' ? 'import-students' : 'import-teachers';
  const created=document.getElementById(`${prefix}-created`);
  const updated=document.getElementById(`${prefix}-updated`);
  const skipped=document.getElementById(`${prefix}-skipped`);
  const total=document.getElementById(`${prefix}-total`);
  const note=document.getElementById(`${prefix}-note`);
  if(created) created.textContent=String(result?.created ?? 0);
  if(updated) updated.textContent=String(result?.updated ?? 0);
  if(skipped) skipped.textContent=String(result?.skipped ?? 0);
  if(total) total.textContent=String(result?.total ?? 0);
  if(note){
    const errorsCount=Array.isArray(result?.errors) ? result.errors.length : 0;
    note.textContent=errorsCount > 0
      ? `Se encontraron ${errorsCount} observación(es) durante la importación.`
      : 'Importación procesada sin observaciones.';
  }
}

function downloadStudentsCsvTemplate(){
  const csv=buildTemplateCsv([
    'nombre',
    'grado',
    'curso',
    'email',
  ], [
    ['José Ángel Muñoz', '8°', 'A', 'jose.munoz@colegio.edu'],
    ['María López Ñúñez', '9°', 'B', 'maria.lopez@colegio.edu'],
  ]);
  downloadCsvFile('plantilla_estudiantes_asistencia3.csv', csv);
  showToast('Plantilla de estudiantes descargada');
}

function downloadTeachersCsvTemplate(){
  const csv=buildTemplateCsv([
    'nombre',
    'usuario',
    'contraseña',
    'rol',
    'asignaturas',
    'grados',
    'activo',
  ], [
    ['María López', 'prof.lopez', 'claveSegura123', 'profesor', 'Matemáticas; Física', '8°; 9°', '1'],
  ]);
  downloadCsvFile('plantilla_profesores_asistencia3.csv', csv);
  showToast('Plantilla de profesores descargada');
}

async function exportStudentsCsvFile(){
  try{
    const result = await apiRequest('/students/export');
    downloadCsvFile(result.filename || 'estudiantes_asistencia3.csv', result.csv || '');
    showToast(`Exportados ${result.total ?? 0} estudiantes`);
  }catch(err){
    showToast(err.message || 'No se pudo exportar estudiantes', true);
  }
}

async function exportTeachersCsvFile(){
  try{
    const result = await apiRequest('/teachers/export');
    downloadCsvFile(result.filename || 'profesores_asistencia3.csv', result.csv || '');
    showToast(`Exportados ${result.total ?? 0} profesores`);
  }catch(err){
    showToast(err.message || 'No se pudo exportar profesores', true);
  }
}

async function readSelectedCsvFile(inputId, kind){
  const input=document.getElementById(inputId);
  const file=bulkImportFiles[kind] || input?.files?.[0] || null;
  if(!file){
    throw new Error('Selecciona un archivo CSV.');
  }
  const bytes=await file.arrayBuffer();
  let csv='';
  try{
    csv=new TextDecoder('utf-8',{fatal:true}).decode(bytes);
  }catch{
    // Fallback para archivos CSV guardados desde Excel en Windows.
    csv=new TextDecoder('windows-1252').decode(bytes);
  }
  if(input) input.value='';
  bulkImportFiles[kind]=null;
  const labelId=kind==='students' ? 'import-students-selected-file' : 'import-teachers-selected-file';
  const label=document.getElementById(labelId);
  if(label) label.textContent='Ningún archivo seleccionado.';
  return csv;
}

async function importStudentsCsvFile(){
  try{
    const csv = await readSelectedCsvFile('import-students-file','students');
    const result = await apiRequest('/students/import', { method:'POST', body: JSON.stringify({ csv }) });
    updateBulkImportSummary('students', result);
    await syncStudentsFromApi();
    populateFilters();
    renderEstudiantes();
    refreshQRSelect();
    renderQRs();
    if(document.getElementById('page-dashboard')?.classList.contains('active')){
      await refreshDashboard();
    }
    const summary=`${result.created ?? 0} creados, ${result.updated ?? 0} actualizados, ${result.skipped ?? 0} omitidos`;
    showToast(`Estudiantes importados: ${summary}`);
    if(Array.isArray(result.errors) && result.errors.length > 0){
      console.warn('Importación de estudiantes con observaciones:', result.errors);
    }
  }catch(err){
    showToast(err.message || 'No se pudieron importar estudiantes', true);
  }
}

async function importTeachersCsvFile(){
  try{
    const csv = await readSelectedCsvFile('import-teachers-file','teachers');
    const result = await apiRequest('/teachers/import', { method:'POST', body: JSON.stringify({ csv }) });
    updateBulkImportSummary('teachers', result);
    await syncTeachersFromApi();
    buildQuickChips();
    renderProfesores();
    const summary=`${result.created ?? 0} creados, ${result.updated ?? 0} actualizados, ${result.skipped ?? 0} omitidos`;
    showToast(`Profesores importados: ${summary}`);
    if(Array.isArray(result.errors) && result.errors.length > 0){
      console.warn('Importación de profesores con observaciones:', result.errors);
    }
  }catch(err){
    showToast(err.message || 'No se pudieron importar profesores', true);
  }
}

/* â”€â”€â”€ NAV â”€â”€â”€ */
function showPage(p){
  if(p==='importacion' && currentUser?.rol!=='admin'){
    showToast('Solo el administrador puede acceder a importación masiva', true);
    p='dashboard';
  }
  if(p!=='scanner'){
    stopCameraScanner();
  }
  document.querySelectorAll('.page').forEach(x=>x.classList.remove('active'));
  document.querySelectorAll('.nav-item').forEach(x=>x.classList.remove('active'));
  document.getElementById('page-'+p).classList.add('active');
  const nav=document.getElementById('nav-'+p);
  if(nav) nav.classList.add('active');
  if(p==='dashboard') refreshDashboard();
  if(p==='estudiantes') renderEstudiantes();
  if(p==='qrs'){
    refreshQRSelect();renderQRs();ensureQrPreview();
  }
  if(p==='scanner'){
    refreshAttendanceSubjectSelect();
    loadScannerCameras();
    updateAsigLabels();
    if(currentAsig){
      refreshDashboard();
    }
  }
  if(p==='profesores'){
    Promise.all([syncSubjectsFromApi(), syncTeachersFromApi()]).then(()=>renderProfesores());
  }
  if(p==='reporte') renderReporte();
  if(p==='alertas') renderAlertas();
}

/* â”€â”€â”€ TOAST â”€â”€â”€ */
function showToast(msg,error=false){
  const t=document.createElement('div'); t.className='toast';
  if(error) t.style.background='var(--red)';
  t.textContent=msg; document.body.appendChild(t);
  setTimeout(()=>t.remove(),2700);
}

/* â”€â”€â”€ INIT â”€â”€â”€ */
(async function initApp(){
  window.addEventListener('afterprint', cleanupQrPrintMode);
  try{
    await syncSubjectsFromApi();
    await syncTeachersFromApi();
    await syncStudentsFromApi();
  }catch(err){
    showToast('API no disponible. Se muestran datos demo.', true);
  }
  const restored = restoreSessionState();
  if(restored && currentUser){
    document.getElementById('login-screen').style.display='none';
    document.getElementById('app-screen').style.display='block';
    await setupAppForUser();
    buildQuickChips();
    return;
  }
  buildQuickChips();
})();
