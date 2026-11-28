const sceneNames = [
  '01-opening',
  '02-ai-remembers',
  '03-after-appointment',
];
const requestedScene = new URLSearchParams(window.location.search).get('scene');
const sceneName = requestedScene ?? sceneNames[0];
let scene;
const art = document.querySelector('.art');
const messages = document.querySelector('#messages');
const clock = document.querySelector('#clock');
const draft = document.querySelector('#draft');
const send = document.querySelector('#send');
const help = document.querySelector('#help');
const draftPlaceholder = draft.textContent;
let beatIndex = 0;
let timer;

function scrollToLatest() {
  messages.scrollTop = messages.scrollHeight;
}

function addMessage(role, text) {
  const message = document.createElement('div');
  message.className = role === 'date' ? 'time-divider' : `bubble ${role}`;
  message.textContent = text;
  messages.append(message);
  scrollToLatest();
  return message;
}

function resetScene() {
  clearTimeout(timer);
  clearDraft();
  beatIndex = 0;
  clock.textContent = scene.time;
  messages.replaceChildren();
  scene.history.forEach(([role, text]) => addMessage(role, text));
  send.disabled = scene.beats.length === 0;
}

function clearDraft() {
  draft.classList.remove('typing');
  draft.textContent = draftPlaceholder;
}

function typeStudentMessage(text, onSent) {
  const characters = Array.from(text);
  const step = Math.max(1, Math.ceil(characters.length / 32));
  let offset = 0;
  draft.classList.add('typing');
  draft.textContent = '';

  function typeNext() {
    offset += step;
    draft.textContent = characters.slice(0, offset).join('');
    draft.scrollTop = draft.scrollHeight;
    if (offset < characters.length) {
      timer = setTimeout(typeNext, 65);
    } else {
      timer = setTimeout(() => {
        clearDraft();
        addMessage('student', text);
        onSent();
      }, 350);
    }
  }
  timer = setTimeout(typeNext, 120);
}

function nextMessage() {
  if (!scene || send.disabled) return;
  const { beats } = scene;
  const [role, text] = beats[beatIndex++];
  send.disabled = true;
  if (role === 'student') {
    typeStudentMessage(text, () => {
      send.disabled = beatIndex === beats.length;
    });
    return;
  }

  const reply = addMessage('ai', '입력 중…');
  reply.classList.add('thinking');
  const characters = Array.from(text);
  let offset = 0;
  function typeReply() {
    offset += 2;
    reply.textContent = characters.slice(0, offset).join('');
    scrollToLatest();
    if (offset < characters.length) {
      timer = setTimeout(typeReply, 42);
    } else {
      send.disabled = beatIndex === beats.length;
    }
  }
  timer = setTimeout(() => {
    reply.classList.remove('thinking');
    typeReply();
  }, 650);
}

send.addEventListener('click', nextMessage);
window.addEventListener('keydown', (event) => {
  if (event.repeat || event.isComposing || event.altKey || event.ctrlKey || event.metaKey) return;
  if (event.key === 'Enter') {
    event.preventDefault();
    nextMessage();
  } else if (/^[1-3]$/.test(event.key)) {
    const target = sceneNames[Number(event.key) - 1];
    if (target === requestedScene && scene) {
      resetScene();
    } else {
      window.location.assign('?scene=' + target);
    }
  } else if (event.key.toLowerCase() === 'r' && scene) {
    resetScene();
  } else if (event.key === '?') {
    help.hidden = !help.hidden;
  }
});
async function loadScene() {
  const loadError = document.querySelector('#load-error');
  if (window.location.protocol === 'file:') {
    loadError.textContent = '프로젝트 폴더에서 python -m http.server 8000을 실행한 뒤 http://localhost:8000/design/으로 접속해 주세요.';
    loadError.hidden = false;
    return;
  }

  try {
    if (!sceneNames.includes(sceneName)) {
      throw new Error('주소의 scene 값을 확인하거나 1 / 2 / 3 키로 장면을 선택해 주세요.');
    }
    const response = await fetch('../json/' + sceneName + '.json', { cache: 'no-store' });
    if (!response.ok) throw new Error('HTTP ' + response.status);
    const data = await response.json();
    if (typeof data.time !== 'string' || !Array.isArray(data.history) || !Array.isArray(data.beats)) {
      throw new Error('time, history, beats 항목을 확인해 주세요.');
    }
    if (typeof data.background === 'string' && data.background) {
      art.src = data.background;
    }
    scene = data;
    const frame = data.screen ?? {left:37.03,top:6.56,width:25.67,height:86.58};
    for (const key of ['left','top','width','height']) document.querySelector('.phone').style[key] = frame[key] + '%';
    resetScene();
  } catch (error) {
    loadError.textContent = '장면 파일을 읽는 중 문제가 생겼어요. ' + error.message;
    loadError.hidden = false;
  }
}

loadScene();
